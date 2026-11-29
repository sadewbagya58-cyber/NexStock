-- ============================================================================
-- NexStock — PostgreSQL Migration 0035
-- Module: POS Return Cash Reconciliation, Refund Lifecycle & QA Improvements
-- Notes:
--   - 100% idempotent and RLS-enforced via (tenant_id) composite keys.
--   - Links POS cash refunds to pos_cash_adjustments (source_type='POS_RETURN',
--     pos_return_id) with a unique partial index to prevent duplicate deductions
--     and enable reports.service.ts to exclude them from shiftCashOut.
--   - Tracks return refund lifecycle (PAID | PENDING | RECORDED | FAILED) and
--     originating shift/register on pos_returns for accurate shift reconciliation.
-- ============================================================================

DO $$
BEGIN
  IF to_regclass('public.waste_logs') IS NULL THEN
    RAISE EXCEPTION 'MIGRATION_ORDER_ERROR: 0034_waste_log_management must be applied before 0035';
  END IF;
END $$;

-- ----------------------------------------------------------------------------
-- 1. Extend pos_cash_adjustments for Traceable Return Cash Refunds
-- ----------------------------------------------------------------------------

ALTER TABLE pos_cash_adjustments
  ADD COLUMN IF NOT EXISTS pos_return_id uuid,
  ADD COLUMN IF NOT EXISTS source_type text NOT NULL DEFAULT 'MANUAL';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pos_cash_adjustments'::regclass
      AND conname = 'chk_pos_cash_adjustments_source_type'
  ) THEN
    ALTER TABLE pos_cash_adjustments
      ADD CONSTRAINT chk_pos_cash_adjustments_source_type
      CHECK (source_type IN ('MANUAL', 'POS_RETURN'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pos_cash_adjustments'::regclass
      AND conname = 'fk_pos_cash_adjustments_pos_return'
  ) THEN
    ALTER TABLE pos_cash_adjustments
      ADD CONSTRAINT fk_pos_cash_adjustments_pos_return
      FOREIGN KEY (tenant_id, pos_return_id)
      REFERENCES pos_returns (tenant_id, id);
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS uq_pos_cash_adjustments_pos_return
  ON pos_cash_adjustments (tenant_id, pos_return_id)
  WHERE pos_return_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_pos_cash_adjustments_source
  ON pos_cash_adjustments (tenant_id, source_type, shift_id);

-- ----------------------------------------------------------------------------
-- 2. Extend pos_returns with Shift, Register & Refund Settlement Lifecycle
-- ----------------------------------------------------------------------------

ALTER TABLE pos_returns
  ADD COLUMN IF NOT EXISTS shift_id uuid,
  ADD COLUMN IF NOT EXISTS register_id uuid,
  ADD COLUMN IF NOT EXISTS cash_adjustment_id uuid,
  ADD COLUMN IF NOT EXISTS refund_status text NOT NULL DEFAULT 'RECORDED',
  ADD COLUMN IF NOT EXISTS refund_paid_at timestamptz,
  ADD COLUMN IF NOT EXISTS refund_paid_by_user_id uuid,
  ADD COLUMN IF NOT EXISTS refund_reference text;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pos_returns'::regclass
      AND conname = 'chk_pos_returns_refund_status'
  ) THEN
    ALTER TABLE pos_returns
      ADD CONSTRAINT chk_pos_returns_refund_status
      CHECK (refund_status IN ('PAID', 'PENDING', 'RECORDED', 'FAILED'));
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pos_returns'::regclass
      AND conname = 'fk_pos_returns_shift'
  ) THEN
    ALTER TABLE pos_returns
      ADD CONSTRAINT fk_pos_returns_shift
      FOREIGN KEY (tenant_id, shift_id)
      REFERENCES pos_shifts (tenant_id, id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pos_returns'::regclass
      AND conname = 'fk_pos_returns_register'
  ) THEN
    ALTER TABLE pos_returns
      ADD CONSTRAINT fk_pos_returns_register
      FOREIGN KEY (tenant_id, register_id)
      REFERENCES pos_registers (tenant_id, id);
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conrelid = 'pos_returns'::regclass
      AND conname = 'fk_pos_returns_cash_adjustment'
  ) THEN
    ALTER TABLE pos_returns
      ADD CONSTRAINT fk_pos_returns_cash_adjustment
      FOREIGN KEY (tenant_id, cash_adjustment_id)
      REFERENCES pos_cash_adjustments (tenant_id, id);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_pos_returns_invoice_created
  ON pos_returns (tenant_id, invoice_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pos_returns_shift
  ON pos_returns (tenant_id, shift_id)
  WHERE shift_id IS NOT NULL;

GRANT SELECT, INSERT, UPDATE ON TABLE pos_returns TO nexstock_app_user;

-- ============================================================================
-- 3. REGISTER MIGRATION 35
-- ============================================================================

INSERT INTO schema_migrations (version, name, filename)
VALUES (
  35,
  '0035_qa_product_quality_and_refund_reconciliation',
  '0035_qa_product_quality_and_refund_reconciliation.sql'
)
ON CONFLICT (version) DO UPDATE
  SET applied_at = clock_timestamp(),
      filename = EXCLUDED.filename;
