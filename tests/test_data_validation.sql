\set ON_ERROR_STOP on

BEGIN;

-- Fixed test data for aggregation.
INSERT INTO telemetry_readings (
    recorded_at, source, tag, tag_name, node_id,
    data_type, unit, numeric_value
)
VALUES
(date_trunc('minute', NOW()) - interval '10 minutes' + interval '1 second', 'benchmark', 'test_aggregation', 'Test', 1, 'double', 'unit', 10),
(date_trunc('minute', NOW()) - interval '10 minutes' + interval '2 seconds', 'benchmark', 'test_aggregation', 'Test', 1, 'double', 'unit', 20),
(date_trunc('minute', NOW()) - interval '10 minutes' + interval '3 seconds', 'benchmark', 'test_aggregation', 'Test', 1, 'double', 'unit', 30),
(date_trunc('minute', NOW()) - interval '10 minutes' + interval '4 seconds', 'benchmark', 'test_aggregation', 'Test', 1, 'double', 'unit', 40);

DO $$
DECLARE
    avg_value DOUBLE PRECISION;
    min_value DOUBLE PRECISION;
    max_value DOUBLE PRECISION;
    sample_count INTEGER;
BEGIN
    SELECT AVG(numeric_value), MIN(numeric_value),
           MAX(numeric_value), COUNT(*)
    INTO avg_value, min_value, max_value, sample_count
    FROM telemetry_readings
    WHERE tag = 'test_aggregation';

    ASSERT avg_value = 25;
    ASSERT min_value = 10;
    ASSERT max_value = 40;
    ASSERT sample_count = 4;
END;
$$;

-- Range validation: valid boundaries and invalid values.
INSERT INTO telemetry_readings (
    recorded_at, source, tag, tag_name, node_id,
    data_type, unit, numeric_value
)
VALUES
(date_trunc('minute', NOW()) - interval '9 minutes' + interval '1 second', 'benchmark', 'pump_speed', 'Pump Speed', 2, 'double', 'rpm', 0),
(date_trunc('minute', NOW()) - interval '9 minutes' + interval '2 seconds', 'benchmark', 'pump_speed', 'Pump Speed', 2, 'double', 'rpm', 3600),
(date_trunc('minute', NOW()) - interval '9 minutes' + interval '3 seconds', 'benchmark', 'pump_speed', 'Pump Speed', 2, 'double', 'rpm', -1),
(date_trunc('minute', NOW()) - interval '9 minutes' + interval '4 seconds', 'benchmark', 'pump_speed', 'Pump Speed', 2, 'double', 'rpm', 3601);

DO $$
DECLARE
    valid_count INTEGER;
    invalid_count INTEGER;
BEGIN
    SELECT
        COUNT(*) FILTER (WHERE validation_status = 'valid'),
        COUNT(*) FILTER (WHERE validation_status = 'out_of_range')
    INTO valid_count, invalid_count
    FROM telemetry_readings_clean
    WHERE tag = 'pump_speed'
      AND source = 'benchmark';

    ASSERT valid_count = 2;
    ASSERT invalid_count = 2;
END;
$$;

ROLLBACK;

SELECT 'Aggregation: PASS' AS result;
SELECT 'Range validation: PASS' AS result;
