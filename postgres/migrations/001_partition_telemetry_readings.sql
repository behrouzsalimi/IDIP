BEGIN;

-- Prevent concurrent writes during migration.
LOCK TABLE public.telemetry_readings IN ACCESS EXCLUSIVE MODE;

-- Create the new partitioned table.
CREATE TABLE public.telemetry_readings_partitioned (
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

    CONSTRAINT telemetry_readings_partitioned_pkey
        PRIMARY KEY (recorded_at, id),

    CONSTRAINT valid_data_type
        CHECK (data_type IN ('double', 'uint32', 'string', 'boolean')),

    CONSTRAINT valid_value_column
        CHECK (
            (data_type IN ('double', 'uint32')
                AND numeric_value IS NOT NULL
                AND text_value IS NULL
                AND boolean_value IS NULL)
            OR
            (data_type = 'string'
                AND numeric_value IS NULL
                AND text_value IS NOT NULL
                AND boolean_value IS NULL)
            OR
            (data_type = 'boolean'
                AND numeric_value IS NULL
                AND text_value IS NULL
                AND boolean_value IS NOT NULL)
        ),

    CONSTRAINT uq_telemetry_source_tag_time_partitioned
        UNIQUE (recorded_at, source, tag)
) PARTITION BY RANGE (recorded_at);


-- Create daily UTC partitions for existing data and two future days.
DO $$
DECLARE
    first_day DATE;
    last_day DATE;
    partition_day DATE;
    partition_name TEXT;
BEGIN
    SELECT
        MIN(recorded_at AT TIME ZONE 'UTC')::DATE,
        MAX(recorded_at AT TIME ZONE 'UTC')::DATE
    INTO first_day, last_day
    FROM public.telemetry_readings;

    IF first_day IS NULL THEN
        RAISE EXCEPTION 'Source table is empty; migration aborted.';
    END IF;

    FOR partition_day IN
        SELECT generate_series(
            first_day,
            last_day + 2,
            INTERVAL '1 day'
        )::DATE
    LOOP
        partition_name :=
            'telemetry_readings_p' ||
            TO_CHAR(partition_day, 'YYYYMMDD');

        EXECUTE FORMAT(
            'CREATE TABLE public.%I PARTITION OF public.telemetry_readings_partitioned
             FOR VALUES FROM (%L) TO (%L)',
            partition_name,
            partition_day::TIMESTAMP AT TIME ZONE 'UTC',
            (partition_day + 1)::TIMESTAMP AT TIME ZONE 'UTC'
        );
    END LOOP;
END;
$$;


-- Copy all existing records without changing their IDs.
INSERT INTO public.telemetry_readings_partitioned (
    id, recorded_at, source, tag, tag_name, node_id,
    data_type, unit, numeric_value, text_value, boolean_value
)
OVERRIDING SYSTEM VALUE
SELECT
    id, recorded_at, source, tag, tag_name, node_id,
    data_type, unit, numeric_value, text_value, boolean_value
FROM public.telemetry_readings;


-- Verify row counts before swapping tables.
DO $$
DECLARE
    source_count BIGINT;
    target_count BIGINT;
BEGIN
    SELECT COUNT(*) INTO source_count
    FROM public.telemetry_readings;

    SELECT COUNT(*) INTO target_count
    FROM public.telemetry_readings_partitioned;

    IF source_count <> target_count THEN
        RAISE EXCEPTION
            'Migration validation failed: source %, target %',
            source_count, target_count;
    END IF;
END;
$$;


-- Synchronize the new identity sequence.
SELECT setval(
    pg_get_serial_sequence(
        'public.telemetry_readings_partitioned', 'id'
    ),
    (SELECT MAX(id) FROM public.telemetry_readings_partitioned),
    TRUE
);


-- Replace the old table while retaining it temporarily for rollback.
DROP VIEW public.telemetry_readings_clean;

ALTER TABLE public.telemetry_readings
    RENAME TO telemetry_readings_legacy;

ALTER TABLE public.telemetry_readings_partitioned
    RENAME TO telemetry_readings;


-- Create indexes on the new partitioned table.
CREATE INDEX idx_telemetry_tag_time_partitioned
    ON public.telemetry_readings (tag, recorded_at DESC);

CREATE INDEX idx_telemetry_recorded_at_partitioned
    ON public.telemetry_readings (recorded_at DESC);


-- Restore the clean-data view.
CREATE VIEW public.telemetry_readings_clean AS
SELECT
    r.*,

    CASE
        WHEN numeric_value IS NULL THEN NULL
        WHEN tag = 'pump_speed'
            AND (numeric_value < 0 OR numeric_value > 3600) THEN NULL
        WHEN tag = 'pump_current'
            AND (numeric_value < 0 OR numeric_value > 50) THEN NULL
        WHEN tag = 'line_pressure'
            AND (numeric_value < 0 OR numeric_value > 500) THEN NULL
        WHEN tag IN ('tank_inlet_flow', 'tank_outlet_flow')
            AND (numeric_value < 0 OR numeric_value > 100) THEN NULL
        WHEN tag = 'tank_level'
            AND (numeric_value < 0 OR numeric_value > 100) THEN NULL
        WHEN tag = 'bearing_temperature'
            AND (numeric_value < 0 OR numeric_value > 150) THEN NULL
        WHEN tag = 'bearing_vibration_rms'
            AND (numeric_value < 0 OR numeric_value > 50) THEN NULL
        ELSE numeric_value
    END AS clean_numeric_value,

    CASE
        WHEN numeric_value IS NULL THEN 'not_applicable'
        WHEN tag = 'pump_speed'
            AND (numeric_value < 0 OR numeric_value > 3600) THEN 'out_of_range'
        WHEN tag = 'pump_current'
            AND (numeric_value < 0 OR numeric_value > 50) THEN 'out_of_range'
        WHEN tag = 'line_pressure'
            AND (numeric_value < 0 OR numeric_value > 500) THEN 'out_of_range'
        WHEN tag IN ('tank_inlet_flow', 'tank_outlet_flow')
            AND (numeric_value < 0 OR numeric_value > 100) THEN 'out_of_range'
        WHEN tag = 'tank_level'
            AND (numeric_value < 0 OR numeric_value > 100) THEN 'out_of_range'
        WHEN tag = 'bearing_temperature'
            AND (numeric_value < 0 OR numeric_value > 150) THEN 'out_of_range'
        WHEN tag = 'bearing_vibration_rms'
            AND (numeric_value < 0 OR numeric_value > 50) THEN 'out_of_range'
        ELSE 'valid'
    END AS validation_status
FROM public.telemetry_readings r;


-- Restore read-only API permissions.
GRANT SELECT ON public.telemetry_readings
    TO idip_readonly;

GRANT SELECT ON public.telemetry_readings_clean
    TO idip_readonly;

COMMIT;
