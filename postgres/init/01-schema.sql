CREATE TABLE IF NOT EXISTS telemetry_readings (
    id BIGINT GENERATED ALWAYS AS IDENTITY,
    recorded_at TIMESTAMPTZ NOT NULL,
    source VARCHAR(100) NOT NULL,
    tag VARCHAR(100) NOT NULL,
    tag_name VARCHAR(150) NOT NULL,
    node_id INTEGER NOT NULL,
    data_type VARCHAR(20) NOT NULL,
    unit VARCHAR(30),
    numeric_value DOUBLE PRECISION,
    text_value TEXT,
    boolean_value BOOLEAN,

    CONSTRAINT telemetry_readings_pkey
        PRIMARY KEY (recorded_at, id),

    CONSTRAINT valid_data_type
        CHECK (data_type IN ('double', 'uint32', 'string', 'boolean')),

    CONSTRAINT valid_value_column
        CHECK (
            (
                data_type IN ('double', 'uint32')
                AND numeric_value IS NOT NULL
                AND text_value IS NULL
                AND boolean_value IS NULL
            )
            OR
            (
                data_type = 'string'
                AND numeric_value IS NULL
                AND text_value IS NOT NULL
                AND boolean_value IS NULL
            )
            OR
            (
                data_type = 'boolean'
                AND numeric_value IS NULL
                AND text_value IS NULL
                AND boolean_value IS NOT NULL
            )
        ),

    CONSTRAINT uq_telemetry_source_tag_time
        UNIQUE (recorded_at, source, tag)
) PARTITION BY RANGE (recorded_at);


-- Create daily UTC partitions for today and the next two days.
DO $$
DECLARE
    partition_day DATE;
    partition_name TEXT;
BEGIN
    FOR partition_day IN
        SELECT generate_series(
            (NOW() AT TIME ZONE 'UTC')::DATE,
            (NOW() AT TIME ZONE 'UTC')::DATE + 2,
            INTERVAL '1 day'
        )::DATE
    LOOP
        partition_name :=
            'telemetry_readings_p' ||
            TO_CHAR(partition_day, 'YYYYMMDD');

        EXECUTE FORMAT(
            'CREATE TABLE IF NOT EXISTS public.%I
             PARTITION OF public.telemetry_readings
             FOR VALUES FROM (%L) TO (%L)',
            partition_name,
            partition_day::TIMESTAMP AT TIME ZONE 'UTC',
            (partition_day + 1)::TIMESTAMP AT TIME ZONE 'UTC'
        );
    END LOOP;
END;
$$;


CREATE INDEX IF NOT EXISTS idx_telemetry_tag_time
    ON telemetry_readings (tag, recorded_at DESC);

CREATE INDEX IF NOT EXISTS idx_telemetry_recorded_at
    ON telemetry_readings (recorded_at DESC);
