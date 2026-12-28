import os

import psycopg
from fastapi import FastAPI, HTTPException, Query, Request
from slowapi import Limiter, _rate_limit_exceeded_handler
from slowapi.middleware import SlowAPIMiddleware
from slowapi.errors import RateLimitExceeded
from slowapi.util import get_remote_address
from fastapi.middleware.cors import CORSMiddleware
from datetime import datetime


app = FastAPI(
    title="IDIP API",
    description="Industrial Data Intelligence Platform API",
    version="1.0.0",
)

CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv("CORS_ORIGINS", "").split(",")
    if origin.strip()
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET"],
    allow_headers=["*"],
)

 
limiter = Limiter(
    key_func=get_remote_address,
    default_limits=["120/minute"],
)

app.state.limiter = limiter
app.add_middleware(SlowAPIMiddleware)
app.add_exception_handler(
    RateLimitExceeded,
    _rate_limit_exceeded_handler,
)

DB_CONFIG = {
    "host": os.environ["PGHOST"],
    "port": int(os.getenv("PGPORT", "5432")),
    "dbname": os.environ["POSTGRES_DB"],
    "user": os.environ["POSTGRES_USER"],
    "password": os.environ["POSTGRES_PASSWORD"],
    "connect_timeout": 5,
}


@app.get("/health")
def health():
    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            conn.execute("SELECT 1")

        return {"status": "healthy", "database": "connected"}

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Database unavailable",
        )


@app.get("/api/v1/industrial/latest")
def latest_industrial_metrics():
    query = """
        SELECT *
        FROM industrial_metrics_1m
        ORDER BY bucket_start DESC
        LIMIT 1
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(query)
                row = cursor.fetchone()

                if row is None:
                    return {"data": None}

                columns = [item.name for item in cursor.description]

                return {
                    "data": dict(zip(columns, row))
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to retrieve industrial metrics",
        )


@app.get("/api/v1/industrial/history")
def industrial_history(
    limit: int = Query(default=60, ge=1, le=1440),
):
    query = """
        SELECT *
        FROM industrial_metrics_1m
        ORDER BY bucket_start DESC
        LIMIT %s
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(query, (limit,))
                rows = cursor.fetchall()
                columns = [item.name for item in cursor.description]

                return {
                    "count": len(rows),
                    "data": [
                        dict(zip(columns, row))
                        for row in rows
                    ],
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to retrieve industrial history",
        )


@app.get("/api/v1/industrial/tags")
def industrial_tags():
    query = """
        SELECT DISTINCT tag, tag_name, data_type, unit
        FROM telemetry_readings
        ORDER BY tag
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(query)
                rows = cursor.fetchall()
                columns = [item.name for item in cursor.description]

                return {
                    "count": len(rows),
                    "data": [
                        dict(zip(columns, row))
                        for row in rows
                    ],
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to retrieve industrial tags",
        )


@app.get("/api/v1/industrial/range")
def industrial_range(
    start: datetime,
    end: datetime,
    limit: int = Query(default=1440, ge=1, le=10000),
):
    if start >= end:
        raise HTTPException(
            status_code=400,
            detail="Start time must be earlier than end time",
        )

    query = """
        SELECT *
        FROM industrial_metrics_1m
        WHERE bucket_start >= %s
          AND bucket_start < %s
        ORDER BY bucket_start ASC
        LIMIT %s
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(query, (start, end, limit))
                rows = cursor.fetchall()
                columns = [item.name for item in cursor.description]

                return {
                    "count": len(rows),
                    "data": [
                        dict(zip(columns, row))
                        for row in rows
                    ],
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to retrieve industrial metrics",
        )


@app.get("/api/v1/analytics/kpi")
def analytics_kpi(
    start: datetime,
    end: datetime,
):
    if start >= end:
        raise HTTPException(
            status_code=400,
            detail="Start time must be earlier than end time",
        )

    query = """
        SELECT
            tag,
            SUM(sample_count)::BIGINT AS total_samples,
            SUM(invalid_count)::BIGINT AS invalid_samples,
            CASE
                WHEN SUM(sample_count) > 0
                THEN SUM(avg_value * sample_count) / SUM(sample_count)
                ELSE NULL
            END AS weighted_avg,
            MIN(min_value) AS min_value,
            MAX(max_value) AS max_value
        FROM telemetry_clean_1m
        WHERE bucket_start >= %s
          AND bucket_start < %s
        GROUP BY tag
        ORDER BY tag
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(query, (start, end))
                rows = cursor.fetchall()
                columns = [item.name for item in cursor.description]

                return {
                    "start": start,
                    "end": end,
                    "count": len(rows),
                    "data": [
                        dict(zip(columns, row))
                        for row in rows
                    ],
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to calculate industrial KPIs",
        )


@app.get("/api/v1/analytics/states")
def analytics_states(
    start: datetime,
    end: datetime,
):
    if start >= end:
        raise HTTPException(
            status_code=400,
            detail="Start time must be earlier than end time",
        )

    query = """
        WITH state_counts AS (
            SELECT
                text_value AS machine_state,
                COUNT(*)::BIGINT AS sample_count
            FROM telemetry_readings
            WHERE tag = 'machine_state'
              AND recorded_at >= %s
              AND recorded_at < %s
            GROUP BY text_value
        )
        SELECT
            machine_state,
            sample_count,
            ROUND(
                100.0 * sample_count /
                NULLIF(SUM(sample_count) OVER (), 0),
                2
            ) AS percentage
        FROM state_counts
        ORDER BY sample_count DESC
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(query, (start, end))
                rows = cursor.fetchall()
                columns = [item.name for item in cursor.description]

                return {
                    "start": start,
                    "end": end,
                    "count": len(rows),
                    "data": [
                        dict(zip(columns, row))
                        for row in rows
                    ],
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to calculate machine state distribution",
        )


@app.get("/api/v1/analytics/data-quality")
def analytics_data_quality(
    start: datetime,
    end: datetime,
):
    if start >= end:
        raise HTTPException(
            status_code=400,
            detail="Start time must be earlier than end time",
        )

    query = """
        WITH raw_stats AS (
            SELECT
                COUNT(*)::BIGINT AS total_samples,
                COUNT(*) FILTER (
                    WHERE validation_status = 'out_of_range'
                )::BIGINT AS invalid_samples
            FROM telemetry_readings_clean
            WHERE recorded_at >= %s
              AND recorded_at < %s
        ),
        quality_stats AS (
            SELECT
                COUNT(DISTINCT bucket_start) FILTER (
                    WHERE quality_status = 'incomplete'
                )::BIGINT AS incomplete_minutes,
                COALESCE(SUM(missing_samples), 0)::BIGINT
                    AS missing_samples
            FROM telemetry_1m
            WHERE bucket_start >= %s
              AND bucket_start < %s
        )
        SELECT
            r.total_samples,
            r.invalid_samples,
            r.total_samples - r.invalid_samples AS valid_samples,
            ROUND(
                100.0 * (r.total_samples - r.invalid_samples) /
                NULLIF(r.total_samples, 0),
                4
            ) AS validity_percentage,
            q.incomplete_minutes,
            q.missing_samples
        FROM raw_stats r
        CROSS JOIN quality_stats q
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    query,
                    (start, end, start, end),
                )
                row = cursor.fetchone()
                columns = [item.name for item in cursor.description]

                return dict(zip(columns, row))

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to calculate data quality metrics",
        )


@app.get("/api/v1/industrial/timeseries")
def industrial_timeseries(
    tag: str,
    start: datetime,
    end: datetime,
    interval: str = Query(
        default="1m",
        pattern="^(1m|5m|15m|60m)$",
    ),
):
    if start >= end:
        raise HTTPException(
            status_code=400,
            detail="Start time must be earlier than end time",
        )

    intervals = {
        "1m": "1 minute",
        "5m": "5 minutes",
        "15m": "15 minutes",
        "60m": "60 minutes",
    }

    query = """
        SELECT
            date_bin(
                %s::interval,
                bucket_start,
                TIMESTAMPTZ '2000-01-01 00:00:00+00'
            ) AS bucket_start,
            SUM(avg_value * sample_count)
                / NULLIF(SUM(sample_count), 0) AS avg_value,
            MIN(min_value) AS min_value,
            MAX(max_value) AS max_value,
            SUM(sample_count) AS sample_count,
            SUM(invalid_count) AS invalid_count
        FROM telemetry_clean_1m
        WHERE tag = %s
          AND bucket_start >= %s
          AND bucket_start < %s
        GROUP BY 1
        ORDER BY 1
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cursor:
                cursor.execute(
                    query,
                    (intervals[interval], tag, start, end),
                )
                rows = cursor.fetchall()
                columns = [item.name for item in cursor.description]

                return {
                    "tag": tag,
                    "interval": interval,
                    "count": len(rows),
                    "data": [
                        dict(zip(columns, row))
                        for row in rows
                    ],
                }

    except Exception:
        raise HTTPException(
            status_code=503,
            detail="Unable to retrieve industrial time series",
        )


@app.get("/api/v1/industrial/alarms/current")
def get_current_alarm():
    query = """
        SELECT recorded_at, numeric_value AS alarm_code
        FROM telemetry_readings
        WHERE tag = 'alarm_code'
        ORDER BY recorded_at DESC
        LIMIT 1
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cur:
                cur.execute(query)
                row = cur.fetchone()

        if row is None:
            return {"status": "unknown", "alarm_code": None}

        recorded_at, alarm_code = row
        code = int(alarm_code)

        return {
            "status": "active" if code != 0 else "normal",
            "alarm_code": code,
            "recorded_at": recorded_at.isoformat(),
        }

    except Exception as exc:
        raise HTTPException(status_code=503, detail="Database unavailable") from exc


@app.get("/api/v1/industrial/alarms/history")
def get_alarm_history(
    start: datetime = Query(...),
    end: datetime = Query(...),
    limit: int = Query(100, ge=1, le=1000),
):
    if start >= end:
        raise HTTPException(
            status_code=400,
            detail="Start time must be earlier than end time",
        )

    query = """
        WITH alarm_samples AS (
            SELECT
                recorded_at,
                numeric_value::INTEGER AS alarm_code,
                LAG(numeric_value::INTEGER) OVER (
                    ORDER BY recorded_at
                ) AS previous_code
            FROM telemetry_readings
            WHERE tag = 'alarm_code'
        ),
        changes AS (
            SELECT
                recorded_at,
                alarm_code,
                SUM(
                    CASE
                        WHEN alarm_code IS DISTINCT FROM previous_code
                        THEN 1 ELSE 0
                    END
                ) OVER (ORDER BY recorded_at) AS segment_id
            FROM alarm_samples
        ),
        segments AS (
            SELECT
                segment_id,
                alarm_code,
                MIN(recorded_at) AS started_at,
                MAX(recorded_at) AS last_seen_at
            FROM changes
            GROUP BY segment_id, alarm_code
        )
        SELECT
            alarm_code,
            started_at,
            last_seen_at,
            CASE
                WHEN last_seen_at = (SELECT MAX(recorded_at)
                    FROM telemetry_readings
                    WHERE tag = 'alarm_code')
                THEN NULL
                ELSE last_seen_at - started_at
            END AS duration
        FROM segments
        WHERE alarm_code <> 0
          AND started_at < %s
          AND last_seen_at >= %s
        ORDER BY started_at DESC
        LIMIT %s
    """

    try:
        with psycopg.connect(**DB_CONFIG) as conn:
            with conn.cursor() as cur:
                cur.execute(query, (end, start, limit))
                rows = cur.fetchall()

        return {
            "count": len(rows),
            "data": [
                {
                    "alarm_code": row[0],
                    "started_at": row[1].isoformat(),
                    "last_seen_at": row[2].isoformat(),
                    "duration": str(row[3]) if row[3] is not None else None,
                }
                for row in rows
            ],
        }

    except Exception as exc:
        raise HTTPException(
            status_code=503,
            detail="Database unavailable",
        ) from exc


@app.get("/api/v1/industrial/stream")
def industrial_stream():
    import json
    import time
    from fastapi.responses import StreamingResponse

    query = """
        SELECT
            recorded_at,
            MAX(text_value) FILTER (WHERE tag = 'machine_state') AS machine_state,
            MAX(numeric_value) FILTER (WHERE tag = 'pump_speed') AS pump_speed,
            MAX(numeric_value) FILTER (WHERE tag = 'pump_current') AS pump_current,
            MAX(numeric_value) FILTER (WHERE tag = 'line_pressure') AS line_pressure,
            MAX(numeric_value) FILTER (WHERE tag = 'tank_inlet_flow') AS inlet_flow,
            MAX(numeric_value) FILTER (WHERE tag = 'tank_outlet_flow') AS outlet_flow,
            MAX(numeric_value) FILTER (WHERE tag = 'tank_level') AS tank_level,
            MAX(numeric_value) FILTER (WHERE tag = 'bearing_temperature') AS bearing_temperature,
            MAX(numeric_value) FILTER (WHERE tag = 'bearing_vibration_rms') AS bearing_vibration,
            MAX(numeric_value) FILTER (WHERE tag = 'alarm_code') AS alarm_code,
            BOOL_OR(boolean_value) FILTER (WHERE tag = 'quality_flag') AS quality_flag,
            COUNT(*) AS available_tags
        FROM telemetry_readings
        WHERE source = 'opc-ua-demo-server'
          AND recorded_at = (
              SELECT MAX(recorded_at)
              FROM telemetry_readings
              WHERE source = 'opc-ua-demo-server'
          )
        GROUP BY recorded_at
    """

    def event_generator():
        last_recorded_at = None
        yield ": IDIP stream connected\n\n"

        while True:
            try:
                with psycopg.connect(**DB_CONFIG) as conn:
                    with conn.cursor() as cursor:
                        cursor.execute(query)
                        row = cursor.fetchone()

                        if row:
                            columns = [item.name for item in cursor.description]
                            payload = dict(zip(columns, row))
                            recorded_at = payload["recorded_at"]

                            if recorded_at != last_recorded_at:
                                payload["recorded_at"] = recorded_at.isoformat()
                                yield f"data: {json.dumps(payload)}\n\n"
                                last_recorded_at = recorded_at

            except Exception:
                yield ": temporary database read error\n\n"

            time.sleep(1)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
        },
    )
