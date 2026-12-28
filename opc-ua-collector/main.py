import asyncio
import json
import logging
import os
import sqlite3
import sys
from datetime import datetime
from pathlib import Path

import psycopg
from asyncua import Client, ua


logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s [%(levelname)s] %(message)s",
    stream=sys.stderr,
)

logger = logging.getLogger("idip-collector")

OPC_UA_URL = os.getenv(
    "OPC_UA_URL",
    "opc.tcp://opcua-server:4840/opcua/server/",
)

POLL_INTERVAL = float(os.getenv("POLL_INTERVAL", "1"))
CONFIG_PATH = Path(os.getenv("NODES_CONFIG", "/app/nodes.json"))
SPOOL_PATH = Path("/var/lib/idip-spool/collector.db")
BATCH_SIZE = 1000

INSERT_SQL = """
    INSERT INTO telemetry_readings (
        recorded_at, source, tag, tag_name, node_id,
        data_type, unit, numeric_value, text_value, boolean_value
    )
    VALUES (
        %s, %s, %s, %s, %s,
        %s, %s, %s, %s, %s
    )
    ON CONFLICT (recorded_at, source, tag) DO NOTHING
"""


def load_config():
    with CONFIG_PATH.open("r", encoding="utf-8") as file:
        config = json.load(file)

    if not config.get("nodes"):
        raise ValueError("No OPC UA nodes configured")

    return config


def initialize_spool():
    SPOOL_PATH.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(SPOOL_PATH)

    conn.execute("""
        CREATE TABLE IF NOT EXISTS spool (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            recorded_at TEXT NOT NULL,
            source TEXT NOT NULL,
            tag TEXT NOT NULL,
            tag_name TEXT NOT NULL,
            node_id INTEGER NOT NULL,
            data_type TEXT NOT NULL,
            unit TEXT,
            numeric_value REAL,
            text_value TEXT,
            boolean_value INTEGER,
            UNIQUE (recorded_at, source, tag)
        )
    """)

    conn.commit()
    return conn


async def collect_data(client, config, namespace_index):
    timestamp = datetime.now().astimezone().isoformat()
    samples = []

    for node_config in config["nodes"]:
        node = client.get_node(
            ua.NodeId(node_config["node_id"], namespace_index)
        )

        value = await node.read_value()

        samples.append({
            "tag": node_config["tag"],
            "name": node_config["name"],
            "node_id": node_config["node_id"],
            "data_type": node_config["data_type"],
            "value": value,
            "unit": node_config["unit"],
        })

    return timestamp, samples


def prepare_records(timestamp, samples):
    records = []

    for sample in samples:
        data_type = sample["data_type"]
        value = sample["value"]

        numeric_value = None
        text_value = None
        boolean_value = None

        if data_type in ("double", "uint32"):
            numeric_value = float(value)
        elif data_type == "string":
            text_value = str(value)
        elif data_type == "boolean":
            boolean_value = int(bool(value))
        else:
            raise ValueError(f"Unsupported data type: {data_type}")

        records.append((
            timestamp,
            "opc-ua-demo-server",
            sample["tag"],
            sample["name"],
            sample["node_id"],
            data_type,
            sample["unit"],
            numeric_value,
            text_value,
            boolean_value,
        ))

    return records


def save_to_spool(spool, records):
    with spool:
        spool.executemany("""
            INSERT OR IGNORE INTO spool (
                recorded_at, source, tag, tag_name, node_id,
                data_type, unit, numeric_value, text_value, boolean_value
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """, records)


async def flush_spool(spool, db_conn):
    rows = spool.execute("""
        SELECT id, recorded_at, source, tag, tag_name, node_id,
               data_type, unit, numeric_value, text_value, boolean_value
        FROM spool
        ORDER BY id
        LIMIT ?
    """, (BATCH_SIZE,)).fetchall()

    if not rows:
        return 0

    records = [tuple(row[1:10]) + (None if row[10] is None else bool(row[10]),) for row in rows]
    ids = [row[0] for row in rows]

    async with db_conn.cursor() as cursor:
        await cursor.executemany(INSERT_SQL, records)

    await db_conn.commit()

    with spool:
        spool.executemany(
            "DELETE FROM spool WHERE id = ?",
            [(item_id,) for item_id in ids],
        )

    return len(rows)


async def run_collector():
    config = load_config()
    spool = initialize_spool()

    logger.info("Starting IDIP OPC UA Collector")
    logger.info("Configured nodes: %d", len(config["nodes"]))
    logger.info("Polling interval: %.2f seconds", POLL_INTERVAL)
    logger.info("SQLite spool: %s", SPOOL_PATH)

    db_config = {
        "host": os.environ["PGHOST"],
        "port": int(os.getenv("PGPORT", "5432")),
        "dbname": os.environ["POSTGRES_DB"],
        "user": os.environ["POSTGRES_USER"],
        "password": os.environ["POSTGRES_PASSWORD"],
    }

    db_conn = None
    next_db_attempt = 0

    try:
        while True:
            try:
                async with Client(url=OPC_UA_URL) as client:
                    namespace_index = await client.get_namespace_index(
                        config["namespace_uri"]
                    )

                    logger.info("Connected to OPC UA Server")

                    while True:
                        cycle_start = asyncio.get_running_loop().time()

                        timestamp, samples = await collect_data(
                            client, config, namespace_index
                        )

                        records = prepare_records(timestamp, samples)
                        save_to_spool(spool, records)

                        now = asyncio.get_running_loop().time()

                        if db_conn is None and now >= next_db_attempt:
                            try:
                                db_conn = await psycopg.AsyncConnection.connect(
                                    **db_config,
                                    connect_timeout=5,
                                )
                                logger.info("Connected to PostgreSQL")
                            except Exception:
                                next_db_attempt = now + 5
                                logger.warning(
                                    "PostgreSQL unavailable; data retained in spool"
                                )

                        if db_conn is not None:
                            try:
                                sent = await flush_spool(spool, db_conn)

                                if sent:
                                    logger.info(
                                        "Delivered %d records from spool",
                                        sent,
                                    )

                            except Exception:
                                logger.exception(
                                    "PostgreSQL delivery failed; retaining spool"
                                )
                                await db_conn.close()
                                db_conn = None
                                next_db_attempt = (
                                    asyncio.get_running_loop().time() + 5
                                )

                        elapsed = (
                            asyncio.get_running_loop().time() - cycle_start
                        )

                        await asyncio.sleep(
                            max(0, POLL_INTERVAL - elapsed)
                        )

            except asyncio.CancelledError:
                raise
            except Exception:
                logger.exception("OPC UA error. Reconnecting in 5 seconds.")
                await asyncio.sleep(5)

    finally:
        if db_conn is not None:
            await db_conn.close()

        spool.close()


if __name__ == "__main__":
    try:
        asyncio.run(run_collector())
    except KeyboardInterrupt:
        logger.info("Collector stopped")
