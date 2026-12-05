-- ============================================================================
-- NexStock — Local SQLite Schema Migration (Tauri Desktop & Mobile)
-- Version: 0012
-- Module: Offline Local Branch Contact Fields for Exact POS Receipts (FR-POS-01)
-- Note: Uses STRICT companion table so migrations remain 100% idempotent when
--       re-executed directly without composite FK conflicts.
-- ============================================================================

CREATE TABLE IF NOT EXISTS local_branch_contacts (
  tenant_id TEXT NOT NULL,
  branch_id TEXT NOT NULL,
  address TEXT,
  phone TEXT,
  city TEXT,
  email TEXT,
  updated_at TEXT NOT NULL,
  PRIMARY KEY (tenant_id, branch_id)
) STRICT;
