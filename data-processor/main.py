import logging
import os
import time

from datetime import datetime, date, timedelta, timezone

import psycopg
from psycopg import sql


logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO"),
    format="%(asctime)s [%(levelname)s] %(message)s",
)

logger = logging.getLogger("idip-data-processor")

DB_CONFIG = {
    "host": os.environ["PGHOST"],
    "port": int(os.getenv("PGPORT", "5432")),
    "dbname": os.environ["POSTGRES_DB"],
    "user": os.environ["POSTGRES_USER"],
    "password": os.environ["POSTGRES_PASSWORD"],
}

PROCESS_INTERVAL = 15
REPROCESS_MINUTES = 5
RETENTION_DAYS = 30


PROCESS_SQL = """
WITH boundary AS (
    SELECT
        GREATEST(
            date_trunc('minute', NOW())
                - INTERVAL '1 minute' * %s,
            COALESCE(
                (SELECT date_trunc('minute', MIN(recorded_at))
                 FROM telemetry_readings),
                date_trunc('minute', NOW())
            )
        ) AS start_time,
        date_trunc('minute', NOW()) AS end_time
),
aggregated AS (
    SELECT
        date_trunc('minute', r.recorded_at) AS bucket_start,
        r.source,
        r.tag,
        r.tag_name,
        r.node_id,
        r.data_type,
        r.unit,
        COUNT(*)::INTEGER AS sample_count,
        AVG(r.numeric_value) AS avg_value,
        MIN(r.numeric_value) AS min_value,
        MAX(r.numeric_value) AS max_value,
        STDDEV_POP(r.numeric_value) AS stddev_value
    FROM telemetry_readings r
    CROSS JOIN boundary b
    WHERE r.recorded_at >= b.start_time
      AND r.recorded_at < b.end_time
    GROUP BY
        date_trunc('minute', r.recorded_at),
        r.source,
        r.tag,
        r.tag_name,
        r.node_id,
        r.data_type,
        r.unit
),
latest AS (
    SELECT DISTINCT ON (
        date_trunc('minute', r.recorded_at),
        r.tag
    )
        date_trunc('minute', r.recorded_at) AS bucket_start,
        r.tag,
        r.numeric_value AS last_numeric_value,
        r.text_value AS last_text_value,
        r.boolean_value AS last_boolean_value,
        r.recorded_at AS last_recorded_at
    FROM telemetry_readings r
    CROSS JOIN boundary b
    WHERE r.recorded_at >= b.start_time
      AND r.recorded_at < b.end_time
    ORDER BY
        date_trunc('minute', r.recorded_at),
        r.tag,
        r.recorded_at DESC
)
INSERT INTO telemetry_1m (
    bucket_start, source, tag, tag_name, node_id,
    data_type, unit, sample_count,
    avg_value, min_value, max_value, stddev_value,
    last_numeric_value, last_text_value,
    last_boolean_value, last_recorded_at
)
SELECT
    a.bucket_start, a.source, a.tag, a.tag_name, a.node_id,
    a.data_type, a.unit, a.sample_count,
    a.avg_value, a.min_value, a.max_value, a.stddev_value,
    l.last_numeric_value, l.last_text_value,
    l.last_boolean_value, l.last_recorded_at
FROM aggregated a
JOIN latest l
  ON l.bucket_start = a.bucket_start
 AND l.tag = a.tag
ON CONFLICT (bucket_start, tag)
DO UPDATE SET
    sample_count = EXCLUDED.sample_count,
    avg_value = EXCLUDED.avg_value,
    min_value = EXCLUDED.min_value,
    max_value = EXCLUDED.max_value,
    stddev_value = EXCLUDED.stddev_value,
    last_numeric_value = EXCLUDED.last_numeric_value,
    last_text_value = EXCLUDED.last_text_value,
    last_boolean_value = EXCLUDED.last_boolean_value,
    last_recorded_at = EXCLUDED.last_recorded_at;
"""


CLEAN_PROCESS_SQL = """
WITH boundary AS (
    SELECT
        GREATEST(
            date_trunc('minute', NOW())
                - INTERVAL '1 minute' * %s,
            COALESCE(
                (SELECT date_trunc('minute', MIN(recorded_at))
                 FROM telemetry_readings),
                date_trunc('minute', NOW())
            )
        ) AS start_time,
        date_trunc('minute', NOW()) AS end_time
)
INSERT INTO telemetry_clean_1m (
    bucket_start,
    tag,
    sample_count,
    invalid_count,
    avg_value,
    min_value,
    max_value,
    stddev_value
)
SELECT
    date_trunc('minute', r.recorded_at),
    r.tag,
    COUNT(r.clean_numeric_value)::INTEGER,
    COUNT(*) FILTER (
        WHERE r.validation_status = 'out_of_range'
    )::INTEGER,
    AVG(r.clean_numeric_value),
    MIN(r.clean_numeric_value),
    MAX(r.clean_numeric_value),
    STDDEV_POP(r.clean_numeric_value)
FROM telemetry_readings_clean r
CROSS JOIN boundary b
WHERE r.recorded_at >= b.start_time
  AND r.recorded_at < b.end_time
  AND r.data_type IN ('double', 'uint32')
GROUP BY
    date_trunc('minute', r.recorded_at),
    r.tag
ON CONFLICT (bucket_start, tag)
DO UPDATE SET
    sample_count = EXCLUDED.sample_count,
    invalid_count = EXCLUDED.invalid_count,
    avg_value = EXCLUDED.avg_value,
    min_value = EXCLUDED.min_value,
    max_value = EXCLUDED.max_value,
    stddev_value = EXCLUDED.stddev_value;
"""


def maintain_partitions(conn):
    today = datetime.now(timezone.utc).date()
    cutoff_date = today - timedelta(days=RETENTION_DAYS - 1)

    created = 0
    dropped = 0

    with conn.cursor() as cursor:

        # Create today's partition and two future partitions.
        cursor.execute("""
            SELECT child.relname
            FROM pg_inherits
            JOIN pg_class parent ON parent.oid = inhparent
            JOIN pg_class child ON child.oid = inhrelid
            WHERE parent.oid = 'public.telemetry_readings'::regclass
        """)

        existing = {row[0] for row in cursor.fetchall()}

        for offset in range(3):
            partition_day = today + timedelta(days=offset)
            partition_name = (
                f"telemetry_readings_p{partition_day:%Y%m%d}"
            )

            if partition_name in existing:
                continue

            start_time = datetime.combine(
                partition_day, datetime.min.time(), tzinfo=timezone.utc
            )
            end_time = start_time + timedelta(days=1)

            cursor.execute(
                sql.SQL("""
                    CREATE TABLE public.{}
                    PARTITION OF public.telemetry_readings
                    FOR VALUES FROM ({}) TO ({})
                """).format(
                    sql.Identifier(partition_name),
                    sql.Literal(start_time),
                    sql.Literal(end_time),
                )
            )

            created += 1
            logger.info("Created partition: %s", partition_name)

        # Drop partitions older than the 30-day retention window.
        for partition_name in existing:
            prefix = "telemetry_readings_p"

            if not partition_name.startswith(prefix):
                continue

            suffix = partition_name[len(prefix):]

            try:
                partition_day = datetime.strptime(
                    suffix, "%Y%m%d"
                ).date()
            except ValueError:
                continue

            if partition_day < cutoff_date:
                cursor.execute(
                    sql.SQL("DROP TABLE public.{}").format(
                        sql.Identifier(partition_name)
                    )
                )

                dropped += 1
                logger.info("Dropped expired partition: %s", partition_name)

    conn.commit()

    logger.info(
        "Partition maintenance completed: created=%d, dropped=%d, retention=%d days",
        created,
        dropped,
        RETENTION_DAYS,
    )


def process_data(conn):
    with conn.cursor() as cursor:
        cursor.execute(PROCESS_SQL, (REPROCESS_MINUTES,))
        raw_processed = cursor.rowcount

        cursor.execute(CLEAN_PROCESS_SQL, (REPROCESS_MINUTES,))
        clean_processed = cursor.rowcount

    conn.commit()

    if raw_processed or clean_processed:
        logger.info(
            "Processed: raw=%d, clean=%d",
            raw_processed,
            clean_processed,
        )


def main():
    logger.info("Starting IDIP Data Processor")
    logger.info("Processing interval: %d seconds", PROCESS_INTERVAL)
    logger.info("Reprocessing last %d completed minutes", REPROCESS_MINUTES)
    logger.info("Raw data retention: %d days", RETENTION_DAYS)

    last_maintenance_date = None

    while True:
        try:
            with psycopg.connect(**DB_CONFIG) as conn:
                logger.info("Connected to PostgreSQL")

                while True:
                    today = datetime.now(timezone.utc).date()

                    if last_maintenance_date != today:
                        maintain_partitions(conn)
                        last_maintenance_date = today

                    process_data(conn)
                    time.sleep(PROCESS_INTERVAL)

        except Exception:
            logger.exception("Processing error. Retrying in 5 seconds.")
            time.sleep(5)


if __name__ == "__main__":
    main()
