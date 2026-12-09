-- ============================================================================
-- NexStock Migration - 0041_batch_tracking_alert_action_and_barcode_type.sql
-- TARGET ENGINE: PostgreSQL 15+ / Supabase SQL Editor
-- PREREQUISITE: Must be executed AFTER 0040_professional_trial_default_and_repair.sql
-- Objective:
--   1. Allow 'ENABLE_BATCH_TRACKING' in `stock_config_alerts.resolution_action`.
--   2. Allow standard barcode symbologies ('EAN13', 'EAN8', 'UPCA', 'UPCE',
--      'CODE39', 'ITF', 'QR', 'CUSTOM') alongside 'CODE128' and 'GS1_128' in
--      `inventory_batches.internal_barcode_type` so batch-linked barcodes created
--      from Products Barcode Management sync canonically with Batches & Expiry.
-- ============================================================================

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM schema_migrations WHERE version = 40) THEN
    RAISE EXCEPTION 'MIGRATION_SEQUENCE_ERROR: Migration 0040 must be applied before 0041.';
  END IF;
END $$;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'stock_config_alerts'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%resolution_action%'
  LOOP
    EXECUTE 'ALTER TABLE stock_config_alerts DROP CONSTRAINT IF EXISTS ' || quote_ident(v_con.conname);
  END LOOP;

  ALTER TABLE stock_config_alerts
    ADD CONSTRAINT chk_stock_config_alerts_resolution_action CHECK (
      resolution_action IS NULL OR resolution_action IN (
        'KEEP_GLOBAL_PRICE',
        'SET_INTAKE_SPECIFIC_PRICE',
        'CREATE_INTAKE_BARCODE',
        'UPDATE_GLOBAL_WITH_APPROVAL',
        'UPDATE_UOM_CONVERSION',
        'ENABLE_BATCH_TRACKING',
        'DISMISS'
      )
    );
END $$;

DO $$
DECLARE
  v_con record;
BEGIN
  FOR v_con IN
    SELECT conname
    FROM pg_constraint
    WHERE conrelid = 'inventory_batches'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%internal_barcode_type%'
  LOOP
    EXECUTE 'ALTER TABLE inventory_batches DROP CONSTRAINT IF EXISTS ' || quote_ident(v_con.conname);
  END LOOP;

  ALTER TABLE inventory_batches
    ADD CONSTRAINT chk_inventory_batches_internal_barcode_type CHECK (
      internal_barcode_type IN (
        'CODE128',
        'GS1_128',
        'EAN13',
        'EAN8',
        'UPCA',
        'UPCE',
        'CODE39',
        'ITF',
        'QR',
        'CUSTOM'
      )
    );
END $$;

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  41,
  '0041_batch_tracking_alert_action_and_barcode_type',
  '0041_batch_tracking_alert_action_and_barcode_type.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
