use crate::crypto_backup::{
    decrypt_and_verify_recovery_backup, encrypt_recovery_backup_json,
    EncryptedRecoveryBackupEnvelope, CURRENT_DESKTOP_SQLITE_SCHEMA_VERSION,
};
use crate::db::{
    verify_isolated_staging_sqlite_snapshot, DbEncryptionStatus, DesktopDbState,
};
use crate::security::{
    auth_session_path_for, clear_refresh_session, db_key_path_for, default_secret_store,
    load_existing_db_key, load_refresh_session, store_refresh_session, ProtectedAuthSession,
};
use chrono::{Duration, Utc};
use rusqlite::{params, OptionalExtension};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::State;
use uuid::Uuid;
use zeroize::Zeroizing;

/// Exact fixed-point decimal string parser (no floating point drift).
fn parse_decimal_to_scaled_i64(raw: &str, scale: u32) -> i64 {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return 0;
    }
    let (negative, rest) = if let Some(s) = trimmed.strip_prefix('-') {
        (true, s)
    } else if let Some(s) = trimmed.strip_prefix('+') {
        (false, s)
    } else {
        (false, trimmed)
    };

    let mut parts = rest.splitn(2, '.');
    let int_str = parts.next().unwrap_or("0");
    let frac_str = parts.next().unwrap_or("");

    let int_val: i128 = int_str.parse::<i128>().unwrap_or(0);
    let factor: i128 = 10_i128.pow(scale);

    let mut padded_frac = String::with_capacity(scale as usize);
    for (idx, ch) in frac_str.chars().enumerate() {
        if idx >= scale as usize {
            break;
        }
        if ch.is_ascii_digit() {
            padded_frac.push(ch);
        }
    }
    while padded_frac.len() < scale as usize {
        padded_frac.push('0');
    }
    let frac_val: i128 = padded_frac.parse::<i128>().unwrap_or(0);
    let combined = int_val.saturating_mul(factor).saturating_add(frac_val);
    let signed = if negative { -combined } else { combined };
    signed.clamp(i64::MIN as i128, i64::MAX as i128) as i64
}

fn format_scaled_i64(value: i64, scale: u32) -> String {
    let factor: i128 = 10_i128.pow(scale);
    let v = value as i128;
    let sign = if v < 0 { "-" } else { "" };
    let abs_v = v.abs();
    let whole = abs_v / factor;
    let frac = abs_v % factor;
    if scale == 0 {
        format!("{sign}{whole}")
    } else {
        format!("{sign}{whole}.{frac:0width$}", width = scale as usize)
    }
}

fn json_str<'a>(val: &'a Value, key: &str) -> Option<&'a str> {
    val.get(key).and_then(|v| v.as_str())
}

fn json_bool(val: &Value, key: &str, default_val: bool) -> bool {
    val.get(key).and_then(|v| v.as_bool()).unwrap_or(default_val)
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopRuntimeStatus {
    pub schema_version: i64,
    pub db_path: String,
    pub pending_outbox_count: i64,
    pub quarantined_outbox_count: i64,
    pub queued_print_jobs: i64,
    pub cached_products_count: i64,
    pub cached_batches_count: i64,
    pub open_conflicts_count: i64,
    pub sqlcipher_active: bool,
    pub cipher_version: String,
    pub cipher_spec: String,
    pub key_protection: String,
    pub migrated_from_plaintext: bool,
    pub has_protected_refresh_session: bool,
    pub encryption: DbEncryptionStatus,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SaveSyncSnapshotRequest {
    pub tenant_id: String,
    pub branch_id: Option<String>,
    pub warehouse_id: Option<String>,
    pub device_id: Option<String>,
    pub currency_code: Option<String>,
    pub synced_at: Option<String>,
    pub clear_pending_deltas: Option<bool>,
    pub branding: Option<Value>,
    pub policies: Option<Value>,
    pub global_prices: Option<Vec<Value>>,
    pub products: Option<Vec<Value>>,
    pub branch_overrides: Option<Vec<Value>>,
    pub batches: Option<Vec<Value>>,
    pub categories: Option<Vec<Value>>,
    pub barcodes: Option<Vec<Value>>,
    pub unit_conversions: Option<Vec<Value>>,
    pub intake_lots: Option<Vec<Value>>,
    pub tax_groups: Option<Vec<Value>>,
    pub tax_rates: Option<Vec<Value>>,
    pub customers: Option<Vec<Value>>,
    pub branches: Option<Vec<Value>>,
    pub warehouses: Option<Vec<Value>>,
    pub registers: Option<Vec<Value>>,
    pub balances: Option<Vec<Value>>,
    pub serials: Option<Vec<Value>>,
    pub device_authorization: Option<Value>,
    pub subscription_state: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineBarcodeLookupRequest {
    pub tenant_id: String,
    pub warehouse_id: String,
    pub code: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineBarcodeResolution {
    pub match_type: String,
    pub product_id: Option<String>,
    pub sku: Option<String>,
    pub name: Option<String>,
    pub base_uom: Option<String>,
    pub batch_id: Option<String>,
    pub batch_number: Option<String>,
    pub internal_barcode: Option<String>,
    pub available_quantity: Option<String>,
    pub selling_price: Option<String>,
    pub pricing_source: Option<String>,
    pub expiry_date: Option<String>,
    pub allocation_policy: Option<String>,
    pub is_blocked: bool,
    pub block_reason: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct OfflineSaleLineInput {
    pub line_id: Option<String>,
    pub product_id: String,
    pub sku: String,
    pub product_name: String,
    pub batch_id: Option<String>,
    pub serial_id: Option<String>,
    pub stock_intake_lot_id: Option<String>,
    pub uom_code: String,
    pub quantity: String,
    pub normalized_base_qty: Option<String>,
    pub conversion_factor_to_base: Option<String>,
    pub unit_price: String,
    pub unit_cost_snapshot: String,
    pub discount_amount: Option<String>,
    pub tax_amount: Option<String>,
    pub line_total: String,
    pub entry_source: String,
    pub scanned_barcode: Option<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueOfflineSaleRequest {
    pub invoice_id: Option<String>,
    pub command_id: Option<String>,
    pub invoice_number: Option<String>,
    pub idempotency_key: Option<String>,
    pub tenant_id: String,
    pub branch_id: String,
    pub warehouse_id: String,
    pub register_id: String,
    pub shift_id: String,
    pub cashier_user_id: String,
    pub device_id: String,
    pub currency_code: String,
    pub subtotal_amount: Option<String>,
    pub discount_amount: Option<String>,
    pub tax_amount: Option<String>,
    pub grand_total: String,
    pub change_given: Option<String>,
    pub payment_method: String,
    pub tendered_amount: String,
    pub customer_id: Option<String>,
    pub customer_name: Option<String>,
    pub notes: Option<String>,
    pub lines: Vec<OfflineSaleLineInput>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueOfflineSaleResult {
    pub invoice_id: String,
    pub invoice_number: String,
    pub command_id: String,
    pub outbox_status: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueuePrintJobRequest {
    pub tenant_id: String,
    pub branch_id: Option<String>,
    pub product_id: String,
    pub batch_id: String,
    pub barcode_value: String,
    pub label_format: String,
    pub print_quantity: i64,
    pub is_reprint: bool,
    pub printed_by_user_id: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlushSyncOutboxRequest {
    pub api_base_url: String,
    pub bearer_token: String,
    pub tenant_id: String,
    pub branch_id: Option<String>,
    pub device_id: String,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FlushSyncOutboxResult {
    pub submitted: usize,
    pub applied: usize,
    pub duplicates: usize,
    pub conflict_flagged: usize,
    pub quarantined: usize,
    pub errors: Vec<String>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ApplySyncReceiptsRequest {
    pub tenant_id: String,
    pub branch_id: Option<String>,
    pub device_id: String,
    pub receipts: Vec<Value>,
}

struct ReceiptMatchContext {
    branch_id: String,
    device_id: String,
    command_type: String,
    payload_json: String,
}

fn apply_sync_receipts_in_tx(
    tx: &rusqlite::Transaction<'_>,
    tenant_id: &str,
    default_branch_id: Option<&str>,
    default_device_id: &str,
    receipts: &[Value],
    row_lookup: &std::collections::HashMap<String, ReceiptMatchContext>,
) -> Result<(usize, usize, usize, usize, Vec<String>), String> {
    let now = Utc::now().to_rfc3339();
    let mut applied: usize = 0;
    let mut duplicates: usize = 0;
    let mut conflict_flagged: usize = 0;
    let mut quarantined: usize = 0;
    let mut err_msgs = Vec::new();

    for rec in receipts {
        let Some(cmd_id) = json_str(rec, "commandId") else { continue };
        let status_str = json_str(rec, "status").unwrap_or("APPLIED");
        let is_quarantined = status_str == "QUARANTINED";
        let is_flag = status_str == "APPLIED_WITH_CONFLICT_FLAG";
        let conflict_code = json_str(rec, "conflictCode");
        let err_msg = json_str(rec, "errorMessage").or(conflict_code);
        let srv_ref_id = json_str(rec, "serverReferenceId");
        let srv_ref_num = json_str(rec, "serverReferenceNumber");

        match status_str {
            "APPLIED" => applied += 1,
            "DUPLICATE_IGNORED" => duplicates += 1,
            "APPLIED_WITH_CONFLICT_FLAG" => conflict_flagged += 1,
            "QUARANTINED" => {
                quarantined += 1;
                err_msgs.push(format!("{cmd_id}: {}", err_msg.unwrap_or("Quarantined by server")));
            }
            _ => applied += 1,
        }

        let next_outbox_status = if is_quarantined { "QUARANTINED" } else { "SYNCED" };
        tx.execute(
            "UPDATE local_sync_outbox
             SET status = ?1, last_error = ?2, server_ack_at = ?3
             WHERE command_id = ?4",
            params![next_outbox_status, err_msg, now, cmd_id],
        )
        .map_err(|e| format!("Failed updating outbox ack: {e}"))?;

        let next_meta_state = if is_quarantined {
            "QUARANTINED"
        } else if is_flag {
            "CONFLICT_FLAGGED"
        } else {
            "SERVER_CONFIRMED"
        };
        let _ = tx.execute(
            "UPDATE local_sales_invoice_sync_meta
             SET sync_state = ?1,
                 server_invoice_id = COALESCE(?2, server_invoice_id),
                 server_invoice_number = COALESCE(?3, server_invoice_number),
                 server_confirmed = ?4,
                 conflict_reason = ?5,
                 updated_at = ?6
             WHERE tenant_id = ?7 AND outbox_command_id = ?8",
            params![
                next_meta_state,
                srv_ref_id,
                srv_ref_num,
                if is_quarantined { 0i64 } else { 1i64 },
                err_msg,
                now,
                tenant_id,
                cmd_id
            ],
        );

        let _ = tx.execute(
            "UPDATE local_inventory_movements_queue
             SET sync_state = ?1, server_reference_id = COALESCE(?2, server_reference_id),
                 conflict_reason = ?3, synced_at = ?4
             WHERE tenant_id = ?5 AND outbox_command_id = ?6",
            params![next_meta_state, srv_ref_id, err_msg, now, tenant_id, cmd_id],
        );
        let _ = tx.execute(
            "UPDATE local_stock_transfers
             SET sync_state = ?1,
                 status = CASE WHEN ?1 IN ('SERVER_CONFIRMED', 'CONFLICT_FLAGGED', 'QUARANTINED') THEN ?1 ELSE status END,
                 server_transfer_id = COALESCE(?2, server_transfer_id),
                 server_transfer_number = COALESCE(?3, server_transfer_number),
                 conflict_reason = ?4, synced_at = ?5
             WHERE tenant_id = ?6 AND outbox_command_id = ?7",
            params![next_meta_state, srv_ref_id, srv_ref_num, err_msg, now, tenant_id, cmd_id],
        );
        let _ = tx.execute(
            "UPDATE local_waste_drafts_queue
             SET sync_state = ?1, server_waste_log_id = COALESCE(?2, server_waste_log_id),
                 server_waste_number = COALESCE(?3, server_waste_number),
                 conflict_reason = ?4, synced_at = ?5
             WHERE tenant_id = ?6 AND outbox_command_id = ?7",
            params![next_meta_state, srv_ref_id, srv_ref_num, err_msg, now, tenant_id, cmd_id],
        );

        if is_quarantined || is_flag {
            let db_ctx: Option<ReceiptMatchContext> = if !row_lookup.contains_key(cmd_id) {
                tx.query_row(
                    "SELECT branch_id, device_id, command_type, payload_json FROM local_sync_outbox WHERE command_id = ?1 LIMIT 1",
                    params![cmd_id],
                    |r| Ok(ReceiptMatchContext {
                        branch_id: r.get(0)?,
                        device_id: r.get(1)?,
                        command_type: r.get(2)?,
                        payload_json: r.get(3)?,
                    }),
                )
                .optional()
                .unwrap_or(None)
            } else {
                None
            };
            let ctx_ref = row_lookup.get(cmd_id).or(db_ctx.as_ref());
            let br_id = ctx_ref.map(|c| c.branch_id.as_str()).or(default_branch_id).unwrap_or("");
            let dev_id = ctx_ref.map(|c| c.device_id.as_str()).unwrap_or(default_device_id);
            let cmd_type = ctx_ref.map(|c| c.command_type.as_str()).unwrap_or("POS_RECORD_SALE");
            let entity_type = match cmd_type {
                "POS_RECORD_SALE" | "POS_RECORD_RETURN" => "POS_SALE",
                "INV_RECORD_ADJUSTMENT" | "INV_RECORD_MOVEMENT" => "INVENTORY_MOVEMENT",
                "INV_REQUEST_TRANSFER" | "INV_RECEIVE_TRANSFER" => "STOCK_TRANSFER",
                "INV_CREATE_WASTE_DRAFT" => "WASTE_DRAFT",
                "INV_SERIAL_OPERATION" => "SERIAL_OPERATION",
                _ => "SYNC_COMMAND",
            };
            let orig_payload = ctx_ref.map(|c| c.payload_json.as_str()).unwrap_or("{}");
            if !br_id.is_empty() {
                let conflict_id = json_str(rec, "conflictId")
                    .map(ToOwned::to_owned)
                    .unwrap_or_else(|| Uuid::new_v4().to_string());
                let details_str = rec
                    .get("serverDetails")
                    .and_then(|v| serde_json::to_string(v).ok())
                    .unwrap_or_else(|| json!({ "message": err_msg }).to_string());
                let _ = tx.execute(
                    "INSERT INTO local_sync_conflicts
                     (id, tenant_id, branch_id, device_id, command_id, command_type, entity_type, local_reference_id, local_reference_number, conflict_code, status, details_json, original_payload_json, resolution_action, resolution_notes, resolved_by_user_id, created_at, resolved_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, NULL, NULL, ?8, ?9, ?10, ?11, NULL, NULL, NULL, ?12, NULL)
                     ON CONFLICT(tenant_id, command_id) DO UPDATE SET
                       conflict_code = excluded.conflict_code,
                       status = excluded.status,
                       details_json = excluded.details_json",
                    params![
                        conflict_id,
                        tenant_id,
                        br_id,
                        dev_id,
                        cmd_id,
                        cmd_type,
                        entity_type,
                        conflict_code.unwrap_or("SYNC_CONFLICT"),
                        if is_quarantined { "QUARANTINED" } else { "OPEN" },
                        details_str,
                        orig_payload,
                        now
                    ],
                );
            }
        }
    }

    let remaining_pending: i64 = tx
        .query_row(
            "SELECT COUNT(*) FROM local_sync_outbox WHERE tenant_id = ?1 AND status IN ('PENDING', 'IN_FLIGHT')",
            params![tenant_id],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if remaining_pending == 0 {
        let _ = tx.execute(
            "UPDATE local_inventory_balances SET local_pending_qty_delta_micro = 0, updated_at = ?1 WHERE tenant_id = ?2",
            params![now, tenant_id],
        );
    }

    let _ = tx.execute(
        "INSERT INTO local_device_security_state
         (singleton_id, tenant_id, device_id, status, revoked_reason, last_verified_at, last_sync_attempt_at, last_sync_success_at, last_sync_error)
         VALUES (1, ?1, ?2, 'ACTIVE', NULL, ?3, ?3, ?3, NULL)
         ON CONFLICT(singleton_id) DO UPDATE SET
           status = CASE WHEN local_device_security_state.status = 'REVOKED' THEN 'REVOKED' ELSE 'ACTIVE' END,
           revoked_reason = CASE WHEN local_device_security_state.status = 'REVOKED' THEN local_device_security_state.revoked_reason ELSE NULL END,
           last_sync_attempt_at = excluded.last_sync_attempt_at,
           last_sync_success_at = excluded.last_sync_success_at,
           last_sync_error = NULL",
        params![tenant_id, default_device_id, now],
    );

    Ok((applied, duplicates, conflict_flagged, quarantined, err_msgs))
}

pub fn get_status_impl(db: &DesktopDbState) -> Result<DesktopRuntimeStatus, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;

    let schema_version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM nexstock_schema_migrations",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let pending_outbox_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM local_sync_outbox WHERE status IN ('PENDING', 'IN_FLIGHT')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let quarantined_outbox_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM local_sync_outbox WHERE status = 'QUARANTINED'",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let queued_print_jobs: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM local_batch_barcode_print_queue WHERE synced = 0",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    let cached_products_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM local_products", [], |r| r.get(0))
        .unwrap_or(0);
    let cached_batches_count: i64 = conn
        .query_row("SELECT COUNT(*) FROM local_batch_pricing_profiles", [], |r| {
            r.get(0)
        })
        .unwrap_or(0);
    let open_conflicts_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM local_sync_conflicts WHERE status IN ('OPEN', 'QUARANTINED')",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);

    let session_path = auth_session_path_for(&db.app_data_dir);
    let store = default_secret_store();
    let has_protected_refresh_session = load_refresh_session(&session_path, &store)
        .ok()
        .flatten()
        .is_some();

    Ok(DesktopRuntimeStatus {
        schema_version,
        db_path: db.db_path.to_string_lossy().to_string(),
        pending_outbox_count,
        quarantined_outbox_count,
        queued_print_jobs,
        cached_products_count,
        cached_batches_count,
        open_conflicts_count,
        sqlcipher_active: db.encryption_status.sqlcipher_active,
        cipher_version: db.encryption_status.cipher_version.clone(),
        cipher_spec: db.encryption_status.cipher_spec.clone(),
        key_protection: db.encryption_status.key_protection.clone(),
        migrated_from_plaintext: db.encryption_status.migrated_from_plaintext,
        has_protected_refresh_session,
        encryption: db.encryption_status.clone(),
    })
}

#[tauri::command]
pub fn desktop_get_status(db: State<'_, DesktopDbState>) -> Result<DesktopRuntimeStatus, String> {
    get_status_impl(&db)
}

pub fn save_sync_snapshot_impl(
    db: &DesktopDbState,
    req: SaveSyncSnapshotRequest,
) -> Result<Value, String> {
    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting snapshot tx: {e}"))?;
    let now = req.synced_at.clone().unwrap_or_else(|| Utc::now().to_rfc3339());
    let currency_code = req
        .currency_code
        .as_deref()
        .unwrap_or("LKR")
        .trim()
        .to_uppercase();

    // 1. Tenant branding & batch policies
    if req.branding.is_some() || req.policies.is_some() {
        let branding = req.branding.as_ref();
        let policies = req.policies.as_ref();
        let shop_display_name = branding.and_then(|b| json_str(b, "shopDisplayName"));
        let logo_url = branding.and_then(|b| json_str(b, "logoUrl"));
        let fallback_policy = policies
            .and_then(|p| json_str(p, "batchPricingFallbackPolicy"))
            .unwrap_or("ALLOW_PRODUCT_FALLBACK");
        let alloc_policy = policies
            .and_then(|p| json_str(p, "defaultBatchAllocationPolicy"))
            .unwrap_or("FEFO");

        tx.execute(
            "INSERT INTO local_tenant_branding
             (tenant_id, shop_display_name, logo_url, batch_pricing_fallback_policy, default_batch_allocation_policy, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6)
             ON CONFLICT(tenant_id) DO UPDATE SET
               shop_display_name = excluded.shop_display_name,
               logo_url = excluded.logo_url,
               batch_pricing_fallback_policy = excluded.batch_pricing_fallback_policy,
               default_batch_allocation_policy = excluded.default_batch_allocation_policy,
               updated_at = excluded.updated_at",
            params![
                req.tenant_id,
                shop_display_name,
                logo_url,
                fallback_policy,
                alloc_policy,
                now
            ],
        )
        .map_err(|e| format!("Failed saving local_tenant_branding: {e}"))?;
    }

    // 2. Categories
    if let Some(cats) = &req.categories {
        for c in cats {
            let Some(id) = json_str(c, "id") else { continue };
            let Some(name) = json_str(c, "name") else { continue };
            let parent_id = json_str(c, "parentId");
            let status = match json_str(c, "status").unwrap_or("ACTIVE") {
                "ARCHIVED" => "ARCHIVED",
                _ => "ACTIVE",
            };
            let sync_version = c.get("syncVersion").and_then(|v| v.as_i64()).unwrap_or(1);
            tx.execute(
                "INSERT INTO local_categories (id, tenant_id, parent_id, name, description, status, sync_version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, NULL, ?5, ?6, ?7)
                 ON CONFLICT(id) DO UPDATE SET
                   parent_id = excluded.parent_id,
                   name = excluded.name,
                   status = excluded.status,
                   sync_version = excluded.sync_version,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, parent_id, name, status, sync_version, now],
            )
            .map_err(|e| format!("Failed saving local_categories: {e}"))?;
        }
    }

    // 3. Products, UoM configs, and per-product batch policies
    let mut product_count = 0usize;
    let catalog_items = req
        .global_prices
        .as_deref()
        .or(req.products.as_deref())
        .unwrap_or(&[]);
    for p in catalog_items {
        let Some(prod_id) = json_str(p, "productId").or_else(|| json_str(p, "id")) else {
            continue;
        };
        let Some(sku) = json_str(p, "sku") else { continue };
        let Some(name) = json_str(p, "name") else { continue };
        let category_id = json_str(p, "categoryId");
        let base_uom = json_str(p, "baseUom").unwrap_or("PCS");
        let price_uom = json_str(p, "priceUom").unwrap_or(base_uom);
        let purchase_cost_scaled = parse_decimal_to_scaled_i64(
            json_str(p, "purchaseCost").unwrap_or("0.0000"),
            4,
        );
        let selling_price_scaled = parse_decimal_to_scaled_i64(
            json_str(p, "sellingPrice").unwrap_or("0.0000"),
            4,
        );
        let tax_group_id = json_str(p, "taxGroupId");
        let track_inventory = if json_bool(p, "trackInventory", true) { 1i64 } else { 0i64 };
        let primary_barcode = json_str(p, "primaryBarcode");
        let sync_version = p.get("syncVersion").and_then(|v| v.as_i64()).unwrap_or(1);

        tx.execute(
            "INSERT INTO local_products
             (id, tenant_id, sku, name, description, product_type, status, category_id, base_uom, purchase_cost_scaled, selling_price_scaled, tax_group_id, track_inventory, reorder_point_micro, reorder_qty_micro, primary_barcode, sync_version, updated_at)
             VALUES (?1, ?2, ?3, ?4, NULL, 'STANDARD', 'ACTIVE', ?5, ?6, ?7, ?8, ?9, ?10, 0, 0, ?11, ?12, ?13)
             ON CONFLICT(id) DO UPDATE SET
               sku = excluded.sku,
               name = excluded.name,
               category_id = excluded.category_id,
               base_uom = excluded.base_uom,
               purchase_cost_scaled = excluded.purchase_cost_scaled,
               selling_price_scaled = excluded.selling_price_scaled,
               tax_group_id = excluded.tax_group_id,
               track_inventory = excluded.track_inventory,
               primary_barcode = excluded.primary_barcode,
               sync_version = excluded.sync_version,
               updated_at = excluded.updated_at",
            params![
                prod_id,
                req.tenant_id,
                sku,
                name,
                category_id,
                base_uom,
                purchase_cost_scaled,
                selling_price_scaled,
                tax_group_id,
                track_inventory,
                primary_barcode,
                sync_version,
                now
            ],
        )
        .map_err(|e| format!("Failed saving local_products: {e}"))?;

        let qty_mode = match json_str(p, "productQtyMode").unwrap_or("STANDARD") {
            "VARIABLE" => "VARIABLE",
            _ => "STANDARD",
        };
        let meas_cat = json_str(p, "measurementCategory").filter(|m| {
            matches!(*m, "WEIGHT" | "VOLUME" | "COUNT" | "LENGTH")
        });
        let allowed_uoms_json = p
            .get("allowedSellingUoms")
            .and_then(|v| serde_json::to_string(v).ok())
            .unwrap_or_else(|| json!([base_uom]).to_string());
        let qty_precision = p
            .get("qtyDecimalPrecision")
            .and_then(|v| v.as_i64())
            .unwrap_or(if qty_mode == "VARIABLE" { 3 } else { 0 })
            .clamp(0, 6);

        tx.execute(
            "INSERT INTO local_product_uom_configs
             (product_id, tenant_id, product_qty_mode, measurement_category, purchase_uom, price_uom, allowed_selling_uoms_json, qty_decimal_precision, featured_pos, density_g_per_ml_micro, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 0, NULL, ?9)
             ON CONFLICT(product_id) DO UPDATE SET
               product_qty_mode = excluded.product_qty_mode,
               measurement_category = excluded.measurement_category,
               price_uom = excluded.price_uom,
               allowed_selling_uoms_json = excluded.allowed_selling_uoms_json,
               qty_decimal_precision = excluded.qty_decimal_precision,
               updated_at = excluded.updated_at",
            params![
                prod_id,
                req.tenant_id,
                qty_mode,
                meas_cat,
                base_uom,
                price_uom,
                allowed_uoms_json,
                qty_precision,
                now
            ],
        )
        .map_err(|e| format!("Failed saving local_product_uom_configs: {e}"))?;

        let alloc_policy = match json_str(p, "allocationPolicy").unwrap_or("FEFO") {
            "FIFO" => "FIFO",
            "MANUAL" => "MANUAL",
            _ => "FEFO",
        };
        let req_batch_price = if json_bool(p, "requireBatchSellingPrice", false) {
            1i64
        } else {
            0i64
        };
        tx.execute(
            "INSERT INTO local_product_batch_policies
             (product_id, tenant_id, allocation_policy, require_batch_selling_price, updated_at)
             VALUES (?1, ?2, ?3, ?4, ?5)
             ON CONFLICT(product_id) DO UPDATE SET
               allocation_policy = excluded.allocation_policy,
               require_batch_selling_price = excluded.require_batch_selling_price,
               updated_at = excluded.updated_at",
            params![prod_id, req.tenant_id, alloc_policy, req_batch_price, now],
        )
        .map_err(|e| format!("Failed saving local_product_batch_policies: {e}"))?;

        product_count += 1;
    }

    // 4. Branch Price Overrides
    if let Some(overrides) = &req.branch_overrides {
        for ov in overrides {
            let Some(ov_id) = json_str(ov, "id") else { continue };
            let Some(prod_id) = json_str(ov, "productId") else { continue };
            let Some(br_id) = json_str(ov, "branchId") else { continue };
            let selling_scaled = parse_decimal_to_scaled_i64(
                json_str(ov, "sellingPrice").unwrap_or("0.0000"),
                4,
            );
            let min_scaled = json_str(ov, "minSellingPrice").map(|s| parse_decimal_to_scaled_i64(s, 4));
            let max_disc_x100 = json_str(ov, "maxDiscountPct").map(|s| parse_decimal_to_scaled_i64(s, 2));
            let effective_date = json_str(ov, "effectiveDate").unwrap_or("1970-01-01");
            let is_active = if json_bool(ov, "isActive", true) { 1i64 } else { 0i64 };
            let sync_version = ov.get("syncVersion").and_then(|v| v.as_i64()).unwrap_or(1);

            tx.execute(
                "INSERT INTO local_product_branch_prices
                 (id, tenant_id, product_id, branch_id, selling_price_scaled, min_selling_price_scaled, max_discount_pct_x100, effective_date, is_active, sync_version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11)
                 ON CONFLICT(tenant_id, product_id, branch_id) DO UPDATE SET
                   selling_price_scaled = excluded.selling_price_scaled,
                   min_selling_price_scaled = excluded.min_selling_price_scaled,
                   max_discount_pct_x100 = excluded.max_discount_pct_x100,
                   effective_date = excluded.effective_date,
                   is_active = excluded.is_active,
                   sync_version = excluded.sync_version,
                   updated_at = excluded.updated_at",
                params![
                    ov_id,
                    req.tenant_id,
                    prod_id,
                    br_id,
                    selling_scaled,
                    min_scaled,
                    max_disc_x100,
                    effective_date,
                    is_active,
                    sync_version,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_product_branch_prices: {e}"))?;
        }
    }

    // 5. Unit Conversions & Package Pricing
    if let Some(convs) = &req.unit_conversions {
        for uc in convs {
            let Some(uc_id) = json_str(uc, "id") else { continue };
            let Some(prod_id) = json_str(uc, "productId") else { continue };
            let Some(uom_code) = json_str(uc, "uomCode") else { continue };
            let uom_name = json_str(uc, "uomName").unwrap_or(uom_code);
            let factor_micro = parse_decimal_to_scaled_i64(
                json_str(uc, "conversionFactorToBase").unwrap_or("1.000000"),
                6,
            )
            .max(1);
            let is_active = if json_bool(uc, "isActive", true) { 1i64 } else { 0i64 };

            tx.execute(
                "INSERT INTO local_product_unit_conversions
                 (id, tenant_id, product_id, uom_code, uom_name, conversion_factor_micro, is_active)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(tenant_id, product_id, uom_code) DO UPDATE SET
                   uom_name = excluded.uom_name,
                   conversion_factor_micro = excluded.conversion_factor_micro,
                   is_active = excluded.is_active",
                params![uc_id, req.tenant_id, prod_id, uom_code, uom_name, factor_micro, is_active],
            )
            .map_err(|e| format!("Failed saving local_product_unit_conversions: {e}"))?;

            let selling_price = json_str(uc, "sellingPrice");
            let is_def_purch = if json_bool(uc, "isDefaultPurchasing", false) { 1i64 } else { 0i64 };
            let is_def_sell = if json_bool(uc, "isDefaultSelling", false) { 1i64 } else { 0i64 };
            tx.execute(
                "INSERT INTO local_uom_package_pricing
                 (conversion_id, tenant_id, product_id, uom_code, selling_price, is_default_purchasing, is_default_selling, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(conversion_id) DO UPDATE SET
                   selling_price = excluded.selling_price,
                   is_default_purchasing = excluded.is_default_purchasing,
                   is_default_selling = excluded.is_default_selling,
                   updated_at = excluded.updated_at",
                params![
                    uc_id,
                    req.tenant_id,
                    prod_id,
                    uom_code,
                    selling_price,
                    is_def_purch,
                    is_def_sell,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_uom_package_pricing: {e}"))?;
        }
    }

    // 6. Product Barcodes & Barcode Intake Mappings
    if let Some(barcodes) = &req.barcodes {
        for bc in barcodes {
            let Some(bc_id) = json_str(bc, "id") else { continue };
            let Some(prod_id) = json_str(bc, "productId") else { continue };
            let Some(barcode) = json_str(bc, "barcode") else { continue };
            let bc_type = match json_str(bc, "barcodeType").unwrap_or("CUSTOM") {
                "EAN13" => "EAN13",
                "UPCA" => "UPCA",
                "CODE128" => "CODE128",
                "QR" => "QR",
                _ => "CUSTOM",
            };
            let uom_code = json_str(bc, "uomCode").unwrap_or("PCS");
            let is_primary = if json_bool(bc, "isPrimary", false) { 1i64 } else { 0i64 };

            tx.execute(
                "INSERT INTO local_product_barcodes
                 (id, tenant_id, product_id, barcode, barcode_type, uom_code, is_primary)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                 ON CONFLICT(tenant_id, barcode) DO UPDATE SET
                   product_id = excluded.product_id,
                   barcode_type = excluded.barcode_type,
                   uom_code = excluded.uom_code,
                   is_primary = excluded.is_primary",
                params![bc_id, req.tenant_id, prod_id, barcode, bc_type, uom_code, is_primary],
            )
            .map_err(|e| format!("Failed saving local_product_barcodes: {e}"))?;

            let price_mode = match json_str(bc, "priceSourceMode").unwrap_or("INHERIT") {
                "INTAKE_SPECIFIC" => "INTAKE_SPECIFIC",
                "BATCH_SPECIFIC" => "BATCH_SPECIFIC",
                "PACKAGE_EXPLICIT" => "PACKAGE_EXPLICIT",
                _ => "INHERIT",
            };
            let intake_lot_id = json_str(bc, "stockIntakeLotId");
            let batch_id = json_str(bc, "batchId");
            let conv_factor = json_str(bc, "conversionFactorToBase");
            let price_override = json_str(bc, "sellingPriceOverride");
            let is_active = if json_bool(bc, "isActive", true) { 1i64 } else { 0i64 };

            tx.execute(
                "INSERT INTO local_barcode_intake_mappings
                 (barcode_id, tenant_id, product_id, barcode, uom_code, stock_intake_lot_id, batch_id, conversion_factor_to_base, price_source_mode, selling_price_override, is_active, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
                 ON CONFLICT(barcode_id) DO UPDATE SET
                   stock_intake_lot_id = excluded.stock_intake_lot_id,
                   batch_id = excluded.batch_id,
                   conversion_factor_to_base = excluded.conversion_factor_to_base,
                   price_source_mode = excluded.price_source_mode,
                   selling_price_override = excluded.selling_price_override,
                   is_active = excluded.is_active,
                   updated_at = excluded.updated_at",
                params![
                    bc_id,
                    req.tenant_id,
                    prod_id,
                    barcode,
                    uom_code,
                    intake_lot_id,
                    batch_id,
                    conv_factor,
                    price_mode,
                    price_override,
                    is_active,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_barcode_intake_mappings: {e}"))?;
        }
    }

    // 7. Tax Groups & Tax Rates
    if let Some(groups) = &req.tax_groups {
        for g in groups {
            let Some(id) = json_str(g, "id") else { continue };
            let Some(code) = json_str(g, "code") else { continue };
            let Some(name) = json_str(g, "name") else { continue };
            let is_active = if json_bool(g, "isActive", true) { 1i64 } else { 0i64 };
            tx.execute(
                "INSERT INTO local_tax_groups (id, tenant_id, code, name, is_active, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   code = excluded.code,
                   name = excluded.name,
                   is_active = excluded.is_active,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, code, name, is_active, now],
            )
            .map_err(|e| format!("Failed saving local_tax_groups: {e}"))?;
        }
    }
    if let Some(rates) = &req.tax_rates {
        for r in rates {
            let Some(id) = json_str(r, "id") else { continue };
            let Some(tg_id) = json_str(r, "taxGroupId") else { continue };
            let Some(code) = json_str(r, "code") else { continue };
            let Some(name) = json_str(r, "name") else { continue };
            let rate_pct = json_str(r, "ratePercentage").unwrap_or("0");
            let is_compound = if json_bool(r, "isCompound", false) { 1i64 } else { 0i64 };
            let priority = r.get("priority").and_then(|v| v.as_i64()).unwrap_or(1);
            let is_active = if json_bool(r, "isActive", true) { 1i64 } else { 0i64 };
            tx.execute(
                "INSERT INTO local_tax_rates (id, tenant_id, tax_group_id, code, name, rate_percentage, is_compound, priority, is_active, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   tax_group_id = excluded.tax_group_id,
                   rate_percentage = excluded.rate_percentage,
                   is_compound = excluded.is_compound,
                   priority = excluded.priority,
                   is_active = excluded.is_active,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, tg_id, code, name, rate_pct, is_compound, priority, is_active, now],
            )
            .map_err(|e| format!("Failed saving local_tax_rates: {e}"))?;
        }
    }

    // 8. Customers, Branches (+ Contacts), Warehouses, Registers
    let mut customer_count = 0usize;
    if let Some(customers) = &req.customers {
        for c in customers {
            let Some(id) = json_str(c, "id") else { continue };
            let Some(name) = json_str(c, "name") else { continue };
            let num = json_str(c, "customerNumber").unwrap_or("");
            let phone = json_str(c, "phone");
            let email = json_str(c, "email");
            let status = match json_str(c, "status").unwrap_or("ACTIVE") {
                "INACTIVE" => "INACTIVE",
                "ARCHIVED" => "ARCHIVED",
                _ => "ACTIVE",
            };
            tx.execute(
                "INSERT INTO local_customers (id, tenant_id, customer_number, name, phone, email, status, sync_version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, 1, ?8)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   customer_number = excluded.customer_number,
                   name = excluded.name,
                   phone = excluded.phone,
                   email = excluded.email,
                   status = excluded.status,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, num, name, phone, email, status, now],
            )
            .map_err(|e| format!("Failed saving local_customers: {e}"))?;
            customer_count += 1;
        }
    }

    if let Some(branches) = &req.branches {
        for b in branches {
            let Some(id) = json_str(b, "id") else { continue };
            let Some(code) = json_str(b, "code") else { continue };
            let Some(name) = json_str(b, "name") else { continue };
            let is_main = if json_bool(b, "isMainBranch", false) { 1i64 } else { 0i64 };
            let is_active = if json_bool(b, "isActive", true) { 1i64 } else { 0i64 };
            let def_wh = json_str(b, "defaultWarehouseId");
            tx.execute(
                "INSERT INTO local_branches (id, tenant_id, code, name, is_main_branch, is_active, default_warehouse_id, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   code = excluded.code,
                   name = excluded.name,
                   is_main_branch = excluded.is_main_branch,
                   is_active = excluded.is_active,
                   default_warehouse_id = excluded.default_warehouse_id,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, code, name, is_main, is_active, def_wh, now],
            )
            .map_err(|e| format!("Failed saving local_branches: {e}"))?;

            let addr = json_str(b, "address");
            let phone = json_str(b, "phone");
            let city = json_str(b, "city");
            let email = json_str(b, "email");
            if addr.is_some() || phone.is_some() || city.is_some() || email.is_some() {
                tx.execute(
                    "INSERT INTO local_branch_contacts (tenant_id, branch_id, address, phone, city, email, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
                     ON CONFLICT(tenant_id, branch_id) DO UPDATE SET
                       address = excluded.address,
                       phone = excluded.phone,
                       city = excluded.city,
                       email = excluded.email,
                       updated_at = excluded.updated_at",
                    params![req.tenant_id, id, addr, phone, city, email, now],
                )
                .map_err(|e| format!("Failed saving local_branch_contacts: {e}"))?;
            }
        }
    }

    if let Some(warehouses) = &req.warehouses {
        for w in warehouses {
            let Some(id) = json_str(w, "id") else { continue };
            let Some(code) = json_str(w, "code") else { continue };
            let Some(name) = json_str(w, "name") else { continue };
            let br_id = json_str(w, "branchId");
            let allow_neg = if json_bool(w, "allowNegativeStock", false) { 1i64 } else { 0i64 };
            let is_active = if json_bool(w, "isActive", true) { 1i64 } else { 0i64 };
            tx.execute(
                "INSERT INTO local_warehouses (id, tenant_id, branch_id, code, name, allow_negative_stock, is_active, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   branch_id = excluded.branch_id,
                   code = excluded.code,
                   name = excluded.name,
                   allow_negative_stock = excluded.allow_negative_stock,
                   is_active = excluded.is_active,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, br_id, code, name, allow_neg, is_active, now],
            )
            .map_err(|e| format!("Failed saving local_warehouses: {e}"))?;
        }
    }

    if let Some(registers) = &req.registers {
        for r in registers {
            let Some(id) = json_str(r, "id") else { continue };
            let Some(br_id) = json_str(r, "branchId") else { continue };
            let Some(wh_id) = json_str(r, "warehouseId") else { continue };
            let Some(code) = json_str(r, "code") else { continue };
            let Some(name) = json_str(r, "name") else { continue };
            let is_active = if json_bool(r, "isActive", true) { 1i64 } else { 0i64 };
            tx.execute(
                "INSERT INTO local_pos_registers (id, tenant_id, branch_id, warehouse_id, code, name, is_active, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   branch_id = excluded.branch_id,
                   warehouse_id = excluded.warehouse_id,
                   code = excluded.code,
                   name = excluded.name,
                   is_active = excluded.is_active,
                   updated_at = excluded.updated_at",
                params![id, req.tenant_id, br_id, wh_id, code, name, is_active, now],
            )
            .map_err(|e| format!("Failed saving local_pos_registers: {e}"))?;
        }
    }

    // 9. Inventory Balances (MUST preserve local_pending_qty_delta_micro unless explicitly cleared)
    let mut balance_count = 0usize;
    let clear_deltas = req.clear_pending_deltas.unwrap_or(false);
    if let Some(balances) = &req.balances {
        for b in balances {
            let Some(wh_id) = json_str(b, "warehouseId") else { continue };
            let Some(prod_id) = json_str(b, "productId") else { continue };
            let on_hand_micro = parse_decimal_to_scaled_i64(
                json_str(b, "qtyOnHand").unwrap_or("0"),
                6,
            );
            let reserved_micro = parse_decimal_to_scaled_i64(
                json_str(b, "qtyReserved").unwrap_or("0"),
                6,
            );

            if clear_deltas {
                tx.execute(
                    "INSERT INTO local_inventory_balances
                     (tenant_id, warehouse_id, variant_id, server_qty_on_hand_micro, server_qty_reserved_micro, local_pending_qty_delta_micro, server_sync_version, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, 0, 1, ?6)
                     ON CONFLICT(tenant_id, warehouse_id, variant_id) DO UPDATE SET
                       server_qty_on_hand_micro = excluded.server_qty_on_hand_micro,
                       server_qty_reserved_micro = excluded.server_qty_reserved_micro,
                       local_pending_qty_delta_micro = 0,
                       updated_at = excluded.updated_at",
                    params![req.tenant_id, wh_id, prod_id, on_hand_micro, reserved_micro, now],
                )
                .map_err(|e| format!("Failed saving local_inventory_balances: {e}"))?;
            } else {
                tx.execute(
                    "INSERT INTO local_inventory_balances
                     (tenant_id, warehouse_id, variant_id, server_qty_on_hand_micro, server_qty_reserved_micro, local_pending_qty_delta_micro, server_sync_version, updated_at)
                     VALUES (?1, ?2, ?3, ?4, ?5, 0, 1, ?6)
                     ON CONFLICT(tenant_id, warehouse_id, variant_id) DO UPDATE SET
                       server_qty_on_hand_micro = excluded.server_qty_on_hand_micro,
                       server_qty_reserved_micro = excluded.server_qty_reserved_micro,
                       updated_at = excluded.updated_at",
                    params![req.tenant_id, wh_id, prod_id, on_hand_micro, reserved_micro, now],
                )
                .map_err(|e| format!("Failed saving local_inventory_balances: {e}"))?;
            }
            balance_count += 1;
        }
    }

    // Collect pending un-synced batch & intake lot deductions so incremental refresh never wipes local pending qty
    let mut pending_intake_deductions_micro: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    let mut pending_batch_deductions_micro: std::collections::HashMap<String, i64> = std::collections::HashMap::new();
    if !clear_deltas {
        if let Ok(mut stmt) = tx.prepare(
            "SELECT il.stock_intake_lot_id, il.normalized_base_qty
             FROM local_sales_line_intake_links il
             INNER JOIN local_sales_invoice_sync_meta sm
               ON sm.tenant_id = il.tenant_id AND sm.invoice_id = il.invoice_id
             WHERE il.tenant_id = ?1
               AND sm.sync_state IN ('PENDING_SYNC', 'SYNC_IN_FLIGHT')",
        ) {
            if let Ok(rows) = stmt.query_map(params![req.tenant_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                for row in rows.flatten() {
                    let qty_micro = parse_decimal_to_scaled_i64(&row.1, 6).max(0);
                    *pending_intake_deductions_micro.entry(row.0).or_insert(0) += qty_micro;
                }
            }
        }
        if let Ok(mut stmt) = tx.prepare(
            "SELECT bl.batch_id, COALESCE(uom.normalized_base_qty, l.quantity, '0')
             FROM local_sales_line_batch_links bl
             INNER JOIN local_sales_invoice_lines l
               ON l.id = bl.line_id AND l.tenant_id = bl.tenant_id
             LEFT JOIN local_sales_line_uom_snapshots uom
               ON uom.line_id = bl.line_id AND uom.tenant_id = bl.tenant_id
             INNER JOIN local_sales_invoice_sync_meta sm
               ON sm.tenant_id = bl.tenant_id AND sm.invoice_id = bl.invoice_id
             WHERE bl.tenant_id = ?1
               AND sm.sync_state IN ('PENDING_SYNC', 'SYNC_IN_FLIGHT')",
        ) {
            if let Ok(rows) = stmt.query_map(params![req.tenant_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, String>(1)?))) {
                for row in rows.flatten() {
                    let qty_micro = parse_decimal_to_scaled_i64(&row.1, 6).max(0);
                    *pending_batch_deductions_micro.entry(row.0).or_insert(0) += qty_micro;
                }
            }
        }
        if let Ok(mut stmt) = tx.prepare(
            "SELECT batch_id, qty_delta_micro
             FROM local_inventory_movements_queue
             WHERE tenant_id = ?1
               AND sync_state IN ('PENDING_SYNC', 'SYNC_IN_FLIGHT')
               AND batch_id IS NOT NULL",
        ) {
            if let Ok(rows) = stmt.query_map(params![req.tenant_id], |r| Ok((r.get::<_, String>(0)?, r.get::<_, i64>(1)?))) {
                for row in rows.flatten() {
                    *pending_batch_deductions_micro.entry(row.0).or_insert(0) -= row.1;
                }
            }
        }
    }

    // 10. Stock Intake Lots
    if let Some(lots) = &req.intake_lots {
        for lot in lots {
            let Some(id) = json_str(lot, "id") else { continue };
            let Some(br_id) = json_str(lot, "branchId") else { continue };
            let Some(wh_id) = json_str(lot, "warehouseId") else { continue };
            let Some(prod_id) = json_str(lot, "productId") else { continue };
            let Some(code) = json_str(lot, "intakeCode") else { continue };
            let batch_id = json_str(lot, "batchId");
            let source_method = json_str(lot, "sourceMethod").unwrap_or("MANUAL");
            let received_uom = json_str(lot, "receivedUom").unwrap_or("PCS");
            let received_qty = json_str(lot, "receivedQty").unwrap_or("0.000000");
            let conv_factor = json_str(lot, "conversionFactorToBase").unwrap_or("1.000000");
            let base_rec = json_str(lot, "baseQtyReceived").unwrap_or("0.000000");
            let raw_base_rem = json_str(lot, "baseQtyRemaining").unwrap_or("0.000000");
            let base_rem = if let Some(&pending_micro) = pending_intake_deductions_micro.get(id) {
                let server_micro = parse_decimal_to_scaled_i64(raw_base_rem, 6);
                format_scaled_i64(server_micro.saturating_sub(pending_micro).max(0), 6)
            } else {
                raw_base_rem.to_string()
            };
            let cost_base = json_str(lot, "purchaseCostPerBaseUom").unwrap_or("0.0000");
            let pricing_mode = match json_str(lot, "pricingMode").unwrap_or("INHERIT_PRODUCT") {
                "INHERIT_BRANCH" => "INHERIT_BRANCH",
                "INTAKE_SPECIFIC" => "INTAKE_SPECIFIC",
                _ => "INHERIT_PRODUCT",
            };
            let selling_uom = json_str(lot, "sellingUom").unwrap_or("PCS");
            let selling_price = json_str(lot, "sellingPrice");
            let is_legacy = if json_bool(lot, "isLegacyAggregate", false) { 1i64 } else { 0i64 };
            let status = match json_str(lot, "status").unwrap_or("ACTIVE") {
                "DEPLETED" => "DEPLETED",
                "INACTIVE" => "INACTIVE",
                "REVERSED" => "REVERSED",
                _ => "ACTIVE",
            };
            let received_at = json_str(lot, "receivedAt").unwrap_or(&now);

            tx.execute(
                "INSERT INTO local_stock_intake_lots
                 (id, tenant_id, branch_id, warehouse_id, product_id, batch_id, intake_code, source_method, received_uom, received_qty, conversion_factor_to_base, base_qty_received, base_qty_remaining, purchase_cost_per_base_uom, pricing_mode, selling_uom, selling_price, is_legacy_aggregate, status, received_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20, ?21)
                 ON CONFLICT(tenant_id, intake_code) DO UPDATE SET
                   base_qty_remaining = excluded.base_qty_remaining,
                   pricing_mode = excluded.pricing_mode,
                   selling_uom = excluded.selling_uom,
                   selling_price = excluded.selling_price,
                   status = excluded.status,
                   updated_at = excluded.updated_at",
                params![
                    id,
                    req.tenant_id,
                    br_id,
                    wh_id,
                    prod_id,
                    batch_id,
                    code,
                    source_method,
                    received_uom,
                    received_qty,
                    conv_factor,
                    base_rec,
                    base_rem,
                    cost_base,
                    pricing_mode,
                    selling_uom,
                    selling_price,
                    is_legacy,
                    status,
                    received_at,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_stock_intake_lots: {e}"))?;
        }
    }

    // 11. Inventory Batches & Batch Pricing Profiles (handles both `batchId` and `id`)
    let mut batch_count = 0usize;
    if let Some(batches) = &req.batches {
        for b in batches {
            let batch_id = json_str(b, "batchId")
                .or_else(|| json_str(b, "id"))
                .unwrap_or_default();
            let prod_id = json_str(b, "productId").unwrap_or_default();
            let wh_id = json_str(b, "warehouseId").unwrap_or_default();
            let batch_number = json_str(b, "batchNumber").unwrap_or_default();
            if batch_id.is_empty() || prod_id.is_empty() || wh_id.is_empty() {
                continue;
            }
            let status = match json_str(b, "status").unwrap_or("ACTIVE") {
                "QUARANTINED" => "QUARANTINED",
                "EXPIRED" => "EXPIRED",
                "INACTIVE" => "INACTIVE",
                "DAMAGED" => "DAMAGED",
                "DEPLETED" => "DEPLETED",
                _ => "ACTIVE",
            };
            let raw_avail_qty = json_str(b, "availableQuantity").unwrap_or("0.000000");
            let avail_qty = if let Some(&pending_micro) = pending_batch_deductions_micro.get(batch_id) {
                let server_micro = parse_decimal_to_scaled_i64(raw_avail_qty, 6);
                format_scaled_i64(server_micro.saturating_sub(pending_micro).max(0), 6)
            } else {
                raw_avail_qty.to_string()
            };
            let current_qty_raw = json_str(b, "currentQuantity").unwrap_or(raw_avail_qty);
            let current_qty = if let Some(&pending_micro) = pending_batch_deductions_micro.get(batch_id) {
                let server_micro = parse_decimal_to_scaled_i64(current_qty_raw, 6);
                format_scaled_i64(server_micro.saturating_sub(pending_micro).max(0), 6)
            } else {
                current_qty_raw.to_string()
            };
            let reserved_qty = json_str(b, "reservedQuantity").unwrap_or("0.000000");
            let selling_price = json_str(b, "sellingPrice");
            let min_price = json_str(b, "minSellingPrice");
            let max_disc = json_str(b, "maxDiscountPct");
            let pricing_mode = match json_str(b, "batchPricingMode").unwrap_or(if selling_price.is_some() {
                "EXPLICIT"
            } else {
                "INHERIT_PRODUCT"
            }) {
                "EXPLICIT" => "EXPLICIT",
                _ => "INHERIT_PRODUCT",
            };
            let internal_barcode = json_str(b, "internalBarcode");
            let expiry_date = json_str(b, "expiryDate");
            let branch_id = json_str(b, "branchId");
            let unit_cost = json_str(b, "unitCost").unwrap_or("0.0000");
            let received_date = json_str(b, "receivedDate").unwrap_or(&now);

            let base_status = match status {
                "QUARANTINED" => "QUARANTINED",
                "DEPLETED" => "DEPLETED",
                _ => "ACTIVE",
            };

            tx.execute(
                "INSERT INTO local_inventory_batches
                 (id, tenant_id, product_id, warehouse_id, batch_number, supplier_id, status, received_date, manufacturing_date, expiry_date, initial_quantity, current_quantity, unit_cost, currency_code, quarantine_reason, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, NULL, ?6, ?7, NULL, ?8, ?9, ?9, ?10, ?11, NULL, ?12, ?12)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   status = excluded.status,
                   expiry_date = excluded.expiry_date,
                   current_quantity = excluded.current_quantity,
                   unit_cost = excluded.unit_cost,
                   currency_code = excluded.currency_code,
                   updated_at = excluded.updated_at",
                params![
                    batch_id,
                    req.tenant_id,
                    prod_id,
                    wh_id,
                    batch_number,
                    base_status,
                    received_date,
                    expiry_date,
                    current_qty,
                    unit_cost,
                    currency_code,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_inventory_batches: {e}"))?;

            tx.execute(
                "INSERT INTO local_batch_pricing_profiles
                 (tenant_id, batch_id, product_id, warehouse_id, branch_id, batch_number, status, reserved_quantity, available_quantity, selling_price, min_selling_price, max_discount_pct, batch_pricing_mode, internal_barcode, internal_barcode_type, sync_version, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, 'CODE128', 1, ?15)
                 ON CONFLICT(tenant_id, batch_id) DO UPDATE SET
                   status = excluded.status,
                   reserved_quantity = excluded.reserved_quantity,
                   available_quantity = excluded.available_quantity,
                   selling_price = excluded.selling_price,
                   min_selling_price = excluded.min_selling_price,
                   max_discount_pct = excluded.max_discount_pct,
                   batch_pricing_mode = excluded.batch_pricing_mode,
                   internal_barcode = excluded.internal_barcode,
                   updated_at = excluded.updated_at",
                params![
                    req.tenant_id,
                    batch_id,
                    prod_id,
                    wh_id,
                    branch_id,
                    batch_number,
                    status,
                    reserved_qty,
                    avail_qty,
                    selling_price,
                    min_price,
                    max_disc,
                    pricing_mode,
                    internal_barcode,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_batch_pricing_profiles: {e}"))?;
            batch_count += 1;
        }
    }

    // 12. Inventory Serials
    if let Some(serials) = &req.serials {
        for s in serials {
            let Some(id) = json_str(s, "id") else { continue };
            let Some(prod_id) = json_str(s, "productId") else { continue };
            let Some(wh_id) = json_str(s, "warehouseId") else { continue };
            let Some(br_id) = json_str(s, "branchId") else { continue };
            let Some(serial_number) = json_str(s, "serialNumber") else { continue };
            let batch_id = json_str(s, "batchId");
            let unit_cost = json_str(s, "unitCost").unwrap_or("0.0000");
            let status = match json_str(s, "status").unwrap_or("IN_STOCK") {
                "RESERVED" => "RESERVED",
                "SOLD" => "SOLD",
                "RETURNED" => "RETURNED",
                "QUARANTINED" => "QUARANTINED",
                "DAMAGED" => "DAMAGED",
                "WRITTEN_OFF" => "WRITTEN_OFF",
                _ => "IN_STOCK",
            };
            tx.execute(
                "INSERT INTO local_inventory_serials
                 (id, tenant_id, product_id, batch_id, warehouse_id, branch_id, serial_number, status, unit_cost, currency_code, received_at, sold_at, last_movement_id, last_sale_invoice_id, notes, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, NULL, NULL, NULL, NULL, ?11, ?11)
                 ON CONFLICT(tenant_id, id) DO UPDATE SET
                   batch_id = excluded.batch_id,
                   warehouse_id = excluded.warehouse_id,
                   branch_id = excluded.branch_id,
                   status = excluded.status,
                   unit_cost = excluded.unit_cost,
                   updated_at = excluded.updated_at",
                params![
                    id,
                    req.tenant_id,
                    prod_id,
                    batch_id,
                    wh_id,
                    br_id,
                    serial_number,
                    status,
                    unit_cost,
                    currency_code,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_inventory_serials: {e}"))?;
        }
    }

    // 13. Device Authorization & Offline Expiry Window
    if let Some(auth) = &req.device_authorization {
        if let Some(actor_id) = json_str(auth, "actorUserId") {
            let ttl_hours = auth.get("offlineAuthTtlHours").and_then(|v| v.as_i64()).unwrap_or(24).max(1);
            let expires_at = (Utc::now() + Duration::hours(ttl_hours)).to_rfc3339();
            let all_loc = if json_bool(auth, "allLocationsAccess", false) { 1i64 } else { 0i64 };
            let allowed_br_json = auth
                .get("allowedBranchIds")
                .and_then(|v| serde_json::to_string(v).ok())
                .unwrap_or_else(|| "[]".to_string());
            let role_codes_json = auth
                .get("roleCodes")
                .and_then(|v| serde_json::to_string(v).ok())
                .unwrap_or_else(|| "[]".to_string());
            let perms_json = auth
                .get("permissions")
                .and_then(|v| serde_json::to_string(v).ok())
                .unwrap_or_else(|| "[]".to_string());
            let dev_id = req.device_id.as_deref().unwrap_or("");

            tx.execute(
                "INSERT INTO local_device_permissions
                 (tenant_id, user_id, device_id, client_platform, all_locations_access, allowed_branch_ids_json, role_codes_json, permissions_json, offline_auth_expires_at, updated_at)
                 VALUES (?1, ?2, ?3, 'TAURI_DESKTOP', ?4, ?5, ?6, ?7, ?8, ?9)
                 ON CONFLICT(tenant_id, user_id) DO UPDATE SET
                   device_id = excluded.device_id,
                   all_locations_access = excluded.all_locations_access,
                   allowed_branch_ids_json = excluded.allowed_branch_ids_json,
                   role_codes_json = excluded.role_codes_json,
                   permissions_json = excluded.permissions_json,
                   offline_auth_expires_at = excluded.offline_auth_expires_at,
                   updated_at = excluded.updated_at",
                params![
                    req.tenant_id,
                    actor_id,
                    dev_id,
                    all_loc,
                    allowed_br_json,
                    role_codes_json,
                    perms_json,
                    expires_at,
                    now
                ],
            )
            .map_err(|e| format!("Failed saving local_device_permissions: {e}"))?;
        }
    }

    // 14. Subscription Entitlement Snapshot
    if let Some(sub_state) = &req.subscription_state {
        let snap_str = serde_json::to_string(sub_state).unwrap_or_else(|_| "{}".to_string());
        tx.execute(
            "INSERT INTO local_subscription_entitlement (tenant_id, snapshot_json, updated_at)
             VALUES (?1, ?2, ?3)
             ON CONFLICT(tenant_id) DO UPDATE SET
               snapshot_json = excluded.snapshot_json,
               updated_at = excluded.updated_at",
            params![req.tenant_id, snap_str, now],
        )
        .map_err(|e| format!("Failed saving local_subscription_entitlement: {e}"))?;
    }

    // 15. Snapshot Freshness
    if let Some(branch_id) = &req.branch_id {
        let counts_str = json!({
            "products": product_count,
            "batches": batch_count,
            "balances": balance_count,
            "customers": customer_count
        })
        .to_string();
        tx.execute(
            "INSERT INTO local_snapshot_freshness
             (tenant_id, branch_id, last_successful_refresh_at, snapshot_version, counts_json, updated_at)
             VALUES (?1, ?2, ?3, 1, ?4, ?3)
             ON CONFLICT(tenant_id, branch_id) DO UPDATE SET
               last_successful_refresh_at = excluded.last_successful_refresh_at,
               snapshot_version = local_snapshot_freshness.snapshot_version + 1,
               counts_json = excluded.counts_json,
               updated_at = excluded.updated_at",
            params![req.tenant_id, branch_id, now, counts_str],
        )
        .map_err(|e| format!("Failed saving local_snapshot_freshness: {e}"))?;
    }

    tx.commit()
        .map_err(|e| format!("Failed committing snapshot tx: {e}"))?;

    Ok(json!({
        "savedProducts": product_count,
        "savedBatches": batch_count,
        "savedBalances": balance_count,
        "savedCustomers": customer_count,
        "updatedAt": now
    }))
}

#[tauri::command]
pub fn desktop_save_sync_snapshot(
    db: State<'_, DesktopDbState>,
    req: SaveSyncSnapshotRequest,
) -> Result<Value, String> {
    save_sync_snapshot_impl(&db, req)
}

#[tauri::command]
pub fn desktop_resolve_barcode(
    db: State<'_, DesktopDbState>,
    req: OfflineBarcodeLookupRequest,
) -> Result<OfflineBarcodeResolution, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let trimmed = req.code.trim().to_string();

    // 1. Direct internal batch barcode match (never auto-switches batch)
    let direct_batch: Option<(String, String, String, String, String, String, Option<String>, Option<String>)> = conn
        .query_row(
            "SELECT bp.batch_id, bp.product_id, bp.batch_number, bp.status, bp.available_quantity, bp.batch_pricing_mode, bp.selling_price, ib.expiry_date
             FROM local_batch_pricing_profiles bp
             JOIN local_inventory_batches ib ON ib.tenant_id = bp.tenant_id AND ib.id = bp.batch_id
             WHERE bp.tenant_id = ?1 AND bp.internal_barcode = ?2 AND bp.warehouse_id = ?3",
            params![req.tenant_id, trimmed, req.warehouse_id],
            |r| {
                Ok((
                    r.get(0)?,
                    r.get(1)?,
                    r.get(2)?,
                    r.get(3)?,
                    r.get(4)?,
                    r.get(5)?,
                    r.get(6)?,
                    r.get(7)?,
                ))
            },
        )
        .optional()
        .map_err(|e| format!("Failed querying local batch barcode: {e}"))?;

    if let Some((batch_id, product_id, batch_number, status, avail_qty, pricing_mode, selling_price, expiry_date)) = direct_batch {
        let today = Utc::now().format("%Y-%m-%d").to_string();
        let is_expired = status == "EXPIRED"
            || expiry_date.as_deref().map(|d| d < today.as_str()).unwrap_or(false);
        let prod: Option<(String, String, String, i64)> = conn
            .query_row(
                "SELECT sku, name, base_uom, selling_price_scaled FROM local_products WHERE tenant_id = ?1 AND id = ?2",
                params![req.tenant_id, product_id],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?)),
            )
            .optional()
            .unwrap_or(None);
        let fallback_price = prod.as_ref().map(|p| format_scaled_i64(p.3, 4));
        let eff_price = selling_price.clone().or_else(|| {
            if pricing_mode == "INHERIT_PRODUCT" {
                fallback_price
            } else {
                None
            }
        });

        return Ok(OfflineBarcodeResolution {
            match_type: "INTERNAL_BATCH_BARCODE".to_string(),
            product_id: Some(product_id),
            sku: prod.as_ref().map(|p| p.0.clone()),
            name: prod.as_ref().map(|p| p.1.clone()),
            base_uom: prod.as_ref().map(|p| p.2.clone()),
            batch_id: Some(batch_id),
            batch_number: Some(batch_number),
            internal_barcode: Some(trimmed),
            available_quantity: Some(avail_qty),
            selling_price: eff_price,
            pricing_source: if selling_price.is_some() {
                Some("EXPLICIT_BATCH_PRICE".to_string())
            } else {
                Some("PRODUCT_DEFAULT_FALLBACK".to_string())
            },
            expiry_date,
            allocation_policy: Some("MANUAL".to_string()),
            is_blocked: is_expired || status != "ACTIVE",
            block_reason: if is_expired {
                Some("POS_BATCH_EXPIRED".to_string())
            } else if status != "ACTIVE" {
                Some("POS_BATCH_UNSELLABLE".to_string())
            } else {
                None
            },
        });
    }

    // 2. Fallback to product primary / alternate barcode -> select FEFO active batch
    let prod_row: Option<(String, String, String, String, i64)> = conn
        .query_row(
            "SELECT id, sku, name, base_uom, selling_price_scaled
             FROM local_products
             WHERE tenant_id = ?1 AND (primary_barcode = ?2 OR id IN (SELECT product_id FROM local_product_barcodes WHERE tenant_id = ?1 AND barcode = ?2))",
            params![req.tenant_id, trimmed],
            |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?)),
        )
        .optional()
        .map_err(|e| format!("Failed querying local_products: {e}"))?;

    if let Some((product_id, sku, name, base_uom, selling_price_scaled)) = prod_row {
        let today = Utc::now().format("%Y-%m-%d").to_string();
        let next_batch: Option<(String, String, String, Option<String>, Option<String>, Option<String>)> = conn
            .query_row(
                "SELECT bp.batch_id, bp.batch_number, bp.available_quantity, bp.selling_price, ib.expiry_date, bp.internal_barcode
                 FROM local_batch_pricing_profiles bp
                 JOIN local_inventory_batches ib ON ib.tenant_id = bp.tenant_id AND ib.id = bp.batch_id
                 WHERE bp.tenant_id = ?1 AND bp.product_id = ?2 AND bp.warehouse_id = ?3
                   AND bp.status = 'ACTIVE'
                   AND CAST(bp.available_quantity AS REAL) > 0
                   AND (ib.expiry_date IS NULL OR ib.expiry_date >= ?4)
                 ORDER BY CASE WHEN ib.expiry_date IS NULL THEN 1 ELSE 0 END ASC, ib.expiry_date ASC, ib.received_date ASC
                 LIMIT 1",
                params![req.tenant_id, product_id, req.warehouse_id, today],
                |r| Ok((r.get(0)?, r.get(1)?, r.get(2)?, r.get(3)?, r.get(4)?, r.get(5)?)),
            )
            .optional()
            .unwrap_or(None);

        let fallback_price = format_scaled_i64(selling_price_scaled, 4);
        return Ok(OfflineBarcodeResolution {
            match_type: "PRODUCT_BARCODE".to_string(),
            product_id: Some(product_id),
            sku: Some(sku),
            name: Some(name),
            base_uom: Some(base_uom),
            batch_id: next_batch.as_ref().map(|b| b.0.clone()),
            batch_number: next_batch.as_ref().map(|b| b.1.clone()),
            internal_barcode: next_batch.as_ref().and_then(|b| b.5.clone()),
            available_quantity: next_batch.as_ref().map(|b| b.2.clone()),
            selling_price: next_batch
                .as_ref()
                .and_then(|b| b.3.clone())
                .or(Some(fallback_price)),
            pricing_source: if next_batch.as_ref().and_then(|b| b.3.clone()).is_some() {
                Some("EXPLICIT_BATCH_PRICE".to_string())
            } else {
                Some("PRODUCT_DEFAULT_FALLBACK".to_string())
            },
            expiry_date: next_batch.and_then(|b| b.4),
            allocation_policy: Some("FEFO".to_string()),
            is_blocked: false,
            block_reason: None,
        });
    }

    Ok(OfflineBarcodeResolution {
        match_type: "NOT_FOUND".to_string(),
        product_id: None,
        sku: None,
        name: None,
        base_uom: None,
        batch_id: None,
        batch_number: None,
        internal_barcode: None,
        available_quantity: None,
        selling_price: None,
        pricing_source: None,
        expiry_date: None,
        allocation_policy: None,
        is_blocked: false,
        block_reason: None,
    })
}

fn assert_desktop_offline_security(
    conn: &rusqlite::Connection,
    tenant_id: &str,
    require_write: bool,
) -> Result<(), String> {
    let sec_row: Option<(String, Option<String>)> = conn
        .query_row(
            "SELECT status, revoked_reason FROM local_device_security_state WHERE singleton_id = 1 AND tenant_id = ?1 LIMIT 1",
            params![tenant_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .unwrap_or(None);
    if let Some((status, reason)) = sec_row {
        if status.eq_ignore_ascii_case("REVOKED") {
            let msg = reason.unwrap_or_else(|| "Device authorization revoked by administrator.".to_string());
            return Err(format!("OFFLINE_DEVICE_REVOKED: {msg}"));
        }
    }

    let expires_at: Option<String> = conn
        .query_row(
            "SELECT offline_auth_expires_at FROM local_device_permissions WHERE tenant_id = ?1 ORDER BY updated_at DESC LIMIT 1",
            params![tenant_id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None)
        .flatten();
    if let Some(exp_str) = expires_at {
        if let Ok(exp_dt) = chrono::DateTime::parse_from_rfc3339(&exp_str) {
            if Utc::now() > exp_dt.with_timezone(&Utc) {
                return Err("OFFLINE_AUTH_EXPIRED: Offline authentication window has expired. Connect to the internet to re-verify your session.".to_string());
            }
        }
    }

    let sub_json: Option<String> = conn
        .query_row(
            "SELECT snapshot_json FROM local_subscription_entitlement WHERE tenant_id = ?1 LIMIT 1",
            params![tenant_id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);
    if let Some(raw_sub) = sub_json {
        if let Ok(snap) = serde_json::from_str::<Value>(&raw_sub) {
            let st = snap.get("status").and_then(|v| v.as_str()).unwrap_or("");
            if st.eq_ignore_ascii_case("SUSPENDED") || st.eq_ignore_ascii_case("CANCELLED") {
                return Err(format!("OFFLINE_SUBSCRIPTION_INACTIVE: Subscription is {st}. Local records remain safely preserved."));
            }
            if require_write {
                let is_ro = snap.get("isReadOnly").and_then(|v| v.as_bool()).unwrap_or(false);
                if is_ro || matches!(st, "READ_ONLY" | "EXPIRED" | "PAST_DUE") {
                    return Err(format!("OFFLINE_SUBSCRIPTION_READ_ONLY: Read-only mode ({st}) blocks new offline writes."));
                }
                let desktop_feat = snap
                    .get("features")
                    .and_then(|f| f.get("desktopOfflinePos"))
                    .and_then(|v| v.as_bool());
                let offline_ent = snap.get("offlineEntitled").and_then(|v| v.as_bool());
                if desktop_feat == Some(false) || offline_ent == Some(false) {
                    return Err("OFFLINE_SUBSCRIPTION_NOT_ENTITLED: Desktop Offline POS requires Scale (Enterprise) plan entitlement.".to_string());
                }
            }
        }
    }
    Ok(())
}

pub fn queue_offline_sale_impl(
    db: &DesktopDbState,
    req: QueueOfflineSaleRequest,
) -> Result<QueueOfflineSaleResult, String> {
    if !req.payment_method.eq_ignore_ascii_case("CASH") {
        return Err("OFFLINE_ONLINE_ONLY_BLOCKED: Offline desktop checkout accepts CASH payments only.".to_string());
    }

    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    assert_desktop_offline_security(&conn, &req.tenant_id, true)?;
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting offline sale tx: {e}"))?;

    let now = Utc::now().to_rfc3339();
    let invoice_id = req.invoice_id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
    let command_id = req.command_id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
    let idempotency_key = req.idempotency_key.clone().unwrap_or_else(|| command_id.clone());
    let invoice_number = req.invoice_number.clone().unwrap_or_else(|| {
        format!(
            "OFF-{}",
            &invoice_id.replace('-', "")[..10].to_uppercase()
        )
    });

    // Idempotent duplicate guard
    let existing_idem: Option<(String, String)> = tx
        .query_row(
            "SELECT id, invoice_number FROM local_sales_invoices WHERE tenant_id = ?1 AND (idempotency_key = ?2 OR id = ?3) LIMIT 1",
            params![req.tenant_id, idempotency_key, invoice_id],
            |r| Ok((r.get(0)?, r.get(1)?)),
        )
        .optional()
        .map_err(|e| format!("Failed idempotency lookup: {e}"))?;

    if let Some((existing_inv_id, existing_inv_num)) = existing_idem {
        let existing_cmd_id: String = tx
            .query_row(
                "SELECT COALESCE(outbox_command_id, ?1) FROM local_sales_invoice_sync_meta WHERE tenant_id = ?2 AND invoice_id = ?3",
                params![command_id, req.tenant_id, existing_inv_id],
                |r| r.get(0),
            )
            .unwrap_or(command_id);
        return Ok(QueueOfflineSaleResult {
            invoice_id: existing_inv_id,
            invoice_number: existing_inv_num,
            command_id: existing_cmd_id,
            outbox_status: "PENDING".to_string(),
        });
    }

    let subtotal = req.subtotal_amount.as_deref().unwrap_or(&req.grand_total);
    let discount_amt = req.discount_amount.as_deref().unwrap_or("0.0000");
    let tax_amt = req.tax_amount.as_deref().unwrap_or("0.0000");
    let change_given = req.change_given.as_deref().unwrap_or("0.0000");

    tx.execute(
        "INSERT INTO local_sales_invoices
         (id, tenant_id, branch_id, warehouse_id, register_id, shift_id, customer_id, cashier_user_id, invoice_number, status, currency_code, subtotal_amount, discount_amount, tax_amount, grand_total, total_paid, change_given, customer_name, notes, idempotency_key, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'COMPLETED', ?10, ?11, ?12, ?13, ?14, ?14, ?15, ?16, ?17, ?18, ?19)",
        params![
            invoice_id,
            req.tenant_id,
            req.branch_id,
            req.warehouse_id,
            req.register_id,
            req.shift_id,
            req.customer_id,
            req.cashier_user_id,
            invoice_number,
            req.currency_code,
            subtotal,
            discount_amt,
            tax_amt,
            req.grand_total,
            change_given,
            req.customer_name,
            req.notes,
            idempotency_key,
            now
        ],
    )
    .map_err(|e| format!("Failed inserting local_sales_invoices: {e}"))?;

    let mut payload_lines = Vec::with_capacity(req.lines.len());
    for (idx, line) in req.lines.iter().enumerate() {
        let line_id = line.line_id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
        let line_disc = line.discount_amount.as_deref().unwrap_or("0.0000");
        let line_tax = line.tax_amount.as_deref().unwrap_or("0.0000");
        let base_qty_str = line.normalized_base_qty.as_deref().unwrap_or(&line.quantity);
        let base_qty_micro = parse_decimal_to_scaled_i64(base_qty_str, 6).max(0);

        tx.execute(
            "INSERT INTO local_sales_invoice_lines
             (id, tenant_id, invoice_id, line_number, product_id, sku, product_name, uom_code, quantity, unit_price, discount_amount, tax_amount, line_total, unit_cost_snapshot, created_at)
             VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15)",
            params![
                line_id,
                req.tenant_id,
                invoice_id,
                (idx + 1) as i64,
                line.product_id,
                line.sku,
                line.product_name,
                line.uom_code,
                line.quantity,
                line.unit_price,
                line_disc,
                line_tax,
                line.line_total,
                line.unit_cost_snapshot,
                now
            ],
        )
        .map_err(|e| format!("Failed inserting local_sales_invoice_lines: {e}"))?;

        if let Some(batch_id) = &line.batch_id {
            tx.execute(
                "INSERT INTO local_sales_line_batch_links
                 (line_id, tenant_id, invoice_id, batch_id, serial_id, unit_cost_snapshot, selling_price_snapshot, created_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)",
                params![
                    line_id,
                    req.tenant_id,
                    invoice_id,
                    batch_id,
                    line.serial_id,
                    line.unit_cost_snapshot,
                    line.unit_price,
                    now
                ],
            )
            .map_err(|e| format!("Failed inserting local_sales_line_batch_links: {e}"))?;

            if base_qty_micro > 0 {
                let current_avail: Option<String> = tx
                    .query_row(
                        "SELECT available_quantity FROM local_batch_pricing_profiles WHERE tenant_id = ?1 AND batch_id = ?2",
                        params![req.tenant_id, batch_id],
                        |r| r.get(0),
                    )
                    .optional()
                    .unwrap_or(None);
                if let Some(avail_str) = current_avail {
                    let next_avail_micro = (parse_decimal_to_scaled_i64(&avail_str, 6) - base_qty_micro).max(0);
                    let next_avail_str = format_scaled_i64(next_avail_micro, 6);
                    tx.execute(
                        "UPDATE local_batch_pricing_profiles SET available_quantity = ?1, updated_at = ?2 WHERE tenant_id = ?3 AND batch_id = ?4",
                        params![next_avail_str, now, req.tenant_id, batch_id],
                    )
                    .map_err(|e| format!("Failed decrementing local batch qty: {e}"))?;
                }
            }
        }

        if let Some(intake_lot_id) = &line.stock_intake_lot_id {
            let conv_factor = line.conversion_factor_to_base.as_deref().unwrap_or("1.000000");
            tx.execute(
                "INSERT INTO local_sales_line_intake_links
                 (line_id, tenant_id, invoice_id, stock_intake_lot_id, intake_code_snapshot, selling_uom, conversion_factor_to_base, normalized_base_qty, scanned_barcode, created_at)
                 VALUES (?1, ?2, ?3, ?4, '', ?5, ?6, ?7, ?8, ?9)",
                params![
                    line_id,
                    req.tenant_id,
                    invoice_id,
                    intake_lot_id,
                    line.uom_code,
                    conv_factor,
                    base_qty_str,
                    line.scanned_barcode,
                    now
                ],
            )
            .map_err(|e| format!("Failed inserting local_sales_line_intake_links: {e}"))?;

            if base_qty_micro > 0 {
                let rem_opt: Option<String> = tx
                    .query_row(
                        "SELECT base_qty_remaining FROM local_stock_intake_lots WHERE id = ?1 AND tenant_id = ?2",
                        params![intake_lot_id, req.tenant_id],
                        |r| r.get(0),
                    )
                    .optional()
                    .unwrap_or(None);
                if let Some(rem_str) = rem_opt {
                    let next_rem_micro = (parse_decimal_to_scaled_i64(&rem_str, 6) - base_qty_micro).max(0);
                    let next_rem_str = format_scaled_i64(next_rem_micro, 6);
                    tx.execute(
                        "UPDATE local_stock_intake_lots SET base_qty_remaining = ?1, updated_at = ?2 WHERE id = ?3 AND tenant_id = ?4",
                        params![next_rem_str, now, intake_lot_id, req.tenant_id],
                    )
                    .map_err(|e| format!("Failed decrementing local_stock_intake_lots: {e}"))?;
                }
            }
        }

        if let Some(serial_id) = &line.serial_id {
            let _ = tx.execute(
                "UPDATE local_inventory_serials SET status = 'RESERVED', last_sale_invoice_id = ?1, updated_at = ?2 WHERE tenant_id = ?3 AND id = ?4",
                params![invoice_id, now, req.tenant_id, serial_id],
            );
        }

        if base_qty_micro > 0 {
            tx.execute(
                "INSERT INTO local_inventory_balances
                 (tenant_id, warehouse_id, variant_id, server_qty_on_hand_micro, server_qty_reserved_micro, local_pending_qty_delta_micro, server_sync_version, updated_at)
                 VALUES (?1, ?2, ?3, 0, 0, ?4, 0, ?5)
                 ON CONFLICT(tenant_id, warehouse_id, variant_id) DO UPDATE SET
                   local_pending_qty_delta_micro = local_inventory_balances.local_pending_qty_delta_micro + excluded.local_pending_qty_delta_micro,
                   updated_at = excluded.updated_at",
                params![req.tenant_id, req.warehouse_id, line.product_id, -base_qty_micro, now],
            )
            .map_err(|e| format!("Failed updating pending delta balance: {e}"))?;
        }

        payload_lines.push(json!({
            "productId": line.product_id,
            "batchId": line.batch_id,
            "serialId": line.serial_id,
            "stockIntakeLotId": line.stock_intake_lot_id,
            "quantity": line.quantity,
            "uomCode": line.uom_code,
            "entrySource": line.entry_source,
            "unitPrice": line.unit_price
        }));
    }

    let payment_id = Uuid::new_v4().to_string();
    tx.execute(
        "INSERT INTO local_sales_payments
         (id, tenant_id, invoice_id, payment_method, amount, currency_code, status, tendered_amount, change_amount, card_reference, card_last_four, notes, recorded_by_user_id, created_at)
         VALUES (?1, ?2, ?3, 'CASH', ?4, ?5, 'COMPLETED', ?6, ?7, NULL, NULL, ?8, ?9, ?10)",
        params![
            payment_id,
            req.tenant_id,
            invoice_id,
            req.grand_total,
            req.currency_code,
            req.tendered_amount,
            change_given,
            req.notes,
            req.cashier_user_id,
            now
        ],
    )
    .map_err(|e| format!("Failed inserting local_sales_payments: {e}"))?;

    let command_payload = json!({
        "registerId": req.register_id,
        "shiftId": if req.shift_id == "00000000-0000-0000-0000-000000000000" { Value::Null } else { json!(req.shift_id) },
        "customerId": req.customer_id,
        "customerName": req.customer_name,
        "lines": payload_lines,
        "payments": [{
            "paymentMethod": "CASH",
            "amount": req.grand_total,
            "tenderedAmount": req.tendered_amount,
            "changeAmount": change_given
        }],
        "offlineInvoiceNumber": invoice_number,
        "validationPolicy": "OPTION_A_SERVER_VALIDATION_ON_SYNC"
    });

    tx.execute(
        "INSERT INTO local_sync_outbox
         (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status)
         VALUES (?1, ?2, ?3, ?4, ?5, 'POS_RECORD_SALE', 1, ?6, ?7, 'PENDING')",
        params![
            command_id,
            req.tenant_id,
            req.branch_id,
            req.device_id,
            req.cashier_user_id,
            command_payload.to_string(),
            now
        ],
    )
    .map_err(|e| format!("Failed inserting local_sync_outbox: {e}"))?;

    tx.execute(
        "INSERT INTO local_sales_invoice_sync_meta
         (tenant_id, invoice_id, sync_state, outbox_command_id, server_invoice_id, server_invoice_number, server_confirmed, conflict_reason, updated_at)
         VALUES (?1, ?2, 'PENDING_SYNC', ?3, NULL, NULL, 0, NULL, ?4)",
        params![req.tenant_id, invoice_id, command_id, now],
    )
    .map_err(|e| format!("Failed inserting local_sales_invoice_sync_meta: {e}"))?;

    let _ = tx.execute(
        "DELETE FROM local_pos_draft_carts WHERE tenant_id = ?1 AND branch_id = ?2 AND user_id = ?3",
        params![req.tenant_id, req.branch_id, req.cashier_user_id],
    );

    tx.commit()
        .map_err(|e| format!("Failed committing offline sale: {e}"))?;

    Ok(QueueOfflineSaleResult {
        invoice_id,
        invoice_number,
        command_id,
        outbox_status: "PENDING".to_string(),
    })
}

#[tauri::command]
pub fn desktop_queue_offline_sale(
    db: State<'_, DesktopDbState>,
    req: QueueOfflineSaleRequest,
) -> Result<QueueOfflineSaleResult, String> {
    queue_offline_sale_impl(&db, req)
}

#[tauri::command]
pub fn desktop_queue_print_job(
    db: State<'_, DesktopDbState>,
    req: QueuePrintJobRequest,
) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let id = Uuid::new_v4().to_string();
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO local_batch_barcode_print_queue
         (id, tenant_id, branch_id, product_id, batch_id, barcode_value, label_format, print_quantity, is_reprint, printed_by_user_id, printed_at, synced)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, 0)",
        params![
            id,
            req.tenant_id,
            req.branch_id,
            req.product_id,
            req.batch_id,
            req.barcode_value,
            req.label_format,
            req.print_quantity,
            if req.is_reprint { 1 } else { 0 },
            req.printed_by_user_id,
            now
        ],
    )
    .map_err(|e| format!("Failed inserting print queue job: {e}"))?;

    Ok(json!({
        "id": id,
        "queuedAt": now,
        "labelFormat": req.label_format,
        "printQuantity": req.print_quantity
    }))
}

#[tauri::command]
pub async fn desktop_flush_sync_outbox(
    db: State<'_, DesktopDbState>,
    req: FlushSyncOutboxRequest,
) -> Result<FlushSyncOutboxResult, String> {
    struct OutboxRow {
        local_seq: i64,
        command_id: String,
        branch_id: String,
        device_id: String,
        actor_user_id: String,
        command_type: String,
        schema_version: i64,
        payload_json: String,
        occurred_at: String,
    }

    let pending_rows: Vec<OutboxRow> = {
        let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
        let tx = conn
            .transaction()
            .map_err(|e| format!("Failed starting flush select tx: {e}"))?;

        let _ = tx.execute(
            "UPDATE local_sync_outbox
             SET status = 'PENDING', retry_count = retry_count + 1
             WHERE tenant_id = ?1 AND status = 'IN_FLIGHT'",
            params![req.tenant_id],
        );
        let _ = tx.execute(
            "UPDATE local_inventory_movements_queue
             SET sync_state = 'PENDING_SYNC'
             WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
            params![req.tenant_id],
        );
        let _ = tx.execute(
            "UPDATE local_stock_transfers
             SET sync_state = 'PENDING_SYNC'
             WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
            params![req.tenant_id],
        );
        let _ = tx.execute(
            "UPDATE local_waste_drafts_queue
             SET sync_state = 'PENDING_SYNC'
             WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
            params![req.tenant_id],
        );

        let collected: Vec<OutboxRow> = {
            let mut stmt = tx
                .prepare(
                    "SELECT local_seq, command_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at
                     FROM local_sync_outbox
                     WHERE tenant_id = ?1 AND status = 'PENDING'
                       AND (?2 IS NULL OR branch_id = ?2)
                     ORDER BY local_seq ASC
                     LIMIT 50",
                )
                .map_err(|e| format!("Failed preparing outbox query: {e}"))?;
            let rows = stmt
                .query_map(params![req.tenant_id, req.branch_id], |r| {
                    Ok(OutboxRow {
                        local_seq: r.get(0)?,
                        command_id: r.get(1)?,
                        branch_id: r.get(2)?,
                        device_id: r.get(3)?,
                        actor_user_id: r.get(4)?,
                        command_type: r.get(5)?,
                        schema_version: r.get(6)?,
                        payload_json: r.get(7)?,
                        occurred_at: r.get(8)?,
                    })
                })
                .map_err(|e| format!("Failed reading outbox: {e}"))?;
            rows.collect::<Result<Vec<_>, _>>()
                .map_err(|e| format!("Failed collecting outbox: {e}"))?
        };

        for r in &collected {
            tx.execute(
                "UPDATE local_sync_outbox SET status = 'IN_FLIGHT' WHERE command_id = ?1",
                params![r.command_id],
            )
            .map_err(|e| format!("Failed marking outbox IN_FLIGHT: {e}"))?;
            let _ = tx.execute(
                "UPDATE local_sales_invoice_sync_meta SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = ?1 AND outbox_command_id = ?2",
                params![req.tenant_id, r.command_id],
            );
            let _ = tx.execute(
                "UPDATE local_inventory_movements_queue SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = ?1 AND outbox_command_id = ?2",
                params![req.tenant_id, r.command_id],
            );
            let _ = tx.execute(
                "UPDATE local_stock_transfers SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = ?1 AND outbox_command_id = ?2",
                params![req.tenant_id, r.command_id],
            );
            let _ = tx.execute(
                "UPDATE local_waste_drafts_queue SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = ?1 AND outbox_command_id = ?2",
                params![req.tenant_id, r.command_id],
            );
        }

        tx.commit()
            .map_err(|e| format!("Failed committing flush IN_FLIGHT lock: {e}"))?;
        collected
    };

    if pending_rows.is_empty() {
        return Ok(FlushSyncOutboxResult {
            submitted: 0,
            applied: 0,
            duplicates: 0,
            conflict_flagged: 0,
            quarantined: 0,
            errors: vec![],
        });
    }

    let target_branch_id = req
        .branch_id
        .clone()
        .filter(|s| !s.trim().is_empty())
        .unwrap_or_else(|| pending_rows[0].branch_id.clone());

    let mut seq_cursor: i64 = 0;
    let commands_json: Vec<Value> = pending_rows
        .iter()
        .map(|row| {
            seq_cursor = if row.local_seq > seq_cursor {
                row.local_seq
            } else {
                seq_cursor + 1
            };
            let payload_val: Value =
                serde_json::from_str(&row.payload_json).unwrap_or_else(|_| json!({}));
            json!({
                "localSeq": seq_cursor,
                "commandId": row.command_id,
                "tenantId": req.tenant_id,
                "branchId": row.branch_id,
                "deviceId": if row.device_id.trim().is_empty() { req.device_id.as_str() } else { row.device_id.as_str() },
                "actorUserId": row.actor_user_id,
                "commandType": row.command_type,
                "schemaVersion": row.schema_version.max(1),
                "occurredAt": row.occurred_at,
                "payload": payload_val
            })
        })
        .collect();

    let client = reqwest::Client::new();
    let url = format!("{}/v1/sync/push", req.api_base_url.trim_end_matches('/'));
    let send_res = client
        .post(&url)
        .header("authorization", format!("Bearer {}", req.bearer_token))
        .header("x-tenant-id", &req.tenant_id)
        .header("content-type", "application/json")
        .json(&json!({
            "deviceId": req.device_id,
            "branchId": target_branch_id,
            "commands": commands_json
        }))
        .send()
        .await;

    let rollback_in_flight = |err_msg: &str, revoked: bool| {
        if let Ok(mut conn) = db.conn.lock() {
            if let Ok(tx) = conn.transaction() {
                let now = Utc::now().to_rfc3339();
                for r in &pending_rows {
                    let _ = tx.execute(
                        "UPDATE local_sync_outbox
                         SET status = 'PENDING', retry_count = retry_count + 1, last_error = ?1
                         WHERE command_id = ?2 AND status = 'IN_FLIGHT'",
                        params![err_msg, r.command_id],
                    );
                    let _ = tx.execute(
                        "UPDATE local_sales_invoice_sync_meta
                         SET sync_state = 'PENDING_SYNC', updated_at = ?1
                         WHERE tenant_id = ?2 AND outbox_command_id = ?3 AND sync_state = 'SYNC_IN_FLIGHT'",
                        params![now, req.tenant_id, r.command_id],
                    );
                    let _ = tx.execute(
                        "UPDATE local_inventory_movements_queue
                         SET sync_state = 'PENDING_SYNC'
                         WHERE tenant_id = ?1 AND outbox_command_id = ?2 AND sync_state = 'SYNC_IN_FLIGHT'",
                        params![req.tenant_id, r.command_id],
                    );
                    let _ = tx.execute(
                        "UPDATE local_stock_transfers
                         SET sync_state = 'PENDING_SYNC'
                         WHERE tenant_id = ?1 AND outbox_command_id = ?2 AND sync_state = 'SYNC_IN_FLIGHT'",
                        params![req.tenant_id, r.command_id],
                    );
                    let _ = tx.execute(
                        "UPDATE local_waste_drafts_queue
                         SET sync_state = 'PENDING_SYNC'
                         WHERE tenant_id = ?1 AND outbox_command_id = ?2 AND sync_state = 'SYNC_IN_FLIGHT'",
                        params![req.tenant_id, r.command_id],
                    );
                }
                let _ = tx.execute(
                    "INSERT INTO local_device_security_state
                     (singleton_id, tenant_id, device_id, status, revoked_reason, last_verified_at, last_sync_attempt_at, last_sync_error)
                     VALUES (1, ?1, ?2, ?3, ?4, ?5, ?5, ?6)
                     ON CONFLICT(singleton_id) DO UPDATE SET
                       status = CASE WHEN ?7 THEN 'REVOKED' ELSE local_device_security_state.status END,
                       revoked_reason = CASE WHEN ?7 THEN excluded.revoked_reason ELSE local_device_security_state.revoked_reason END,
                       last_sync_attempt_at = excluded.last_sync_attempt_at,
                       last_sync_error = excluded.last_sync_error",
                    params![
                        req.tenant_id,
                        req.device_id,
                        if revoked { "REVOKED" } else { "ACTIVE" },
                        if revoked { Some(err_msg) } else { None },
                        now,
                        err_msg,
                        revoked
                    ],
                );
                let _ = tx.commit();
            }
        }
    };

    let resp = match send_res {
        Ok(r) => r,
        Err(e) => {
            let msg = format!("Sync push network failure: {e}");
            rollback_in_flight(&msg, false);
            return Err(msg);
        }
    };

    if !resp.status().is_success() {
        let status = resp.status();
        let text = resp.text().await.unwrap_or_default();
        let msg = format!("Sync push failed ({status}): {text}");
        let is_revoked = text.contains("SYNC_DEVICE_REVOKED");
        rollback_in_flight(&msg, is_revoked);
        return Err(msg);
    }

    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(e) => {
            let msg = format!("Invalid sync push response JSON: {e}");
            rollback_in_flight(&msg, false);
            return Err(msg);
        }
    };

    let receipts = body
        .get("receipts")
        .and_then(|v| v.as_array())
        .ok_or_else(|| {
            let msg = "Invalid sync push response: missing receipts array".to_string();
            rollback_in_flight(&msg, false);
            msg
        })?;

    let row_lookup: std::collections::HashMap<String, ReceiptMatchContext> = pending_rows
        .iter()
        .map(|r| {
            (
                r.command_id.clone(),
                ReceiptMatchContext {
                    branch_id: r.branch_id.clone(),
                    device_id: r.device_id.clone(),
                    command_type: r.command_type.clone(),
                    payload_json: r.payload_json.clone(),
                },
            )
        })
        .collect();

    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting flush ack tx: {e}"))?;
    let (applied, duplicates, conflict_flagged, quarantined, err_msgs) = apply_sync_receipts_in_tx(
        &tx,
        &req.tenant_id,
        Some(&target_branch_id),
        &req.device_id,
        receipts,
        &row_lookup,
    )?;

    tx.commit()
        .map_err(|e| format!("Failed committing flush ack tx: {e}"))?;

    Ok(FlushSyncOutboxResult {
        submitted: pending_rows.len(),
        applied,
        duplicates,
        conflict_flagged,
        quarantined,
        errors: err_msgs,
    })
}

#[tauri::command]
pub fn desktop_apply_sync_receipts(
    db: State<'_, DesktopDbState>,
    req: ApplySyncReceiptsRequest,
) -> Result<FlushSyncOutboxResult, String> {
    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting apply receipts tx: {e}"))?;
    let empty_lookup = std::collections::HashMap::new();
    let (applied, duplicates, conflict_flagged, quarantined, err_msgs) = apply_sync_receipts_in_tx(
        &tx,
        &req.tenant_id,
        req.branch_id.as_deref(),
        &req.device_id,
        &req.receipts,
        &empty_lookup,
    )?;

    tx.commit()
        .map_err(|e| format!("Failed committing apply receipts tx: {e}"))?;

    Ok(FlushSyncOutboxResult {
        submitted: req.receipts.len(),
        applied,
        duplicates,
        conflict_flagged,
        quarantined,
        errors: err_msgs,
    })
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DesktopDraftCartRequest {
    pub id: String,
    pub tenant_id: String,
    pub branch_id: String,
    pub user_id: String,
    pub register_id: Option<String>,
    pub customer_id: Option<String>,
    pub customer_name: Option<String>,
    pub cart_lines_json: String,
    pub notes: Option<String>,
}

#[tauri::command]
pub fn desktop_save_draft_cart(
    db: State<'_, DesktopDbState>,
    req: DesktopDraftCartRequest,
) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let now = Utc::now().to_rfc3339();
    conn.execute(
        "INSERT INTO local_pos_draft_carts
         (id, tenant_id, branch_id, user_id, register_id, customer_id, customer_name, cart_lines_json, notes, updated_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)
         ON CONFLICT(tenant_id, branch_id, user_id) DO UPDATE SET
           id = excluded.id,
           register_id = excluded.register_id,
           customer_id = excluded.customer_id,
           customer_name = excluded.customer_name,
           cart_lines_json = excluded.cart_lines_json,
           notes = excluded.notes,
           updated_at = excluded.updated_at",
        params![
            req.id,
            req.tenant_id,
            req.branch_id,
            req.user_id,
            req.register_id,
            req.customer_id,
            req.customer_name,
            req.cart_lines_json,
            req.notes,
            now
        ],
    )
    .map_err(|e| format!("Failed saving draft cart: {e}"))?;

    Ok(json!({ "saved": true, "updatedAt": now }))
}

#[tauri::command]
pub fn desktop_load_draft_cart(
    db: State<'_, DesktopDbState>,
    tenant_id: String,
    branch_id: String,
    user_id: String,
) -> Result<Option<Value>, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let row = conn
        .query_row(
            "SELECT id, register_id, customer_id, customer_name, cart_lines_json, notes, updated_at
             FROM local_pos_draft_carts
             WHERE tenant_id = ?1 AND branch_id = ?2 AND user_id = ?3",
            params![tenant_id, branch_id, user_id],
            |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "registerId": r.get::<_, Option<String>>(1)?,
                    "customerId": r.get::<_, Option<String>>(2)?,
                    "customerName": r.get::<_, Option<String>>(3)?,
                    "cartLinesJson": r.get::<_, String>(4)?,
                    "notes": r.get::<_, Option<String>>(5)?,
                    "updatedAt": r.get::<_, String>(6)?,
                }))
            },
        )
        .optional()
        .map_err(|e| format!("Failed loading draft cart: {e}"))?;

    Ok(row)
}

pub fn clear_draft_cart_impl(
    db: &DesktopDbState,
    tenant_id: String,
    branch_id: String,
    user_id: String,
) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let affected = conn
        .execute(
            "DELETE FROM local_pos_draft_carts WHERE tenant_id = ?1 AND branch_id = ?2 AND user_id = ?3",
            params![tenant_id, branch_id, user_id],
        )
        .map_err(|e| format!("Failed clearing draft cart: {e}"))?;
    Ok(json!({ "cleared": affected > 0 }))
}

#[tauri::command]
pub fn desktop_clear_draft_cart(
    db: State<'_, DesktopDbState>,
    tenant_id: String,
    branch_id: String,
    user_id: String,
) -> Result<Value, String> {
    clear_draft_cart_impl(&db, tenant_id, branch_id, user_id)
}

#[tauri::command]
pub fn desktop_list_local_invoices(
    db: State<'_, DesktopDbState>,
    tenant_id: String,
    branch_id: String,
) -> Result<Vec<Value>, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT i.id, i.invoice_number, i.currency_code, i.subtotal_amount, i.discount_amount,
                    i.tax_amount, i.grand_total, i.change_given, i.customer_name, i.notes, i.created_at,
                    COALESCE(sm.sync_state, 'PENDING_SYNC'), COALESCE(sm.server_confirmed, 0),
                    sm.outbox_command_id, sm.server_invoice_id, sm.server_invoice_number, sm.conflict_reason
             FROM local_sales_invoices i
             LEFT JOIN local_sales_invoice_sync_meta sm
               ON sm.tenant_id = i.tenant_id AND sm.invoice_id = i.id
             WHERE i.tenant_id = ?1 AND i.branch_id = ?2
             ORDER BY i.created_at DESC
             LIMIT 100",
        )
        .map_err(|e| format!("Failed preparing local invoices query: {e}"))?;

    let inv_rows: Vec<(String, String, String, String, String, String, String, String, Option<String>, Option<String>, String, String, bool, Option<String>, Option<String>, Option<String>, Option<String>)> = stmt
        .query_map(params![tenant_id, branch_id], |r| {
            Ok((
                r.get(0)?,
                r.get(1)?,
                r.get(2)?,
                r.get(3)?,
                r.get(4)?,
                r.get(5)?,
                r.get(6)?,
                r.get(7)?,
                r.get(8)?,
                r.get(9)?,
                r.get(10)?,
                r.get(11)?,
                r.get::<_, i64>(12)? == 1,
                r.get(13)?,
                r.get(14)?,
                r.get(15)?,
                r.get(16)?,
            ))
        })
        .map_err(|e| format!("Failed reading local invoices: {e}"))?
        .collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed collecting local invoices: {e}"))?;

    let mut result = Vec::with_capacity(inv_rows.len());
    for row in inv_rows {
        let inv_id = &row.0;
        let mut line_stmt = conn
            .prepare(
                "SELECT l.id, l.product_id, l.sku, l.product_name, bl.batch_id, bl.serial_id, il.stock_intake_lot_id,
                        l.uom_code, l.quantity, l.unit_price, l.discount_amount, l.tax_amount, l.line_total, il.scanned_barcode
                 FROM local_sales_invoice_lines l
                 LEFT JOIN local_sales_line_batch_links bl ON bl.tenant_id = l.tenant_id AND bl.line_id = l.id
                 LEFT JOIN local_sales_line_intake_links il ON il.tenant_id = l.tenant_id AND il.line_id = l.id
                 WHERE l.tenant_id = ?1 AND l.invoice_id = ?2
                 ORDER BY l.line_number ASC",
            )
            .map_err(|e| format!("Failed preparing invoice lines query: {e}"))?;
        let lines = line_stmt
            .query_map(params![tenant_id, inv_id], |r| {
                Ok(json!({
                    "lineId": r.get::<_, String>(0)?,
                    "productId": r.get::<_, String>(1)?,
                    "sku": r.get::<_, String>(2)?,
                    "productName": r.get::<_, String>(3)?,
                    "batchId": r.get::<_, Option<String>>(4)?,
                    "serialId": r.get::<_, Option<String>>(5)?,
                    "stockIntakeLotId": r.get::<_, Option<String>>(6)?,
                    "uomCode": r.get::<_, String>(7)?,
                    "quantity": r.get::<_, String>(8)?,
                    "unitPrice": r.get::<_, String>(9)?,
                    "discountAmount": r.get::<_, String>(10)?,
                    "taxAmount": r.get::<_, String>(11)?,
                    "lineTotal": r.get::<_, String>(12)?,
                    "scannedBarcode": r.get::<_, Option<String>>(13)?,
                }))
            })
            .map_err(|e| format!("Failed reading invoice lines: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed collecting invoice lines: {e}"))?;

        let mut pay_stmt = conn
            .prepare(
                "SELECT id, payment_method, amount_paid, currency_code
                 FROM local_sales_payments WHERE tenant_id = ?1 AND invoice_id = ?2",
            )
            .map_err(|e| format!("Failed preparing invoice payments query: {e}"))?;
        let payments = pay_stmt
            .query_map(params![tenant_id, inv_id], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "paymentMethod": r.get::<_, String>(1)?,
                    "amountPaid": r.get::<_, String>(2)?,
                    "currencyCode": r.get::<_, String>(3)?,
                }))
            })
            .map_err(|e| format!("Failed reading invoice payments: {e}"))?
            .collect::<Result<Vec<_>, _>>()
            .map_err(|e| format!("Failed collecting invoice payments: {e}"))?;

        let total_paid_scaled: i64 = payments
            .iter()
            .filter_map(|p| p.get("amountPaid").and_then(|v| v.as_str()))
            .map(|s| parse_decimal_to_scaled_i64(s, 4))
            .sum();

        result.push(json!({
            "invoiceId": row.0,
            "invoiceNumber": row.1,
            "currencyCode": row.2,
            "subtotalAmount": row.3,
            "discountAmount": row.4,
            "taxAmount": row.5,
            "grandTotal": row.6,
            "changeGiven": row.7,
            "totalPaid": format_scaled_i64(total_paid_scaled, 4),
            "customerName": row.8,
            "notes": row.9,
            "createdAt": row.10,
            "syncState": row.11,
            "serverConfirmed": row.12,
            "outboxCommandId": row.13,
            "serverInvoiceId": row.14,
            "serverInvoiceNumber": row.15,
            "conflictReason": row.16,
            "lines": lines,
            "payments": payments,
        }));
    }

    Ok(result)
}

pub fn set_device_security_state_impl(
    db: &DesktopDbState,
    tenant_id: String,
    device_id: String,
    status: String,
    revoked_reason: Option<String>,
) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let now = Utc::now().to_rfc3339();
    let clean_status = if status.eq_ignore_ascii_case("REVOKED") {
        "REVOKED"
    } else {
        "ACTIVE"
    };
    conn.execute(
        "INSERT INTO local_device_security_state
         (singleton_id, tenant_id, device_id, status, revoked_reason, last_verified_at, last_sync_attempt_at, last_sync_success_at, last_sync_error)
         VALUES (1, ?1, ?2, ?3, ?4, ?5, ?5, NULL, ?4)
         ON CONFLICT(singleton_id) DO UPDATE SET
           tenant_id = excluded.tenant_id,
           device_id = excluded.device_id,
           status = excluded.status,
           revoked_reason = excluded.revoked_reason,
           last_verified_at = excluded.last_verified_at",
        params![tenant_id, device_id, clean_status, revoked_reason, now],
    )
    .map_err(|e| format!("Failed updating device security state: {e}"))?;
    Ok(json!({ "status": clean_status, "revokedReason": revoked_reason }))
}

#[tauri::command]
pub fn desktop_set_device_security_state(
    db: State<'_, DesktopDbState>,
    tenant_id: String,
    device_id: String,
    status: String,
    revoked_reason: Option<String>,
) -> Result<Value, String> {
    set_device_security_state_impl(&db, tenant_id, device_id, status, revoked_reason)
}

pub fn recover_in_flight_outbox_impl(
    db: &DesktopDbState,
    tenant_id: String,
) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let affected = conn
        .execute(
            "UPDATE local_sync_outbox
             SET status = 'PENDING', retry_count = retry_count + 1,
                 last_error = COALESCE(last_error, 'Recovered from interrupted sync session')
             WHERE tenant_id = ?1 AND status = 'IN_FLIGHT'",
            params![tenant_id],
        )
        .map_err(|e| format!("Failed recovering in-flight outbox: {e}"))?;

    let _ = conn.execute(
        "UPDATE local_sales_invoice_sync_meta
         SET sync_state = 'PENDING_SYNC'
         WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
        params![tenant_id],
    );
    let _ = conn.execute(
        "UPDATE local_inventory_movements_queue
         SET sync_state = 'PENDING_SYNC'
         WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
        params![tenant_id],
    );
    let _ = conn.execute(
        "UPDATE local_stock_transfers
         SET sync_state = 'PENDING_SYNC'
         WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
        params![tenant_id],
    );
    let _ = conn.execute(
        "UPDATE local_waste_drafts_queue
         SET sync_state = 'PENDING_SYNC'
         WHERE tenant_id = ?1 AND sync_state = 'SYNC_IN_FLIGHT'",
        params![tenant_id],
    );

    Ok(json!({ "recoveredCount": affected }))
}

#[tauri::command]
pub fn desktop_recover_in_flight_outbox(
    db: State<'_, DesktopDbState>,
    tenant_id: String,
) -> Result<Value, String> {
    recover_in_flight_outbox_impl(&db, tenant_id)
}

pub fn check_integrity_impl(db: &DesktopDbState) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let status: String = conn
        .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
        .map_err(|e| format!("Integrity check failed: {e}"))?;
    let ok = status.eq_ignore_ascii_case("ok");
    Ok(json!({ "ok": ok, "details": status }))
}

#[tauri::command]
pub fn desktop_check_integrity(db: State<'_, DesktopDbState>) -> Result<Value, String> {
    check_integrity_impl(&db)
}

#[tauri::command]
pub fn desktop_list_conflicts(
    db: State<'_, DesktopDbState>,
    tenant_id: String,
    branch_id: String,
) -> Result<Vec<Value>, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT id, command_id, command_type, conflict_code, status,
                    details_json, original_payload_json, created_at, resolved_at
             FROM local_sync_conflicts
             WHERE tenant_id = ?1 AND branch_id = ?2
             ORDER BY created_at DESC LIMIT 100",
        )
        .map_err(|e| format!("Failed preparing conflicts query: {e}"))?;

    let rows = stmt
        .query_map(params![tenant_id, branch_id], |r| {
            Ok(json!({
                "id": r.get::<_, String>(0)?,
                "commandId": r.get::<_, String>(1)?,
                "commandType": r.get::<_, String>(2)?,
                "conflictCode": r.get::<_, String>(3)?,
                "status": r.get::<_, String>(4)?,
                "detailsJson": r.get::<_, String>(5)?,
                "originalPayloadJson": r.get::<_, String>(6)?,
                "createdAt": r.get::<_, String>(7)?,
                "resolvedAt": r.get::<_, Option<String>>(8)?,
            }))
        })
        .map_err(|e| format!("Failed reading conflicts: {e}"))?;

    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed collecting conflicts: {e}"))
}

#[tauri::command]
pub fn desktop_toggle_fullscreen(window: tauri::WebviewWindow) -> Result<bool, String> {
    let currently_fullscreen = window
        .is_fullscreen()
        .map_err(|e| format!("Failed inspecting fullscreen state: {e}"))?;
    let next = !currently_fullscreen;
    window
        .set_fullscreen(next)
        .map_err(|e| format!("Failed updating fullscreen state: {e}"))?;
    Ok(next)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueOfflineMovementRequest {
    pub id: Option<String>,
    pub command_id: Option<String>,
    pub tenant_id: String,
    pub branch_id: String,
    pub warehouse_id: String,
    pub device_id: String,
    pub actor_user_id: String,
    pub product_id: String,
    pub product_sku: Option<String>,
    pub product_name: Option<String>,
    pub batch_id: Option<String>,
    pub serial_id: Option<String>,
    pub entry_kind: Option<String>,
    pub movement_type: String,
    pub uom_code: Option<String>,
    pub input_qty: String,
    pub qty_delta: String,
    pub reason: String,
    pub notes: Option<String>,
    pub payload_json: Option<String>,
}

pub fn queue_offline_movement_impl(
    db: &DesktopDbState,
    req: QueueOfflineMovementRequest,
) -> Result<Value, String> {
    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    assert_desktop_offline_security(&conn, &req.tenant_id, true)?;
    let tx = conn.transaction().map_err(|e| format!("Failed starting movement tx: {e}"))?;

    let now = Utc::now().to_rfc3339();
    let id = req.id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
    let command_id = req.command_id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
    let uom = req.uom_code.clone().unwrap_or_else(|| "EA".to_string());
    let entry_kind = match req.entry_kind.as_deref().unwrap_or("ADJUSTMENT") {
        "MOVEMENT" => "MOVEMENT",
        "SERIAL_OP" => "SERIAL_OP",
        _ => "ADJUSTMENT",
    };
    let input_qty_micro = parse_decimal_to_scaled_i64(&req.input_qty, 6).max(0);
    let qty_delta_micro = parse_decimal_to_scaled_i64(&req.qty_delta, 6);

    tx.execute(
        "INSERT INTO local_inventory_movements_queue
         (id, tenant_id, branch_id, warehouse_id, product_id, product_sku, product_name, batch_id, serial_id, entry_kind, movement_type, uom_code, input_qty_micro, qty_delta_micro, reason, notes, actor_user_id, outbox_command_id, sync_state, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, 'PENDING_SYNC', ?19)",
        params![
            id,
            req.tenant_id,
            req.branch_id,
            req.warehouse_id,
            req.product_id,
            req.product_sku,
            req.product_name,
            req.batch_id,
            req.serial_id,
            entry_kind,
            req.movement_type,
            uom,
            input_qty_micro,
            qty_delta_micro,
            req.reason,
            req.notes,
            req.actor_user_id,
            command_id,
            now
        ],
    )
    .map_err(|e| format!("Failed inserting local_inventory_movements_queue: {e}"))?;

    tx.execute(
        "UPDATE local_inventory_balances
         SET local_pending_qty_delta_micro = local_pending_qty_delta_micro + ?1, updated_at = ?2
         WHERE tenant_id = ?3 AND warehouse_id = ?4 AND variant_id = ?5",
        params![qty_delta_micro, now, req.tenant_id, req.warehouse_id, req.product_id],
    )
    .map_err(|e| format!("Failed updating balance delta for movement: {e}"))?;

    if let Some(batch_id) = &req.batch_id {
        let cur: Option<String> = tx
            .query_row(
                "SELECT available_quantity FROM local_batch_pricing_profiles WHERE tenant_id = ?1 AND batch_id = ?2",
                params![req.tenant_id, batch_id],
                |r| r.get(0),
            )
            .optional()
            .unwrap_or(None);
        if let Some(avail_str) = cur {
            let next_micro = (parse_decimal_to_scaled_i64(&avail_str, 6) + qty_delta_micro).max(0);
            let next_str = format_scaled_i64(next_micro, 6);
            let _ = tx.execute(
                "UPDATE local_batch_pricing_profiles SET available_quantity = ?1, updated_at = ?2 WHERE tenant_id = ?3 AND batch_id = ?4",
                params![next_str, now, req.tenant_id, batch_id],
            );
        }
    }

    let command_type = if req.movement_type == "ADJUSTMENT_POSITIVE" || req.movement_type == "ADJUSTMENT_NEGATIVE" {
        "INV_RECORD_ADJUSTMENT"
    } else if entry_kind == "SERIAL_OP" {
        "INV_SERIAL_OPERATION"
    } else {
        "INV_RECORD_MOVEMENT"
    };
    let payload_str = req.payload_json.unwrap_or_else(|| {
        json!({
            "branchId": req.branch_id,
            "warehouseId": req.warehouse_id,
            "productId": req.product_id,
            "batchId": req.batch_id,
            "serialId": req.serial_id,
            "movementType": req.movement_type,
            "quantity": req.input_qty,
            "uomCode": uom,
            "reason": req.reason,
            "notes": req.notes,
            "occurredAt": now,
            "entrySource": "MANUAL",
        })
        .to_string()
    });

    tx.execute(
        "INSERT INTO local_sync_outbox
         (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, 1, ?7, ?8, 'PENDING')",
        params![command_id, req.tenant_id, req.branch_id, req.device_id, req.actor_user_id, command_type, payload_str, now],
    )
    .map_err(|e| format!("Failed queuing movement outbox command: {e}"))?;

    tx.commit().map_err(|e| format!("Failed committing movement tx: {e}"))?;
    Ok(json!({ "id": id, "commandId": command_id, "syncState": "PENDING_SYNC" }))
}

#[tauri::command]
pub fn desktop_queue_offline_movement(
    db: State<'_, DesktopDbState>,
    req: QueueOfflineMovementRequest,
) -> Result<Value, String> {
    queue_offline_movement_impl(&db, req)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueOfflineTransferRequest {
    pub id: Option<String>,
    pub command_id: Option<String>,
    pub tenant_id: String,
    pub source_branch_id: String,
    pub source_warehouse_id: String,
    pub destination_branch_id: String,
    pub destination_warehouse_id: Option<String>,
    pub device_id: String,
    pub actor_user_id: String,
    pub notes: Option<String>,
    pub lines_json: String,
    pub payload_json: Option<String>,
}

pub fn queue_offline_transfer_impl(
    db: &DesktopDbState,
    req: QueueOfflineTransferRequest,
) -> Result<Value, String> {
    if req.source_branch_id == req.destination_branch_id {
        return Err("Destination branch must differ from source branch.".to_string());
    }
    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    assert_desktop_offline_security(&conn, &req.tenant_id, true)?;
    let tx = conn.transaction().map_err(|e| format!("Failed starting transfer tx: {e}"))?;

    let now = Utc::now().to_rfc3339();
    let id = req.id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
    let command_id = req.command_id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());

    tx.execute(
        "INSERT INTO local_stock_transfers
         (id, tenant_id, source_branch_id, source_warehouse_id, destination_branch_id, destination_warehouse_id, notes, lines_json, status, sync_state, outbox_command_id, actor_user_id, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 'TRANSFER_REQUEST_PENDING', 'PENDING_SYNC', ?9, ?10, ?11)",
        params![
            id,
            req.tenant_id,
            req.source_branch_id,
            req.source_warehouse_id,
            req.destination_branch_id,
            req.destination_warehouse_id,
            req.notes,
            req.lines_json,
            command_id,
            req.actor_user_id,
            now
        ],
    )
    .map_err(|e| format!("Failed inserting local_stock_transfers: {e}"))?;

    let lines_val: Value = serde_json::from_str(&req.lines_json).unwrap_or_else(|_| json!([]));
    let payload_str = req.payload_json.unwrap_or_else(|| {
        json!({
            "sourceBranchId": req.source_branch_id,
            "sourceWarehouseId": req.source_warehouse_id,
            "destinationBranchId": req.destination_branch_id,
            "destinationWarehouseId": req.destination_warehouse_id,
            "autoComplete": false,
            "notes": req.notes,
            "lines": lines_val,
        })
        .to_string()
    });

    tx.execute(
        "INSERT INTO local_sync_outbox
         (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status)
         VALUES (?1, ?2, ?3, ?4, ?5, 'INV_REQUEST_TRANSFER', 1, ?6, ?7, 'PENDING')",
        params![command_id, req.tenant_id, req.source_branch_id, req.device_id, req.actor_user_id, payload_str, now],
    )
    .map_err(|e| format!("Failed queuing transfer outbox command: {e}"))?;

    tx.commit().map_err(|e| format!("Failed committing transfer tx: {e}"))?;
    Ok(json!({ "id": id, "commandId": command_id, "syncState": "PENDING_SYNC" }))
}

#[tauri::command]
pub fn desktop_queue_offline_transfer(
    db: State<'_, DesktopDbState>,
    req: QueueOfflineTransferRequest,
) -> Result<Value, String> {
    queue_offline_transfer_impl(&db, req)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct QueueOfflineWasteDraftRequest {
    pub id: Option<String>,
    pub command_id: Option<String>,
    pub tenant_id: String,
    pub branch_id: String,
    pub warehouse_id: String,
    pub device_id: String,
    pub actor_user_id: String,
    pub reason_code: String,
    pub description: Option<String>,
    pub lines_json: String,
    pub payload_json: Option<String>,
}

pub fn queue_offline_waste_draft_impl(
    db: &DesktopDbState,
    req: QueueOfflineWasteDraftRequest,
) -> Result<Value, String> {
    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    assert_desktop_offline_security(&conn, &req.tenant_id, true)?;
    let tx = conn.transaction().map_err(|e| format!("Failed starting waste draft tx: {e}"))?;

    let now = Utc::now().to_rfc3339();
    let id = req.id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());
    let command_id = req.command_id.clone().unwrap_or_else(|| Uuid::new_v4().to_string());

    tx.execute(
        "INSERT INTO local_waste_drafts_queue
         (id, tenant_id, branch_id, warehouse_id, reason_code, description, lines_json, actor_user_id, outbox_command_id, sync_state, created_at)
         VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'PENDING_SYNC', ?10)",
        params![
            id,
            req.tenant_id,
            req.branch_id,
            req.warehouse_id,
            req.reason_code,
            req.description,
            req.lines_json,
            req.actor_user_id,
            command_id,
            now
        ],
    )
    .map_err(|e| format!("Failed inserting local_waste_drafts_queue: {e}"))?;

    let lines_val: Value = serde_json::from_str(&req.lines_json).unwrap_or_else(|_| json!([]));
    let payload_str = req.payload_json.unwrap_or_else(|| {
        json!({
            "branchId": req.branch_id,
            "warehouseId": req.warehouse_id,
            "reasonCode": req.reason_code,
            "description": req.description,
            "confirmImmediately": false,
            "syncCommandId": command_id,
            "lines": lines_val,
        })
        .to_string()
    });

    tx.execute(
        "INSERT INTO local_sync_outbox
         (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status)
         VALUES (?1, ?2, ?3, ?4, ?5, 'INV_CREATE_WASTE_DRAFT', 1, ?6, ?7, 'PENDING')",
        params![command_id, req.tenant_id, req.branch_id, req.device_id, req.actor_user_id, payload_str, now],
    )
    .map_err(|e| format!("Failed queuing waste draft outbox command: {e}"))?;

    tx.commit().map_err(|e| format!("Failed committing waste draft tx: {e}"))?;
    Ok(json!({ "id": id, "commandId": command_id, "syncState": "PENDING_SYNC" }))
}

#[tauri::command]
pub fn desktop_queue_offline_waste_draft(
    db: State<'_, DesktopDbState>,
    req: QueueOfflineWasteDraftRequest,
) -> Result<Value, String> {
    queue_offline_waste_draft_impl(&db, req)
}

pub fn list_outbox_impl(db: &DesktopDbState, tenant_id: String) -> Result<Vec<Value>, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let mut stmt = conn
        .prepare(
            "SELECT local_seq, command_id, tenant_id, branch_id, device_id, actor_user_id,
                    command_type, schema_version, payload_json, occurred_at, status,
                    retry_count, last_error, server_ack_at
             FROM local_sync_outbox
             WHERE tenant_id = ?1
             ORDER BY local_seq ASC LIMIT 200",
        )
        .map_err(|e| format!("Failed preparing outbox query: {e}"))?;
    let rows = stmt
        .query_map(params![tenant_id], |r| {
            let payload_str: String = r.get(8)?;
            let payload_val: Value = serde_json::from_str(&payload_str).unwrap_or_else(|_| json!({}));
            Ok(json!({
                "localSeq": r.get::<_, i64>(0)?,
                "commandId": r.get::<_, String>(1)?,
                "tenantId": r.get::<_, String>(2)?,
                "branchId": r.get::<_, String>(3)?,
                "deviceId": r.get::<_, String>(4)?,
                "actorUserId": r.get::<_, String>(5)?,
                "commandType": r.get::<_, String>(6)?,
                "schemaVersion": r.get::<_, i64>(7)?,
                "payload": payload_val,
                "occurredAt": r.get::<_, String>(9)?,
                "status": r.get::<_, String>(10)?,
                "retryCount": r.get::<_, i64>(11)?,
                "lastError": r.get::<_, Option<String>>(12)?,
                "serverAckAt": r.get::<_, Option<String>>(13)?,
            }))
        })
        .map_err(|e| format!("Failed reading outbox: {e}"))?;
    rows.collect::<Result<Vec<_>, _>>()
        .map_err(|e| format!("Failed collecting outbox: {e}"))
}

#[tauri::command]
pub fn desktop_list_outbox(db: State<'_, DesktopDbState>, tenant_id: String) -> Result<Vec<Value>, String> {
    list_outbox_impl(&db, tenant_id)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ResolveLocalConflictRequest {
    pub tenant_id: String,
    pub conflict_id: String,
    pub status: Option<String>,
    pub resolution_action: String,
    pub resolution_notes: Option<String>,
    pub resolved_by_user_id: Option<String>,
    pub replayed_reference_id: Option<String>,
    pub replayed_reference_number: Option<String>,
}

pub fn resolve_local_conflict_impl(
    db: &DesktopDbState,
    req: ResolveLocalConflictRequest,
) -> Result<Value, String> {
    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let tx = conn.transaction().map_err(|e| format!("Failed starting conflict resolve tx: {e}"))?;
    let now = Utc::now().to_rfc3339();
    let final_status = match req.status.as_deref() {
        Some("DISMISSED") => "DISMISSED",
        _ => if req.resolution_action == "DISMISS" { "DISMISSED" } else { "RESOLVED" },
    };
    let cmd_id: Option<String> = tx
        .query_row(
            "SELECT command_id FROM local_sync_conflicts WHERE tenant_id = ?1 AND id = ?2",
            params![req.tenant_id, req.conflict_id],
            |r| r.get(0),
        )
        .optional()
        .unwrap_or(None);

    tx.execute(
        "UPDATE local_sync_conflicts
         SET status = ?1, resolution_action = ?2, resolution_notes = ?3,
             resolved_by_user_id = ?4, resolved_at = ?5
         WHERE tenant_id = ?6 AND id = ?7",
        params![
            final_status,
            req.resolution_action,
            req.resolution_notes,
            req.resolved_by_user_id,
            now,
            req.tenant_id,
            req.conflict_id
        ],
    )
    .map_err(|e| format!("Failed updating local_sync_conflicts: {e}"))?;

    if let Some(cid) = cmd_id {
        let next_state = if req.resolution_action == "MARK_VOIDED_REFUND_REQUIRED" {
            "CONFLICT_FLAGGED"
        } else {
            "SERVER_CONFIRMED"
        };
        let confirmed_flag = if next_state == "SERVER_CONFIRMED" { 1i64 } else { 0i64 };
        let _ = tx.execute(
            "UPDATE local_sales_invoice_sync_meta
             SET sync_state = ?1, server_confirmed = ?2,
                 server_invoice_id = COALESCE(?3, server_invoice_id),
                 server_invoice_number = COALESCE(?4, server_invoice_number),
                 conflict_reason = NULL, updated_at = ?5
             WHERE tenant_id = ?6 AND outbox_command_id = ?7",
            params![next_state, confirmed_flag, req.replayed_reference_id, req.replayed_reference_number, now, req.tenant_id, cid],
        );
        let _ = tx.execute(
            "UPDATE local_inventory_movements_queue
             SET sync_state = 'SERVER_CONFIRMED', server_reference_id = COALESCE(?1, server_reference_id),
                 conflict_reason = NULL, synced_at = ?2
             WHERE tenant_id = ?3 AND outbox_command_id = ?4",
            params![req.replayed_reference_id, now, req.tenant_id, cid],
        );
        let _ = tx.execute(
            "UPDATE local_stock_transfers
             SET sync_state = 'SERVER_CONFIRMED', status = 'SERVER_CONFIRMED',
                 server_transfer_id = COALESCE(?1, server_transfer_id),
                 server_transfer_number = COALESCE(?2, server_transfer_number),
                 conflict_reason = NULL, synced_at = ?3
             WHERE tenant_id = ?4 AND outbox_command_id = ?5",
            params![req.replayed_reference_id, req.replayed_reference_number, now, req.tenant_id, cid],
        );
        let _ = tx.execute(
            "UPDATE local_waste_drafts_queue
             SET sync_state = 'SERVER_CONFIRMED',
                 server_waste_log_id = COALESCE(?1, server_waste_log_id),
                 server_waste_number = COALESCE(?2, server_waste_number),
                 conflict_reason = NULL, synced_at = ?3
             WHERE tenant_id = ?4 AND outbox_command_id = ?5",
            params![req.replayed_reference_id, req.replayed_reference_number, now, req.tenant_id, cid],
        );
    }

    tx.commit().map_err(|e| format!("Failed committing conflict resolve tx: {e}"))?;
    Ok(json!({ "resolved": true, "status": final_status }))
}

#[tauri::command]
pub fn desktop_resolve_local_conflict(
    db: State<'_, DesktopDbState>,
    req: ResolveLocalConflictRequest,
) -> Result<Value, String> {
    resolve_local_conflict_impl(&db, req)
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StoreAuthSessionRequest {
    pub refresh_token: String,
    pub user_id: Option<String>,
    pub email: Option<String>,
}

#[tauri::command]
pub fn desktop_store_auth_session(
    db: State<'_, DesktopDbState>,
    req: StoreAuthSessionRequest,
) -> Result<Value, String> {
    let session_path = auth_session_path_for(&db.app_data_dir);
    let store = default_secret_store();
    let session = ProtectedAuthSession {
        refresh_token: req.refresh_token,
        user_id: req.user_id,
        email: req.email,
        updated_at: Utc::now().to_rfc3339(),
    };
    store_refresh_session(&session_path, &session, &store)?;
    Ok(json!({ "stored": true }))
}

#[tauri::command]
pub fn desktop_has_auth_session(db: State<'_, DesktopDbState>) -> Result<Value, String> {
    let session_path = auth_session_path_for(&db.app_data_dir);
    let store = default_secret_store();
    match load_refresh_session(&session_path, &store) {
        Ok(Some(s)) => Ok(json!({
            "hasRefreshSession": true,
            "userId": s.user_id,
            "email": s.email,
            "updatedAt": s.updated_at,
        })),
        Ok(None) => Ok(json!({ "hasRefreshSession": false })),
        Err(err) => Ok(json!({
            "hasRefreshSession": false,
            "recoveryError": err,
        })),
    }
}

#[tauri::command]
pub fn desktop_clear_auth_session(db: State<'_, DesktopDbState>) -> Result<Value, String> {
    let session_path = auth_session_path_for(&db.app_data_dir);
    clear_refresh_session(&session_path)?;
    Ok(json!({ "cleared": true }))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RefreshAuthSessionRequest {
    pub api_base_url: String,
    pub legacy_refresh_token: Option<String>,
}

#[tauri::command]
pub async fn desktop_refresh_auth_session(
    db: State<'_, DesktopDbState>,
    req: RefreshAuthSessionRequest,
) -> Result<Value, String> {
    let session_path = auth_session_path_for(&db.app_data_dir);
    let store = default_secret_store();

    let mut current_session = match load_refresh_session(&session_path, &store) {
        Ok(s) => s,
        Err(err) => {
            return Ok(json!({
                "ok": false,
                "expired": true,
                "temporaryError": false,
                "error": err,
            }));
        }
    };

    // One-time seamless migration if a legacy plaintext refresh token existed in client memory
    if current_session.is_none() {
        if let Some(legacy_tok) = req
            .legacy_refresh_token
            .as_deref()
            .map(str::trim)
            .filter(|s| !s.is_empty())
        {
            let migrated = ProtectedAuthSession {
                refresh_token: legacy_tok.to_string(),
                user_id: None,
                email: None,
                updated_at: Utc::now().to_rfc3339(),
            };
            store_refresh_session(&session_path, &migrated, &store)?;
            current_session = Some(migrated);
        }
    }

    let Some(session) = current_session else {
        return Ok(json!({
            "ok": false,
            "expired": true,
            "temporaryError": false,
            "error": "No DPAPI-protected refresh session stored.",
        }));
    };

    let base = req.api_base_url.trim().trim_end_matches('/');
    if base.is_empty() {
        return Ok(json!({
            "ok": false,
            "expired": false,
            "temporaryError": true,
            "error": "API base URL is empty.",
        }));
    }

    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(35))
        .build()
        .map_err(|e| format!("HTTP client init failed: {e}"))?;

    let refresh_token_owned = Zeroizing::new(session.refresh_token);
    let url = format!("{base}/v1/auth/refresh");
    let mut attempt = 0u8;
    let resp = loop {
        attempt += 1;
        match client
            .post(&url)
            .header("content-type", "application/json")
            .json(&json!({ "refreshToken": &*refresh_token_owned }))
            .send()
            .await
        {
            Ok(r) => {
                let code = r.status().as_u16();
                if attempt == 1 && (r.status().is_server_error() || code == 429 || code == 408) {
                    tokio::time::sleep(std::time::Duration::from_millis(450)).await;
                    continue;
                }
                break r;
            }
            Err(_) if attempt == 1 => {
                tokio::time::sleep(std::time::Duration::from_millis(450)).await;
                continue;
            }
            Err(_) => {
                return Ok(json!({
                    "ok": false,
                    "expired": false,
                    "temporaryError": true,
                }));
            }
        }
    };

    let status = resp.status();
    if !status.is_success() {
        if status.as_u16() == 401 || status.as_u16() == 403 {
            let _ = clear_refresh_session(&session_path);
            return Ok(json!({
                "ok": false,
                "expired": true,
                "temporaryError": false,
                "statusCode": status.as_u16(),
            }));
        }
        return Ok(json!({
            "ok": false,
            "expired": false,
            "temporaryError": true,
            "statusCode": status.as_u16(),
        }));
    }

    let body: Value = match resp.json().await {
        Ok(v) => v,
        Err(_) => {
            return Ok(json!({
                "ok": false,
                "expired": false,
                "temporaryError": true,
            }));
        }
    };

    let Some(access_token) = body.get("token").and_then(|v| v.as_str()) else {
        return Ok(json!({
            "ok": false,
            "expired": true,
            "temporaryError": false,
        }));
    };

    if let Some(new_refresh) = body
        .get("refreshToken")
        .and_then(|v| v.as_str())
        .map(str::trim)
        .filter(|s| !s.is_empty())
    {
        let rotated = ProtectedAuthSession {
            refresh_token: new_refresh.to_string(),
            user_id: body
                .get("user")
                .and_then(|u| u.get("id"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or(session.user_id),
            email: body
                .get("user")
                .and_then(|u| u.get("email"))
                .and_then(|v| v.as_str())
                .map(|s| s.to_string())
                .or(session.email),
            updated_at: Utc::now().to_rfc3339(),
        };
        store_refresh_session(&session_path, &rotated, &store)?;
    }

    // Never return the raw refreshToken back into JS WebView storage
    Ok(json!({
        "ok": true,
        "expired": false,
        "temporaryError": false,
        "token": access_token,
        "user": body.get("user").cloned().unwrap_or(Value::Null),
        "memberships": body.get("memberships").cloned().unwrap_or(Value::Null),
    }))
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ExportEncryptedBackupRequest {
    pub tenant_id: String,
    pub branch_id: String,
    pub device_id: String,
    pub passphrase: String,
    pub client_bundle_json: Option<Value>,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ImportEncryptedBackupRequest {
    pub expected_tenant_id: Option<String>,
    pub passphrase: String,
    pub encrypted_envelope_json: String,
}

fn collect_sqlite_backup_records(
    conn: &rusqlite::Connection,
    tenant_id: &str,
    branch_id: &str,
) -> Result<Value, String> {
    let mut outbox = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status, retry_count, last_error
                 FROM local_sync_outbox WHERE tenant_id = ?1 ORDER BY local_seq ASC",
            )
            .map_err(|e| format!("Failed querying outbox for backup: {e}"))?;
        let rows = stmt
            .query_map(params![tenant_id], |r| {
                let payload_str: String = r.get(7)?;
                let payload_val: Value =
                    serde_json::from_str(&payload_str).unwrap_or_else(|_| json!({}));
                Ok(json!({
                    "commandId": r.get::<_, String>(0)?,
                    "tenantId": r.get::<_, String>(1)?,
                    "branchId": r.get::<_, String>(2)?,
                    "deviceId": r.get::<_, String>(3)?,
                    "actorUserId": r.get::<_, String>(4)?,
                    "commandType": r.get::<_, String>(5)?,
                    "schemaVersion": r.get::<_, i64>(6)?,
                    "payload": payload_val,
                    "occurredAt": r.get::<_, String>(8)?,
                    "status": r.get::<_, String>(9)?,
                    "retryCount": r.get::<_, i64>(10)?,
                    "lastError": r.get::<_, Option<String>>(11)?,
                }))
            })
            .map_err(|e| format!("Failed mapping outbox backup rows: {e}"))?;
        for row in rows {
            outbox.push(row.map_err(|e| format!("Failed scanning outbox backup row: {e}"))?);
        }
    }

    let mut movements = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT id, tenant_id, branch_id, warehouse_id, product_id, product_sku, product_name, batch_id, serial_id, entry_kind, movement_type, uom_code, input_qty_micro, qty_delta_micro, reason, notes, actor_user_id, outbox_command_id, sync_state, server_reference_id, conflict_reason, created_at
                 FROM local_inventory_movements_queue WHERE tenant_id = ?1 AND branch_id = ?2",
            )
            .map_err(|e| format!("Failed querying movements for backup: {e}"))?;
        let rows = stmt
            .query_map(params![tenant_id, branch_id], |r| {
                Ok(json!({
                    "id": r.get::<_, String>(0)?,
                    "tenantId": r.get::<_, String>(1)?,
                    "branchId": r.get::<_, String>(2)?,
                    "warehouseId": r.get::<_, String>(3)?,
                    "productId": r.get::<_, String>(4)?,
                    "productSku": r.get::<_, String>(5)?,
                    "productName": r.get::<_, String>(6)?,
                    "batchId": r.get::<_, Option<String>>(7)?,
                    "serialId": r.get::<_, Option<String>>(8)?,
                    "entryKind": r.get::<_, String>(9)?,
                    "movementType": r.get::<_, String>(10)?,
                    "uomCode": r.get::<_, String>(11)?,
                    "inputQtyMicro": r.get::<_, i64>(12)?,
                    "qtyDeltaMicro": r.get::<_, i64>(13)?,
                    "reason": r.get::<_, String>(14)?,
                    "notes": r.get::<_, Option<String>>(15)?,
                    "actorUserId": r.get::<_, String>(16)?,
                    "outboxCommandId": r.get::<_, String>(17)?,
                    "syncState": r.get::<_, String>(18)?,
                    "serverReferenceId": r.get::<_, Option<String>>(19)?,
                    "conflictReason": r.get::<_, Option<String>>(20)?,
                    "createdAt": r.get::<_, String>(21)?,
                }))
            })
            .map_err(|e| format!("Failed mapping movements backup rows: {e}"))?;
        for row in rows {
            movements.push(row.map_err(|e| format!("Failed scanning movements row: {e}"))?);
        }
    }

    Ok(json!({
        "pendingOutbox": outbox,
        "sqliteInventoryMovements": movements,
    }))
}

pub fn export_encrypted_backup_impl(
    db: &DesktopDbState,
    req: ExportEncryptedBackupRequest,
) -> Result<Value, String> {
    let conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    let schema_version: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 12) FROM nexstock_schema_migrations",
            [],
            |r| r.get(0),
        )
        .unwrap_or(CURRENT_DESKTOP_SQLITE_SCHEMA_VERSION);

    let sqlite_records = collect_sqlite_backup_records(&conn, &req.tenant_id, &req.branch_id)?;
    let mut combined = match req.client_bundle_json {
        Some(Value::Object(map)) => Value::Object(map),
        _ => json!({}),
    };
    if let Some(obj) = combined.as_object_mut() {
        obj.insert("formatVersion".to_string(), json!(2));
        obj.insert("schemaVersion".to_string(), json!(schema_version));
        obj.insert("tenantId".to_string(), json!(req.tenant_id));
        obj.insert("branchId".to_string(), json!(req.branch_id));
        obj.insert("deviceId".to_string(), json!(req.device_id));
        obj.insert("exportedAt".to_string(), json!(Utc::now().to_rfc3339()));
        obj.insert("sqliteRecords".to_string(), sqlite_records);
        obj.entry("pendingOutbox")
            .or_insert_with(|| json!([]));
        obj.entry("localInvoices").or_insert_with(|| json!([]));
        obj.entry("inventoryMovements").or_insert_with(|| json!([]));
        obj.entry("transferRequests").or_insert_with(|| json!([]));
        obj.entry("wasteDrafts").or_insert_with(|| json!([]));
        obj.entry("conflicts").or_insert_with(|| json!([]));
    }

    let plaintext_json = Zeroizing::new(
        serde_json::to_string(&combined)
            .map_err(|e| format!("Failed serializing backup bundle: {e}"))?,
    );
    let envelope = encrypt_recovery_backup_json(
        &req.passphrase,
        &req.tenant_id,
        &req.branch_id,
        &req.device_id,
        schema_version,
        &plaintext_json,
    )?;
    let envelope_json = serde_json::to_string_pretty(&envelope)
        .map_err(|e| format!("Failed serializing encrypted backup envelope: {e}"))?;

    Ok(json!({
        "formatVersion": 2,
        "encrypted": true,
        "algorithm": "AES-256-GCM",
        "kdf": "Argon2id",
        "encryptedEnvelopeJson": envelope_json,
        "metadata": envelope.metadata,
    }))
}

#[tauri::command]
pub fn desktop_export_encrypted_backup(
    db: State<'_, DesktopDbState>,
    req: ExportEncryptedBackupRequest,
) -> Result<Value, String> {
    export_encrypted_backup_impl(&db, req)
}

pub fn import_encrypted_backup_impl(
    db: &DesktopDbState,
    req: ImportEncryptedBackupRequest,
) -> Result<Value, String> {
    let envelope: EncryptedRecoveryBackupEnvelope = serde_json::from_str(&req.encrypted_envelope_json)
        .map_err(|_| "[NX_BACKUP_FORMAT_INVALID] Encrypted recovery backup file is not valid JSON.".to_string())?;

    let expected_tid = req.expected_tenant_id.as_deref().map(str::trim);
    let plaintext_json =
        decrypt_and_verify_recovery_backup(&req.passphrase, expected_tid, &envelope)?;

    let parsed: Value = serde_json::from_str(&plaintext_json)
        .map_err(|_| "[NX_BACKUP_CORRUPTED] Decrypted backup JSON is malformed.".to_string())?;
    let payload_tid = parsed
        .get("tenantId")
        .and_then(|v| v.as_str())
        .unwrap_or("");
    if payload_tid != envelope.metadata.tenant_id {
        return Err("[NX_BACKUP_TENANT_MISMATCH] Inner backup tenantId mismatches authenticated header.".to_string());
    }

    // Extract outbox commands (combining sqliteRecords.pendingOutbox and top-level pendingOutbox cleanly)
    let mut outbox_cmds: Vec<Value> = Vec::new();
    let mut seen_cmd_ids = std::collections::HashSet::new();
    for arr_opt in [
        parsed.get("pendingOutbox").and_then(|v| v.as_array()),
        parsed
            .get("sqliteRecords")
            .and_then(|s| s.get("pendingOutbox"))
            .and_then(|v| v.as_array()),
    ] {
        if let Some(arr) = arr_opt {
            for item in arr {
                if let Some(cid) = item.get("commandId").and_then(|v| v.as_str()) {
                    if seen_cmd_ids.insert(cid.to_string()) {
                        outbox_cmds.push(item.clone());
                    }
                }
            }
        }
    }

    // 7-8. Stage into isolated temporary encrypted SQLCipher DB first and verify integrity before touching live DB
    let stage_dir = std::env::temp_dir().join(format!("nexstock-restore-stage-{}", Uuid::new_v4()));
    std::fs::create_dir_all(&stage_dir)
        .map_err(|e| format!("Failed creating restore staging dir: {e}"))?;
    let stage_db_path = stage_dir.join("nexstock-offline.sqlite3");
    let stage_res = crate::db::open_and_migrate(stage_db_path.clone());
    let stage_state = match stage_res {
        Ok(s) => s,
        Err(err) => {
            let _ = std::fs::remove_dir_all(&stage_dir);
            return Err(format!("[NX_BACKUP_STAGE_FAILED] {err}"));
        }
    };

    let stage_write_res: Result<i64, String> = (|| {
        {
            let mut sconn = stage_state.conn.lock().map_err(|_| "Stage DB lock poisoned".to_string())?;
            let stx = sconn
                .transaction()
                .map_err(|e| format!("Stage DB tx failed: {e}"))?;
            for cmd in &outbox_cmds {
                let cid = cmd.get("commandId").and_then(|v| v.as_str()).unwrap_or("");
                let tid = cmd.get("tenantId").and_then(|v| v.as_str()).unwrap_or(payload_tid);
                let bid = cmd.get("branchId").and_then(|v| v.as_str()).unwrap_or(&envelope.metadata.branch_id);
                let did = cmd.get("deviceId").and_then(|v| v.as_str()).unwrap_or(&envelope.metadata.device_id);
                let uid = cmd.get("actorUserId").and_then(|v| v.as_str()).unwrap_or("");
                let ctype = cmd.get("commandType").and_then(|v| v.as_str()).unwrap_or("");
                let sver = cmd.get("schemaVersion").and_then(|v| v.as_i64()).unwrap_or(1);
                let payload_s = serde_json::to_string(&cmd.get("payload").cloned().unwrap_or_else(|| json!({}))).unwrap_or_else(|_| "{}".to_string());
                let occ = cmd.get("occurredAt").and_then(|v| v.as_str()).unwrap_or("2026-01-01T00:00:00Z");
                let st = match cmd.get("status").and_then(|v| v.as_str()).unwrap_or("PENDING") {
                    "IN_FLIGHT" => "PENDING",
                    other => other,
                };
                if cid.is_empty() || ctype.is_empty() {
                    return Err("[NX_BACKUP_STAGE_INVALID] Restored outbox command missing commandId or commandType.".to_string());
                }
                stx.execute(
                    "INSERT OR IGNORE INTO local_sync_outbox (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
                    params![cid, tid, bid, did, uid, ctype, sver, payload_s, occ, st],
                )
                .map_err(|e| format!("Stage outbox insert failed: {e}"))?;
            }
            stx.commit().map_err(|e| format!("Stage tx commit failed: {e}"))?;
        }
        drop(stage_state);
        let stage_key = load_existing_db_key(&db_key_path_for(&stage_db_path)?, &default_secret_store())?;
        verify_isolated_staging_sqlite_snapshot(&stage_db_path, expected_tid, &stage_key)
    })();

    let _ = std::fs::remove_dir_all(&stage_dir);
    stage_write_res?;

    // 9. Preserve live encrypted DB snapshot BEFORE applying restore into active DB
    let backup_dir = db.app_data_dir.join("migration-backups");
    let _ = std::fs::create_dir_all(&backup_dir);
    let pre_restore_backup = backup_dir.join(format!(
        "nexstock-offline.pre-restore-{}.sqlite3.bak",
        Utc::now().timestamp()
    ));

    let mut conn = db.conn.lock().map_err(|_| "DB lock poisoned".to_string())?;
    if !pre_restore_backup.exists() {
        let bak_lit = pre_restore_backup.to_string_lossy().replace('\'', "''");
        conn.execute_batch(&format!("PRAGMA wal_checkpoint(TRUNCATE); VACUUM INTO '{bak_lit}';"))
            .map_err(|e| format!("[NX_BACKUP_PRE_SNAPSHOT_FAILED] Failed creating pre-restore safety snapshot: {e}"))?;
    }

    let tx = conn
        .transaction()
        .map_err(|e| format!("Failed starting restore tx: {e}"))?;
    let mut restored_outbox_count = 0_i64;
    let mut skipped_duplicates_count = 0_i64;

    for cmd in &outbox_cmds {
        let cid = cmd.get("commandId").and_then(|v| v.as_str()).unwrap_or("");
        let exists: Option<String> = tx
            .query_row(
                "SELECT command_id FROM local_sync_outbox WHERE command_id = ?1",
                params![cid],
                |r| r.get(0),
            )
            .optional()
            .unwrap_or(None);
        if exists.is_some() {
            skipped_duplicates_count += 1;
            continue;
        }
        let tid = cmd.get("tenantId").and_then(|v| v.as_str()).unwrap_or(payload_tid);
        let bid = cmd.get("branchId").and_then(|v| v.as_str()).unwrap_or(&envelope.metadata.branch_id);
        let did = cmd.get("deviceId").and_then(|v| v.as_str()).unwrap_or(&envelope.metadata.device_id);
        let uid = cmd.get("actorUserId").and_then(|v| v.as_str()).unwrap_or("");
        let ctype = cmd.get("commandType").and_then(|v| v.as_str()).unwrap_or("");
        let sver = cmd.get("schemaVersion").and_then(|v| v.as_i64()).unwrap_or(1);
        let payload_s = serde_json::to_string(&cmd.get("payload").cloned().unwrap_or_else(|| json!({}))).unwrap_or_else(|_| "{}".to_string());
        let occ = cmd.get("occurredAt").and_then(|v| v.as_str()).unwrap_or("2026-01-01T00:00:00Z");
        let st = match cmd.get("status").and_then(|v| v.as_str()).unwrap_or("PENDING") {
            "IN_FLIGHT" => "PENDING",
            other => other,
        };
        tx.execute(
            "INSERT INTO local_sync_outbox (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
            params![cid, tid, bid, did, uid, ctype, sver, payload_s, occ, st],
        )
        .map_err(|e| format!("Failed restoring outbox command {cid}: {e}"))?;
        restored_outbox_count += 1;
    }

    tx.commit()
        .map_err(|e| format!("Failed committing restore tx: {e}"))?;

    Ok(json!({
        "restored": true,
        "stagingIntegrityOk": true,
        "preRestoreBackupPath": pre_restore_backup.to_string_lossy(),
        "restoredOutboxCount": restored_outbox_count,
        "skippedDuplicatesCount": skipped_duplicates_count,
        "decryptedBundle": parsed,
    }))
}

#[tauri::command]
pub fn desktop_import_encrypted_backup(
    db: State<'_, DesktopDbState>,
    req: ImportEncryptedBackupRequest,
) -> Result<Value, String> {
    import_encrypted_backup_impl(&db, req)
}

pub fn validate_safe_external_url(raw: &str) -> Result<String, String> {
    if raw.chars().any(|c| c.is_control()) {
        return Err("External URL contains invalid control characters.".to_string());
    }
    let trimmed = raw.trim();
    if trimmed.is_empty() || trimmed.len() > 2048 {
        return Err("External URL must be between 1 and 2048 characters.".to_string());
    }
    let lower = trimmed.to_ascii_lowercase();
    let allowed = lower.starts_with("https://")
        || lower.starts_with("http://")
        || (lower.starts_with("mailto:") && trimmed.len() > 7);
    if !allowed {
        return Err("Only https://, http://, and mailto: URLs are permitted.".to_string());
    }
    Ok(trimmed.to_string())
}

#[tauri::command]
pub fn desktop_open_external_url(url: String) -> Result<(), String> {
    let safe_url = validate_safe_external_url(&url)?;
    #[cfg(target_os = "windows")]
    {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::UI::Shell::ShellExecuteW;
        use windows_sys::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let op: Vec<u16> = "open\0".encode_utf16().collect();
        let mut target: Vec<u16> = safe_url.encode_utf16().collect();
        target.push(0);
        let rc = unsafe { ShellExecuteW(null_mut(), op.as_ptr(), target.as_ptr(), null(), null(), SW_SHOWNORMAL) };
        if (rc as isize) <= 32 {
            return Err(format!("Failed opening external URL (ShellExecuteW code {}).", rc as isize));
        }
        return Ok(());
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = safe_url;
        Err("External URL opener is only implemented on Windows desktop.".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::db::open_and_migrate;

    fn empty_snapshot(tenant_id: &str) -> SaveSyncSnapshotRequest {
        SaveSyncSnapshotRequest {
            tenant_id: tenant_id.to_string(),
            branch_id: Some("br-1".to_string()),
            warehouse_id: Some("wh-1".to_string()),
            device_id: Some("dev-1".to_string()),
            currency_code: Some("LKR".to_string()),
            synced_at: None,
            clear_pending_deltas: Some(false),
            branding: None,
            policies: None,
            global_prices: None,
            products: None,
            branch_overrides: None,
            batches: None,
            categories: None,
            barcodes: None,
            unit_conversions: None,
            intake_lots: None,
            tax_groups: None,
            tax_rates: None,
            customers: None,
            branches: None,
            warehouses: None,
            registers: None,
            balances: None,
            serials: None,
            device_authorization: None,
            subscription_state: None,
        }
    }

    #[test]
    fn fixed_point_decimal_round_trip() {
        assert_eq!(parse_decimal_to_scaled_i64("1250.50", 4), 12_505_000);
        assert_eq!(parse_decimal_to_scaled_i64("-3.250000", 6), -3_250_000);
        assert_eq!(parse_decimal_to_scaled_i64("", 4), 0);
        assert_eq!(format_scaled_i64(12_505_000, 4), "1250.5000");
        assert_eq!(format_scaled_i64(-3_250_000, 6), "-3.250000");
    }

    #[test]
    fn snapshot_offline_sale_idempotency_and_outbox_recovery_work_end_to_end() {
        let dir = std::env::temp_dir().join(format!("nexstock-cmd-test-{}", Uuid::new_v4()));
        let db = open_and_migrate(dir.join("test.sqlite3")).expect("db opens");

        let mut snap = empty_snapshot("t-1");
        snap.products = Some(vec![json!({
            "id": "prod-1",
            "sku": "SKU-001",
            "name": "Rice 5kg",
            "baseUom": "PCS",
            "sellingPrice": "1250.0000",
            "purchaseCost": "900.0000",
            "trackInventory": true
        })]);
        snap.balances = Some(vec![json!({
            "warehouseId": "wh-1",
            "productId": "prod-1",
            "qtyOnHand": "10.000000",
            "qtyReserved": "0.000000"
        })]);

        let saved = save_sync_snapshot_impl(&db, snap).expect("snapshot saves");
        assert_eq!(saved["savedProducts"], 1);
        assert_eq!(saved["savedBalances"], 1);

        let blocked = queue_offline_sale_impl(
            &db,
            QueueOfflineSaleRequest {
                invoice_id: None,
                command_id: None,
                invoice_number: None,
                idempotency_key: Some("idem-card".to_string()),
                tenant_id: "t-1".to_string(),
                branch_id: "br-1".to_string(),
                warehouse_id: "wh-1".to_string(),
                register_id: "reg-1".to_string(),
                shift_id: "sh-1".to_string(),
                cashier_user_id: "usr-1".to_string(),
                device_id: "dev-1".to_string(),
                currency_code: "LKR".to_string(),
                subtotal_amount: Some("1250.0000".to_string()),
                discount_amount: Some("0.0000".to_string()),
                tax_amount: Some("0.0000".to_string()),
                grand_total: "1250.0000".to_string(),
                change_given: Some("0.0000".to_string()),
                payment_method: "CARD".to_string(),
                tendered_amount: "1250.0000".to_string(),
                customer_id: None,
                customer_name: None,
                notes: None,
                lines: vec![],
            },
        );
        assert!(blocked.is_err());

        let cash_sale = queue_offline_sale_impl(
            &db,
            QueueOfflineSaleRequest {
                invoice_id: Some("inv-1".to_string()),
                command_id: Some("cmd-1".to_string()),
                invoice_number: Some("OFF-1001".to_string()),
                idempotency_key: Some("idem-cash-1".to_string()),
                tenant_id: "t-1".to_string(),
                branch_id: "br-1".to_string(),
                warehouse_id: "wh-1".to_string(),
                register_id: "reg-1".to_string(),
                shift_id: "sh-1".to_string(),
                cashier_user_id: "usr-1".to_string(),
                device_id: "dev-1".to_string(),
                currency_code: "LKR".to_string(),
                subtotal_amount: Some("2500.0000".to_string()),
                discount_amount: Some("0.0000".to_string()),
                tax_amount: Some("0.0000".to_string()),
                grand_total: "2500.0000".to_string(),
                change_given: Some("0.0000".to_string()),
                payment_method: "CASH".to_string(),
                tendered_amount: "2500.0000".to_string(),
                customer_id: None,
                customer_name: None,
                notes: None,
                lines: vec![OfflineSaleLineInput {
                    line_id: Some("line-1".to_string()),
                    product_id: "prod-1".to_string(),
                    sku: "SKU-001".to_string(),
                    product_name: "Rice 5kg".to_string(),
                    batch_id: None,
                    serial_id: None,
                    stock_intake_lot_id: None,
                    uom_code: "PCS".to_string(),
                    quantity: "2.000000".to_string(),
                    normalized_base_qty: Some("2.000000".to_string()),
                    conversion_factor_to_base: Some("1.000000".to_string()),
                    unit_price: "1250.0000".to_string(),
                    unit_cost_snapshot: "900.0000".to_string(),
                    discount_amount: Some("0.0000".to_string()),
                    tax_amount: Some("0.0000".to_string()),
                    line_total: "2500.0000".to_string(),
                    entry_source: "SKU".to_string(),
                    scanned_barcode: None,
                }],
            },
        )
        .expect("cash sale queues");
        assert_eq!(cash_sale.invoice_id, "inv-1");

        // Duplicate idempotency_key returns existing invoice without double-decrement
        let duplicate = queue_offline_sale_impl(
            &db,
            QueueOfflineSaleRequest {
                invoice_id: Some("inv-2".to_string()),
                command_id: Some("cmd-2".to_string()),
                invoice_number: Some("OFF-1002".to_string()),
                idempotency_key: Some("idem-cash-1".to_string()),
                tenant_id: "t-1".to_string(),
                branch_id: "br-1".to_string(),
                warehouse_id: "wh-1".to_string(),
                register_id: "reg-1".to_string(),
                shift_id: "sh-1".to_string(),
                cashier_user_id: "usr-1".to_string(),
                device_id: "dev-1".to_string(),
                currency_code: "LKR".to_string(),
                subtotal_amount: Some("2500.0000".to_string()),
                discount_amount: Some("0.0000".to_string()),
                tax_amount: Some("0.0000".to_string()),
                grand_total: "2500.0000".to_string(),
                change_given: Some("0.0000".to_string()),
                payment_method: "CASH".to_string(),
                tendered_amount: "2500.0000".to_string(),
                customer_id: None,
                customer_name: None,
                notes: None,
                lines: vec![],
            },
        )
        .expect("duplicate idempotency resolves cleanly");
        assert_eq!(duplicate.invoice_id, "inv-1");

        // Verify snapshot refresh with clear_pending_deltas=false preserves local -2 delta
        let mut refresh_snap = empty_snapshot("t-1");
        refresh_snap.clear_pending_deltas = Some(false);
        refresh_snap.balances = Some(vec![json!({
            "warehouseId": "wh-1",
            "productId": "prod-1",
            "qtyOnHand": "15.000000",
            "qtyReserved": "0.000000"
        })]);
        save_sync_snapshot_impl(&db, refresh_snap).expect("incremental refresh preserves delta");

        {
            let conn = db.conn.lock().unwrap();
            let (server_qty, pending_delta): (i64, i64) = conn
                .query_row(
                    "SELECT server_qty_on_hand_micro, local_pending_qty_delta_micro FROM local_inventory_balances WHERE warehouse_id = 'wh-1' AND variant_id = 'prod-1'",
                    [],
                    |r| Ok((r.get(0)?, r.get(1)?)),
                )
                .unwrap();
            assert_eq!(server_qty, 15_000_000);
            assert_eq!(pending_delta, -2_000_000);

            conn.execute(
                "UPDATE local_sync_outbox SET status = 'IN_FLIGHT' WHERE command_id = 'cmd-1'",
                [],
            )
            .unwrap();
        }

        let recovered = recover_in_flight_outbox_impl(&db, "t-1".to_string()).expect("recover");
        assert_eq!(recovered["recoveredCount"], 1);

        {
            let mut conn = db.conn.lock().unwrap();
            let tx = conn.transaction().unwrap();
            let lookup = std::collections::HashMap::new();
            let (applied, _, _, _, _) = apply_sync_receipts_in_tx(
                &tx,
                "t-1",
                Some("br-1"),
                "dev-1",
                &[json!({
                    "commandId": "cmd-1",
                    "status": "APPLIED",
                    "serverReferenceId": "srv-inv-1",
                    "serverReferenceNumber": "INV-9001"
                })],
                &lookup,
            )
            .expect("receipts apply");
            assert_eq!(applied, 1);
            tx.commit().unwrap();
        }

        let status = get_status_impl(&db).expect("status query");
        assert_eq!(status.schema_version, 12);
        assert_eq!(status.pending_outbox_count, 0);
        assert_eq!(status.cached_products_count, 1);

        let integrity = check_integrity_impl(&db).expect("integrity");
        assert_eq!(integrity["ok"], true);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn preserves_batch_and_intake_pending_deductions_and_revoked_security_state() {
        let dir = std::env::temp_dir().join(format!("nexstock-snap-int-{}", Uuid::new_v4()));
        let db = open_and_migrate(dir.join("test.sqlite3")).expect("db opens");

        let mut init_snap = empty_snapshot("t-1");
        init_snap.products = Some(vec![json!({
            "id": "prod-1",
            "sku": "SKU-001",
            "name": "Cooking Oil",
            "baseUom": "PCS",
            "sellingPrice": "800.0000",
            "purchaseCost": "600.0000"
        })]);
        init_snap.branches = Some(vec![json!({ "id": "br-1", "name": "Main" })]);
        init_snap.warehouses = Some(vec![json!({ "id": "wh-1", "branchId": "br-1", "name": "WH-1" })]);
        init_snap.batches = Some(vec![json!({
            "id": "bat-1",
            "productId": "prod-1",
            "warehouseId": "wh-1",
            "batchNumber": "B-101",
            "availableQuantity": "10.000000",
            "currentQuantity": "10.000000",
            "sellingPrice": "820.0000"
        })]);
        init_snap.intake_lots = Some(vec![json!({
            "id": "lot-1",
            "branchId": "br-1",
            "warehouseId": "wh-1",
            "productId": "prod-1",
            "batchId": "bat-1",
            "intakeCode": "INT-001",
            "baseQtyReceived": "10.000000",
            "baseQtyRemaining": "10.000000"
        })]);
        init_snap.subscription_state = Some(json!({
            "status": "ACTIVE",
            "planCode": "SCALE",
            "isReadOnly": false,
            "offlineEntitled": true,
            "features": { "desktopOfflinePos": true }
        }));
        save_sync_snapshot_impl(&db, init_snap).expect("initial snapshot");

        // Queue offline cash sale consuming 3 units from bat-1 + lot-1
        queue_offline_sale_impl(
            &db,
            QueueOfflineSaleRequest {
                invoice_id: Some("inv-b1".to_string()),
                command_id: Some("cmd-b1".to_string()),
                invoice_number: Some("OFF-B1".to_string()),
                idempotency_key: Some("idem-b1".to_string()),
                tenant_id: "t-1".to_string(),
                branch_id: "br-1".to_string(),
                warehouse_id: "wh-1".to_string(),
                register_id: "reg-1".to_string(),
                shift_id: "sh-1".to_string(),
                cashier_user_id: "usr-1".to_string(),
                device_id: "dev-1".to_string(),
                currency_code: "LKR".to_string(),
                subtotal_amount: Some("2460.0000".to_string()),
                discount_amount: Some("0.0000".to_string()),
                tax_amount: Some("0.0000".to_string()),
                grand_total: "2460.0000".to_string(),
                change_given: Some("0.0000".to_string()),
                payment_method: "CASH".to_string(),
                tendered_amount: "2460.0000".to_string(),
                customer_id: None,
                customer_name: None,
                notes: None,
                lines: vec![OfflineSaleLineInput {
                    line_id: Some("line-b1".to_string()),
                    product_id: "prod-1".to_string(),
                    sku: "SKU-001".to_string(),
                    product_name: "Cooking Oil".to_string(),
                    batch_id: Some("bat-1".to_string()),
                    serial_id: None,
                    stock_intake_lot_id: Some("lot-1".to_string()),
                    uom_code: "PCS".to_string(),
                    quantity: "3.000000".to_string(),
                    normalized_base_qty: Some("3.000000".to_string()),
                    conversion_factor_to_base: Some("1.000000".to_string()),
                    unit_price: "820.0000".to_string(),
                    unit_cost_snapshot: "600.0000".to_string(),
                    discount_amount: Some("0.0000".to_string()),
                    tax_amount: Some("0.0000".to_string()),
                    line_total: "2460.0000".to_string(),
                    entry_source: "BARCODE".to_string(),
                    scanned_barcode: Some("NB-B1".to_string()),
                }],
            },
        )
        .expect("sale queues cleanly");

        // Incremental snapshot refresh with clear_pending_deltas=false (server says 12 units)
        let mut inc_snap = empty_snapshot("t-1");
        inc_snap.clear_pending_deltas = Some(false);
        inc_snap.batches = Some(vec![json!({
            "id": "bat-1",
            "productId": "prod-1",
            "warehouseId": "wh-1",
            "batchNumber": "B-101",
            "availableQuantity": "12.000000",
            "currentQuantity": "12.000000"
        })]);
        inc_snap.intake_lots = Some(vec![json!({
            "id": "lot-1",
            "branchId": "br-1",
            "warehouseId": "wh-1",
            "productId": "prod-1",
            "batchId": "bat-1",
            "intakeCode": "INT-001",
            "baseQtyReceived": "12.000000",
            "baseQtyRemaining": "12.000000"
        })]);
        save_sync_snapshot_impl(&db, inc_snap).expect("incremental refresh");

        {
            let conn = db.conn.lock().unwrap();
            let bat_avail: String = conn
                .query_row("SELECT available_quantity FROM local_batch_pricing_profiles WHERE batch_id = 'bat-1'", [], |r| r.get(0))
                .unwrap();
            let lot_rem: String = conn
                .query_row("SELECT base_qty_remaining FROM local_stock_intake_lots WHERE id = 'lot-1'", [], |r| r.get(0))
                .unwrap();
            assert_eq!(bat_avail, "9.000000");
            assert_eq!(lot_rem, "9.000000");
        }

        // Revoked device security state must not be overwritten back to ACTIVE on receipt apply
        set_device_security_state_impl(
            &db,
            "t-1".to_string(),
            "dev-1".to_string(),
            "REVOKED".to_string(),
            Some("Device compromised".to_string()),
        )
        .expect("set revoked");
        {
            let mut conn = db.conn.lock().unwrap();
            let tx = conn.transaction().unwrap();
            let lookup = std::collections::HashMap::new();
            apply_sync_receipts_in_tx(&tx, "t-1", Some("br-1"), "dev-1", &[], &lookup).unwrap();
            tx.commit().unwrap();
            let status: String = conn
                .query_row("SELECT status FROM local_device_security_state WHERE singleton_id = 1", [], |r| r.get(0))
                .unwrap();
            assert_eq!(status, "REVOKED");
        }

        // Verify clear_draft_cart_impl deletes SQLite draft
        {
            let conn = db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO local_pos_draft_carts (id, tenant_id, branch_id, user_id, cart_lines_json, updated_at) VALUES ('d1','t-1','br-1','usr-1','[]',datetime('now'))",
                [],
            ).unwrap();
        }
        let cleared = clear_draft_cart_impl(&db, "t-1".into(), "br-1".into(), "usr-1".into()).unwrap();
        assert_eq!(cleared["cleared"], true);

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn offline_inventory_workflows_recovery_conflicts_and_security_enforcement() {
        let dir = std::env::temp_dir().join(format!("nexstock-inv-sec-{}", Uuid::new_v4()));
        let db = open_and_migrate(dir.join("test.sqlite3")).expect("db opens");

        let mut snap = empty_snapshot("t-sec");
        snap.products = Some(vec![json!({
            "id": "p-1",
            "sku": "SKU-SEC",
            "name": "Sugar 1kg",
            "baseUom": "PCS",
            "sellingPrice": "350.0000"
        })]);
        snap.balances = Some(vec![json!({
            "warehouseId": "wh-1",
            "productId": "p-1",
            "qtyOnHand": "20.000000",
            "qtyReserved": "0.000000"
        })]);
        snap.device_authorization = Some(json!({
            "actorUserId": "u-1",
            "offlineAuthExpiresAt": (Utc::now() + Duration::hours(12)).to_rfc3339(),
            "roleCodes": ["MANAGER"],
            "permissions": ["pos:sale:create", "inv:movement:post", "inv:waste:create"]
        }));
        snap.subscription_state = Some(json!({
            "status": "ACTIVE",
            "planCode": "SCALE",
            "isReadOnly": false,
            "offlineEntitled": true,
            "features": { "desktopOfflinePos": true, "stockTransfers": true }
        }));
        save_sync_snapshot_impl(&db, snap).expect("snapshot hydrates");

        // 1. Offline movement adjustment
        let mov = queue_offline_movement_impl(
            &db,
            QueueOfflineMovementRequest {
                id: Some("mov-1".to_string()),
                command_id: Some("cmd-mov-1".to_string()),
                tenant_id: "t-sec".to_string(),
                branch_id: "br-1".to_string(),
                warehouse_id: "wh-1".to_string(),
                device_id: "dev-1".to_string(),
                actor_user_id: "u-1".to_string(),
                product_id: "p-1".to_string(),
                product_sku: Some("SKU-SEC".to_string()),
                product_name: Some("Sugar 1kg".to_string()),
                batch_id: None,
                serial_id: None,
                entry_kind: Some("ADJUSTMENT".to_string()),
                movement_type: "ADJUSTMENT_NEGATIVE".to_string(),
                uom_code: Some("PCS".to_string()),
                input_qty: "2.000000".to_string(),
                qty_delta: "-2.000000".to_string(),
                reason: "Damaged pack".to_string(),
                notes: None,
                payload_json: None,
            },
        )
        .expect("movement queues");
        assert_eq!(mov["syncState"], "PENDING_SYNC");

        // 2. Offline transfer request (cross-branch required)
        let same_br = queue_offline_transfer_impl(
            &db,
            QueueOfflineTransferRequest {
                id: None,
                command_id: None,
                tenant_id: "t-sec".to_string(),
                source_branch_id: "br-1".to_string(),
                source_warehouse_id: "wh-1".to_string(),
                destination_branch_id: "br-1".to_string(),
                destination_warehouse_id: None,
                device_id: "dev-1".to_string(),
                actor_user_id: "u-1".to_string(),
                notes: None,
                lines_json: "[]".to_string(),
                payload_json: None,
            },
        );
        assert!(same_br.is_err());

        queue_offline_transfer_impl(
            &db,
            QueueOfflineTransferRequest {
                id: Some("trf-1".to_string()),
                command_id: Some("cmd-trf-1".to_string()),
                tenant_id: "t-sec".to_string(),
                source_branch_id: "br-1".to_string(),
                source_warehouse_id: "wh-1".to_string(),
                destination_branch_id: "br-2".to_string(),
                destination_warehouse_id: Some("wh-2".to_string()),
                device_id: "dev-1".to_string(),
                actor_user_id: "u-1".to_string(),
                notes: Some("Branch restock".to_string()),
                lines_json: json!([{ "productId": "p-1", "quantity": "3.000000" }]).to_string(),
                payload_json: None,
            },
        )
        .expect("transfer queues");

        // 3. Offline waste draft (does not alter stock balance)
        queue_offline_waste_draft_impl(
            &db,
            QueueOfflineWasteDraftRequest {
                id: Some("wst-1".to_string()),
                command_id: Some("cmd-wst-1".to_string()),
                tenant_id: "t-sec".to_string(),
                branch_id: "br-1".to_string(),
                warehouse_id: "wh-1".to_string(),
                device_id: "dev-1".to_string(),
                actor_user_id: "u-1".to_string(),
                reason_code: "EXPIRED".to_string(),
                description: Some("Expired packet".to_string()),
                lines_json: json!([{ "productId": "p-1", "wasteQty": "1.000000" }]).to_string(),
                payload_json: None,
            },
        )
        .expect("waste draft queues");

        {
            let conn = db.conn.lock().unwrap();
            let pending_delta: i64 = conn
                .query_row(
                    "SELECT local_pending_qty_delta_micro FROM local_inventory_balances WHERE warehouse_id = 'wh-1' AND variant_id = 'p-1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            // Only movement (-2) mutated local pending stock delta; transfer & waste draft did not
            assert_eq!(pending_delta, -2_000_000);

            // Simulate interrupted mid-sync crash across all three tables
            conn.execute_batch(
                "UPDATE local_sync_outbox SET status = 'IN_FLIGHT' WHERE tenant_id = 't-sec';
                 UPDATE local_inventory_movements_queue SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = 't-sec';
                 UPDATE local_stock_transfers SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = 't-sec';
                 UPDATE local_waste_drafts_queue SET sync_state = 'SYNC_IN_FLIGHT' WHERE tenant_id = 't-sec';"
            ).unwrap();
        }

        let rec = recover_in_flight_outbox_impl(&db, "t-sec".to_string()).expect("recover");
        assert_eq!(rec["recoveredCount"], 3);

        let outbox = list_outbox_impl(&db, "t-sec".to_string()).expect("list outbox");
        assert_eq!(outbox.len(), 3);
        assert!(outbox.iter().all(|o| o["status"] == "PENDING"));

        // 4. Verify conflict quarantine on waste draft & conflict resolution
        {
            let mut conn = db.conn.lock().unwrap();
            let tx = conn.transaction().unwrap();
            let lookup = std::collections::HashMap::new();
            let (_, _, _, q, _) = apply_sync_receipts_in_tx(
                &tx,
                "t-sec",
                Some("br-1"),
                "dev-1",
                &[json!({
                    "commandId": "cmd-wst-1",
                    "conflictId": "conf-wst-1",
                    "status": "QUARANTINED",
                    "conflictCode": "INSUFFICIENT_STOCK_CONFLICT",
                    "errorMessage": "Server stock insufficient"
                })],
                &lookup,
            )
            .unwrap();
            assert_eq!(q, 1);
            tx.commit().unwrap();
        }

        resolve_local_conflict_impl(
            &db,
            ResolveLocalConflictRequest {
                tenant_id: "t-sec".to_string(),
                conflict_id: "conf-wst-1".to_string(),
                status: Some("RESOLVED".to_string()),
                resolution_action: "RETRY_REPLAY".to_string(),
                resolution_notes: Some("Replayed after count".to_string()),
                resolved_by_user_id: Some("u-1".to_string()),
                replayed_reference_id: Some("srv-wst-1".to_string()),
                replayed_reference_number: Some("WST-900".to_string()),
            },
        )
        .expect("conflict resolves");

        {
            let conn = db.conn.lock().unwrap();
            let wst_state: String = conn
                .query_row("SELECT sync_state FROM local_waste_drafts_queue WHERE id = 'wst-1'", [], |r| r.get(0))
                .unwrap();
            assert_eq!(wst_state, "SERVER_CONFIRMED");

            // 5. Security enforcement checks: READ_ONLY -> DESKTOP FEATURE GATING -> EXPIRED -> REVOKED
            conn.execute(
                "UPDATE local_subscription_entitlement SET snapshot_json = ?1 WHERE tenant_id = 't-sec'",
                params![json!({"status":"READ_ONLY","planCode":"SCALE","isReadOnly":true,"offlineEntitled":true,"features":{"desktopOfflinePos":true}}).to_string()],
            ).unwrap();
            let err_ro = assert_desktop_offline_security(&conn, "t-sec", true).unwrap_err();
            assert!(err_ro.contains("OFFLINE_SUBSCRIPTION_READ_ONLY"));

            conn.execute(
                "UPDATE local_subscription_entitlement SET snapshot_json = ?1 WHERE tenant_id = 't-sec'",
                params![json!({"status":"ACTIVE","planCode":"GROWTH","isReadOnly":false,"offlineEntitled":true,"features":{"desktopOfflinePos":false}}).to_string()],
            ).unwrap();
            let err_plan = assert_desktop_offline_security(&conn, "t-sec", true).unwrap_err();
            assert!(err_plan.contains("OFFLINE_SUBSCRIPTION_NOT_ENTITLED"));

            conn.execute(
                "UPDATE local_subscription_entitlement SET snapshot_json = ?1 WHERE tenant_id = 't-sec'",
                params![json!({"status":"ACTIVE","planCode":"SCALE","isReadOnly":false,"offlineEntitled":true,"features":{"desktopOfflinePos":true}}).to_string()],
            ).unwrap();
            conn.execute(
                "UPDATE local_device_permissions SET offline_auth_expires_at = ?1 WHERE tenant_id = 't-sec'",
                params![(Utc::now() - Duration::hours(1)).to_rfc3339()],
            ).unwrap();
            let err_exp = assert_desktop_offline_security(&conn, "t-sec", true).unwrap_err();
            assert!(err_exp.contains("OFFLINE_AUTH_EXPIRED"));

            conn.execute(
                "UPDATE local_device_permissions SET offline_auth_expires_at = ?1 WHERE tenant_id = 't-sec'",
                params![(Utc::now() + Duration::hours(12)).to_rfc3339()],
            ).unwrap();
            drop(conn);
        }

        set_device_security_state_impl(
            &db,
            "t-sec".to_string(),
            "dev-1".to_string(),
            "REVOKED".to_string(),
            Some("Revoked by admin".to_string()),
        )
        .unwrap();
        {
            let conn = db.conn.lock().unwrap();
            let err_rev = assert_desktop_offline_security(&conn, "t-sec", true).unwrap_err();
            assert!(err_rev.contains("OFFLINE_DEVICE_REVOKED"));
        }

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn dpapi_auth_session_and_encrypted_backup_roundtrip_work_securely() {
        let dir = std::env::temp_dir().join(format!("nexstock-sec-cmd-{}", uuid::Uuid::new_v4()));
        let db_path = dir.join("nexstock-offline.sqlite3");
        let db = open_and_migrate(db_path).expect("sqlcipher db opens");

        // 1. DPAPI auth session protection & zero secret exposure in status
        let session_path = auth_session_path_for(&db.app_data_dir);
        let store = default_secret_store();
        store_refresh_session(
            &session_path,
            &ProtectedAuthSession {
                refresh_token: "rt_super_secret_token_value_123".to_string(),
                user_id: Some("usr-s5".to_string()),
                email: Some("owner@stage55.test".to_string()),
                updated_at: Utc::now().to_rfc3339(),
            },
            &store,
        )
        .expect("stores DPAPI session");

        let raw_dpapi_bytes = std::fs::read(&session_path).unwrap();
        assert!(
            !String::from_utf8_lossy(&raw_dpapi_bytes).contains("rt_super_secret_token_value_123"),
            "DPAPI blob on disk must never contain plaintext refresh token"
        );
        let status = get_status_impl(&db).unwrap();
        assert!(status.sqlcipher_active);
        assert!(status.has_protected_refresh_session);
        let status_json = serde_json::to_string(&status).unwrap();
        assert!(!status_json.contains("rt_super_secret_token_value_123"));

        let loaded = load_refresh_session(&session_path, &store).unwrap().unwrap();
        assert_eq!(loaded.refresh_token, "rt_super_secret_token_value_123");
        clear_refresh_session(&session_path).unwrap();
        assert!(load_refresh_session(&session_path, &store).unwrap().is_none());

        // 2. Seed SQLite outbox row, export AES-256-GCM + Argon2id encrypted backup, reject wrong password/tamper/tenant, then restore
        {
            let conn = db.conn.lock().unwrap();
            conn.execute(
                "INSERT INTO local_sync_outbox (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status) VALUES ('cmd-bk-1', 'ten-bk', 'br-1', 'dev-1', 'usr-1', 'POS_RECORD_SALE', 1, '{\"grandTotal\":\"75.00\"}', '2026-12-03T11:00:00Z', 'PENDING')",
                [],
            )
            .unwrap();
        }

        let exported = export_encrypted_backup_impl(
            &db,
            ExportEncryptedBackupRequest {
                tenant_id: "ten-bk".to_string(),
                branch_id: "br-1".to_string(),
                device_id: "dev-1".to_string(),
                passphrase: "StrongPassphrase!2026".to_string(),
                client_bundle_json: Some(json!({ "localInvoices": [] })),
            },
        )
        .expect("exports encrypted backup");
        let envelope_json = exported["encryptedEnvelopeJson"].as_str().unwrap().to_string();
        assert!(!envelope_json.contains("cmd-bk-1"), "ciphertext must conceal command IDs");

        // Wrong password fails cleanly
        let err_pw = import_encrypted_backup_impl(
            &db,
            ImportEncryptedBackupRequest {
                expected_tenant_id: Some("ten-bk".to_string()),
                passphrase: "WrongPassword99!".to_string(),
                encrypted_envelope_json: envelope_json.clone(),
            },
        )
        .unwrap_err();
        assert!(err_pw.contains("NX_BACKUP_AUTH_FAILED"));

        // Tampered metadata fails AAD verification
        let mut tampered_env: EncryptedRecoveryBackupEnvelope =
            serde_json::from_str(&envelope_json).unwrap();
        tampered_env.metadata.device_id = "evil-device".to_string();
        let err_tamper = import_encrypted_backup_impl(
            &db,
            ImportEncryptedBackupRequest {
                expected_tenant_id: Some("ten-bk".to_string()),
                passphrase: "StrongPassphrase!2026".to_string(),
                encrypted_envelope_json: serde_json::to_string(&tampered_env).unwrap(),
            },
        )
        .unwrap_err();
        assert!(err_tamper.contains("NX_BACKUP_AUTH_FAILED"));

        // Cross-tenant import blocked
        let err_tenant = import_encrypted_backup_impl(
            &db,
            ImportEncryptedBackupRequest {
                expected_tenant_id: Some("other-tenant".to_string()),
                passphrase: "StrongPassphrase!2026".to_string(),
                encrypted_envelope_json: envelope_json.clone(),
            },
        )
        .unwrap_err();
        assert!(err_tenant.contains("NX_BACKUP_TENANT_MISMATCH"));

        // Delete outbox row, restore cleanly via staging DB + pre-restore backup, confirm recovered!
        {
            let conn = db.conn.lock().unwrap();
            conn.execute("DELETE FROM local_sync_outbox WHERE command_id = 'cmd-bk-1'", []).unwrap();
        }
        let restored = import_encrypted_backup_impl(
            &db,
            ImportEncryptedBackupRequest {
                expected_tenant_id: Some("ten-bk".to_string()),
                passphrase: "StrongPassphrase!2026".to_string(),
                encrypted_envelope_json: envelope_json,
            },
        )
        .expect("encrypted restore succeeds");
        assert_eq!(restored["restored"], true);
        assert_eq!(restored["stagingIntegrityOk"], true);
        assert_eq!(restored["restoredOutboxCount"], 1);
        assert!(std::path::PathBuf::from(restored["preRestoreBackupPath"].as_str().unwrap()).exists());

        {
            let conn = db.conn.lock().unwrap();
            let count: i64 = conn
                .query_row("SELECT COUNT(*) FROM local_sync_outbox WHERE command_id = 'cmd-bk-1'", [], |r| r.get(0))
                .unwrap();
            assert_eq!(count, 1);
        }

        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn validate_safe_external_url_allows_only_safe_schemes() {
        assert_eq!(
            validate_safe_external_url(" https://nexstock.app/docs ").unwrap(),
            "https://nexstock.app/docs"
        );
        assert!(validate_safe_external_url("mailto:support@nexstock.app").is_ok());
        assert!(validate_safe_external_url("javascript:alert(1)").is_err());
        assert!(validate_safe_external_url("file:///C:/Windows/System32/cmd.exe").is_err());
        assert!(validate_safe_external_url("ms-msdt:/id").is_err());
        assert!(validate_safe_external_url("https://nexstock.app\r\n").is_err());
    }
}
