-- 1. Raw one-minute aggregates
CREATE TABLE IF NOT EXISTS telemetry_1m (
    bucket_start TIMESTAMPTZ NOT NULL,
    source VARCHAR(100) NOT NULL,
    tag VARCHAR(100) NOT NULL,
    tag_name VARCHAR(150) NOT NULL,
    node_id INTEGER NOT NULL,
    data_type VARCHAR(20) NOT NULL,
    unit VARCHAR(30),
    sample_count INTEGER NOT NULL,
    avg_value DOUBLE PRECISION,
    min_value DOUBLE PRECISION,
    max_value DOUBLE PRECISION,
    stddev_value DOUBLE PRECISION,
    last_numeric_value DOUBLE PRECISION,
    last_text_value TEXT,
    last_boolean_value BOOLEAN,
    last_recorded_at TIMESTAMPTZ,
    quality_status VARCHAR(20) NOT NULL DEFAULT 'unknown',
    missing_samples INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (bucket_start, tag)
);

CREATE INDEX IF NOT EXISTS idx_telemetry_1m_tag_time
    ON telemetry_1m (tag, bucket_start DESC);


-- 2. Clean one-minute aggregates
CREATE TABLE IF NOT EXISTS telemetry_clean_1m (
    bucket_start TIMESTAMPTZ NOT NULL,
    tag VARCHAR(100) NOT NULL,
    sample_count INTEGER NOT NULL,
    invalid_count INTEGER NOT NULL DEFAULT 0,
    avg_value DOUBLE PRECISION,
    min_value DOUBLE PRECISION,
    max_value DOUBLE PRECISION,
    stddev_value DOUBLE PRECISION,
    PRIMARY KEY (bucket_start, tag)
);

CREATE INDEX IF NOT EXISTS idx_telemetry_clean_1m_tag_time
    ON telemetry_clean_1m (tag, bucket_start DESC);


-- 3. Data quality classification
CREATE OR REPLACE FUNCTION update_telemetry_quality()
RETURNS TRIGGER AS $$
DECLARE
    first_bucket TIMESTAMPTZ;
BEGIN
    SELECT date_trunc('minute', MIN(recorded_at))
    INTO first_bucket
    FROM telemetry_readings;

    IF NEW.bucket_start = first_bucket THEN
        NEW.quality_status := 'partial';
        NEW.missing_samples := 0;
    ELSIF NEW.sample_count >= 59 THEN
        NEW.quality_status := 'complete';
        NEW.missing_samples := 0;
    ELSE
        NEW.quality_status := 'incomplete';
        NEW.missing_samples := 60 - NEW.sample_count;
    END IF;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_telemetry_quality ON telemetry_1m;

CREATE TRIGGER trg_telemetry_quality
BEFORE INSERT OR UPDATE ON telemetry_1m
FOR EACH ROW
EXECUTE FUNCTION update_telemetry_quality();


-- 4. Clean raw telemetry view
CREATE OR REPLACE VIEW telemetry_readings_clean AS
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
FROM telemetry_readings r;


-- 5. Unified industrial metrics view
CREATE OR REPLACE VIEW industrial_metrics_1m AS
WITH operational AS (
    SELECT
        bucket_start,
        MAX(last_text_value)
            FILTER (WHERE tag = 'machine_state') AS machine_state,
        BOOL_OR(last_boolean_value)
            FILTER (WHERE tag = 'quality_flag') AS quality_flag,
        COUNT(*) AS available_tags,
        COUNT(*) FILTER (
            WHERE quality_status = 'complete'
        ) AS complete_tags,
        SUM(missing_samples) AS missing_samples
    FROM telemetry_1m
    GROUP BY bucket_start
),
clean_metrics AS (
    SELECT
        bucket_start,
        MAX(avg_value) FILTER (WHERE tag = 'pump_speed')
            AS pump_speed_rpm,
        MAX(avg_value) FILTER (WHERE tag = 'pump_current')
            AS pump_current_a,
        MAX(avg_value) FILTER (WHERE tag = 'line_pressure')
            AS line_pressure_kpa,
        MAX(avg_value) FILTER (WHERE tag = 'tank_inlet_flow')
            AS inlet_flow_lpm,
        MAX(avg_value) FILTER (WHERE tag = 'tank_outlet_flow')
            AS outlet_flow_lpm,
        MAX(avg_value) FILTER (WHERE tag = 'tank_level')
            AS tank_level_pct,
        MAX(avg_value) FILTER (WHERE tag = 'bearing_temperature')
            AS bearing_temperature_c,
        MAX(avg_value) FILTER (WHERE tag = 'bearing_vibration_rms')
            AS bearing_vibration_mms,
        MAX(avg_value) FILTER (WHERE tag = 'alarm_code')
            AS alarm_code,
        COUNT(*) FILTER (WHERE sample_count > 0)
            AS clean_available_tags,
        SUM(invalid_count) AS invalid_samples
    FROM telemetry_clean_1m
    GROUP BY bucket_start
)
SELECT
    o.bucket_start,
    o.machine_state,
    c.pump_speed_rpm,
    c.pump_current_a,
    c.line_pressure_kpa,
    c.inlet_flow_lpm,
    c.outlet_flow_lpm,
    c.tank_level_pct,
    c.bearing_temperature_c,
    c.bearing_vibration_mms,
    c.alarm_code,
    o.quality_flag,
    o.available_tags,
    o.complete_tags,
    c.clean_available_tags,
    c.invalid_samples,
    o.missing_samples
FROM operational o
LEFT JOIN clean_metrics c
    ON c.bucket_start = o.bucket_start;
