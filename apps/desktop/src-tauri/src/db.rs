use crate::security::{
    db_key_path_for, default_secret_store, format_sqlcipher_hex_key, is_plaintext_sqlite_file,
    resolve_or_initialize_db_key, SecureSecretStore,
};
use rusqlite::Connection;
use serde::Serialize;
use std::collections::{BTreeMap, HashSet};
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DbEncryptionStatus {
    pub sqlcipher_active: bool,
    pub cipher_version: String,
    pub cipher_spec: String,
    pub key_protection: String,
    pub migrated_from_plaintext: bool,
    pub migration_backup_path: Option<String>,
}

pub struct DesktopDbState {
    pub app_data_dir: PathBuf,
    pub db_path: PathBuf,
    pub encryption_status: DbEncryptionStatus,
    pub conn: Mutex<Connection>,
}

struct EmbeddedMigration {
    version: i64,
    name: &'static str,
    sql: &'static str,
}

const CANONICAL_MIGRATIONS: &[EmbeddedMigration] = &[
    EmbeddedMigration {
        version: 1,
        name: "0001_local_sync_foundation",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0001_local_sync_foundation.sql"),
    },
    EmbeddedMigration {
        version: 2,
        name: "0002_local_catalog_and_inventory",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0002_local_catalog_and_inventory.sql"),
    },
    EmbeddedMigration {
        version: 3,
        name: "0003_local_pos_and_billing",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0003_local_pos_and_billing.sql"),
    },
    EmbeddedMigration {
        version: 4,
        name: "0004_local_advanced_inventory",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0004_local_advanced_inventory.sql"),
    },
    EmbeddedMigration {
        version: 5,
        name: "0005_local_uom_and_variable_products",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0005_local_uom_and_variable_products.sql"),
    },
    EmbeddedMigration {
        version: 6,
        name: "0006_local_branch_pricing",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0006_local_branch_pricing.sql"),
    },
    EmbeddedMigration {
        version: 7,
        name: "0007_local_batch_pricing_and_barcodes",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0007_local_batch_pricing_and_barcodes.sql"),
    },
    EmbeddedMigration {
        version: 8,
        name: "0008_offline_pos_data_and_recovery",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0008_offline_pos_data_and_recovery.sql"),
    },
    EmbeddedMigration {
        version: 9,
        name: "0009_offline_inventory_sync_and_recovery",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0009_offline_inventory_sync_and_recovery.sql"),
    },
    EmbeddedMigration {
        version: 10,
        name: "0010_local_smart_intake_and_barcodes",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0010_local_smart_intake_and_barcodes.sql"),
    },
    EmbeddedMigration {
        version: 11,
        name: "0011_waste_drafts_queue",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0011_waste_drafts_queue.sql"),
    },
    EmbeddedMigration {
        version: 12,
        name: "0012_local_branch_contact",
        sql: include_str!("../../../../packages/sqlite-schema/migrations/0012_local_branch_contact.sql"),
    },
];

struct MigrationFileLock {
    lock_path: PathBuf,
}

impl MigrationFileLock {
    fn acquire(lock_path: PathBuf) -> Result<Self, String> {
        if lock_path.exists() {
            // If stale (> 120 seconds old), clean up after crash; otherwise reject concurrent migration
            let is_stale = fs::metadata(&lock_path)
                .and_then(|m| m.modified())
                .map(|ts| ts.elapsed().map(|d| d.as_secs() > 120).unwrap_or(false))
                .unwrap_or(true);
            if !is_stale {
                return Err(format!(
                    "[NX_DB_MIGRATION_LOCKED] Another NexStock process is actively migrating {}.",
                    lock_path.display()
                ));
            }
            let _ = fs::remove_file(&lock_path);
        }
        fs::OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&lock_path)
            .map_err(|e| format!("Failed creating migration lock {}: {e}", lock_path.display()))?;
        Ok(Self { lock_path })
    }
}

impl Drop for MigrationFileLock {
    fn drop(&mut self) {
        let _ = fs::remove_file(&self.lock_path);
    }
}

fn sql_string_literal(value: &str) -> String {
    value.replace('\'', "''")
}

fn apply_sqlcipher_key(conn: &Connection, key: &[u8; 32]) -> Result<String, String> {
    let hex_key = format_sqlcipher_hex_key(key);
    conn.execute_batch(&format!("PRAGMA key = \"{}\";", &*hex_key))
        .map_err(|e| format!("[NX_DB_KEY_APPLY_FAILED] Failed applying SQLCipher key: {e}"))?;

    // Verify unlock against encrypted schema root immediately
    let _table_count: i64 = conn
        .query_row(
            "SELECT COUNT(*) FROM sqlite_master;",
            [],
            |r| r.get(0),
        )
        .map_err(|e| {
            format!(
                "[NX_DB_UNLOCK_FAILED] Failed unlocking SQLCipher database (wrong DPAPI key or corrupted DB): {e}"
            )
        })?;

    let cipher_version: String = conn
        .pragma_query_value(None, "cipher_version", |r| r.get(0))
        .map_err(|e| {
            format!("[NX_SQLCIPHER_UNAVAILABLE] SQLCipher runtime cipher_version check failed: {e}")
        })?;
    if cipher_version.trim().is_empty() {
        return Err("[NX_SQLCIPHER_UNAVAILABLE] SQLCipher cipher_version returned empty string.".to_string());
    }
    Ok(cipher_version)
}

fn configure_encrypted_connection_pragmas(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "PRAGMA journal_mode = WAL;\nPRAGMA foreign_keys = ON;\nPRAGMA synchronous = NORMAL;\nPRAGMA busy_timeout = 5000;\nPRAGMA temp_store = MEMORY;",
    )
    .map_err(|e| format!("Failed configuring encrypted SQLite PRAGMAs: {e}"))
}

fn collect_table_row_counts(conn: &Connection) -> Result<BTreeMap<String, i64>, String> {
    let mut table_names = Vec::new();
    {
        let mut stmt = conn
            .prepare(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name",
            )
            .map_err(|e| format!("Failed listing SQLite tables for verification: {e}"))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, String>(0))
            .map_err(|e| format!("Failed reading SQLite table names: {e}"))?;
        for row in rows {
            table_names.push(row.map_err(|e| format!("Failed scanning table name: {e}"))?);
        }
    }

    let mut counts = BTreeMap::new();
    for name in table_names {
        let escaped = name.replace('"', "\"\"");
        let count: i64 = conn
            .query_row(&format!("SELECT COUNT(*) FROM \"{escaped}\""), [], |r| r.get(0))
            .map_err(|e| format!("Failed counting rows in table {name}: {e}"))?;
        counts.insert(name, count);
    }
    Ok(counts)
}

fn apply_pending_migrations_and_check(conn: &Connection) -> Result<(), String> {
    conn.execute_batch(
        "CREATE TABLE IF NOT EXISTS nexstock_schema_migrations (\n  version INTEGER PRIMARY KEY,\n  name TEXT NOT NULL,\n  applied_at TEXT NOT NULL\n) STRICT;\nCREATE TABLE IF NOT EXISTS local_subscription_entitlement (\n  tenant_id TEXT PRIMARY KEY,\n  snapshot_json TEXT NOT NULL,\n  updated_at TEXT NOT NULL\n) STRICT;",
    )
    .map_err(|e| format!("Failed creating schema_migrations / entitlement tables: {e}"))?;

    let mut applied_versions = HashSet::new();
    {
        let mut stmt = conn
            .prepare("SELECT version FROM nexstock_schema_migrations")
            .map_err(|e| format!("Failed preparing applied migrations query: {e}"))?;
        let rows = stmt
            .query_map([], |r| r.get::<_, i64>(0))
            .map_err(|e| format!("Failed reading applied migrations: {e}"))?;
        for row in rows {
            if let Ok(v) = row {
                applied_versions.insert(v);
            }
        }
    }

    for migration in CANONICAL_MIGRATIONS {
        if applied_versions.contains(&migration.version) {
            continue;
        }
        conn.execute_batch(migration.sql)
            .map_err(|e| format!("Failed applying migration {}: {e}", migration.name))?;
        conn.execute(
            "INSERT OR REPLACE INTO nexstock_schema_migrations (version, name, applied_at) VALUES (?1, ?2, datetime('now'))",
            rusqlite::params![migration.version, migration.name],
        )
        .map_err(|e| format!("Failed recording migration {}: {e}", migration.name))?;
    }

    let quick_status: String = conn
        .query_row("PRAGMA quick_check;", [], |r| r.get(0))
        .map_err(|e| format!("SQLCipher startup quick_check failed: {e}"))?;
    if !quick_status.eq_ignore_ascii_case("ok") {
        return Err(format!("SQLCipher database failed integrity check: {quick_status}"));
    }
    Ok(())
}

fn cleanup_old_migration_backups(backup_dir: &Path, keep_latest: usize) {
    let Ok(entries) = fs::read_dir(backup_dir) else {
        return;
    };
    let mut pre_backups: Vec<(std::time::SystemTime, PathBuf)> = entries
        .filter_map(|e| e.ok())
        .filter_map(|e| {
            let p = e.path();
            let name = p.file_name()?.to_string_lossy();
            if !name.starts_with("nexstock-offline.pre-sqlcipher-") {
                return None;
            }
            let modified = e.metadata().ok()?.modified().ok()?;
            Some((modified, p))
        })
        .collect();
    pre_backups.sort_by(|a, b| b.0.cmp(&a.0));
    for (_, path) in pre_backups.into_iter().skip(keep_latest) {
        let _ = fs::remove_file(path);
    }
}

fn recover_interrupted_migration_artifacts(db_path: &Path) -> Result<(), String> {
    let old_path = db_path.with_extension("sqlite3.old");
    let staging_path = db_path.with_extension("sqlite3.enc.staging");
    let staging_wal = PathBuf::from(format!("{}-wal", staging_path.display()));
    let staging_shm = PathBuf::from(format!("{}-shm", staging_path.display()));

    if !db_path.exists() && old_path.exists() {
        fs::rename(&old_path, db_path).map_err(|e| {
            format!(
                "[NX_DB_MIGRATION_RECOVERY_FAILED] Interrupted migration left {} without active DB and rollback rename failed: {e}",
                old_path.display()
            )
        })?;
    }

    if staging_path.exists() {
        let _ = fs::remove_file(&staging_path);
    }
    if staging_wal.exists() {
        let _ = fs::remove_file(&staging_wal);
    }
    if staging_shm.exists() {
        let _ = fs::remove_file(&staging_shm);
    }
    Ok(())
}

fn remove_sqlite_sidecar_files(db_path: &Path) {
    for suffix in ["-wal", "-shm", "-journal"] {
        let p = PathBuf::from(format!("{}{}", db_path.display(), suffix));
        if p.exists() {
            let _ = fs::remove_file(p);
        }
    }
}

fn migrate_plaintext_to_sqlcipher(db_path: &Path, key: &[u8; 32]) -> Result<PathBuf, String> {
    let parent = db_path
        .parent()
        .ok_or_else(|| "Database path missing parent directory".to_string())?;
    let lock_path = parent.join("nexstock-offline.migration.lock");
    let _lock = MigrationFileLock::acquire(lock_path)?;

    let backup_dir = parent.join("migration-backups");
    fs::create_dir_all(&backup_dir)
        .map_err(|e| format!("Failed creating migration backup directory: {e}"))?;

    let epoch = chrono::Utc::now().timestamp();
    let backup_path = backup_dir.join(format!("nexstock-offline.pre-sqlcipher-{epoch}.sqlite3.bak"));
    let staging_path = db_path.with_extension("sqlite3.enc.staging");
    let old_path = db_path.with_extension("sqlite3.old");

    if staging_path.exists() {
        let _ = fs::remove_file(&staging_path);
    }
    if old_path.exists() {
        let _ = fs::remove_file(&old_path);
    }

    // 1. Open existing plaintext database, checkpoint WAL, capture source schema & row counts, create verified backup
    let source_counts: BTreeMap<String, i64>;
    {
        let plain_conn = Connection::open(db_path)
            .map_err(|e| format!("[NX_DB_MIGRATION_OPEN_FAILED] Failed opening plaintext DB: {e}"))?;
        plain_conn
            .execute_batch("PRAGMA busy_timeout = 5000; PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| format!("[NX_DB_MIGRATION_CHECKPOINT_FAILED] Plaintext WAL checkpoint failed: {e}"))?;

        let source_integrity: String = plain_conn
            .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
            .map_err(|e| format!("[NX_DB_MIGRATION_SOURCE_CORRUPT] Plaintext integrity check failed: {e}"))?;
        if !source_integrity.eq_ignore_ascii_case("ok") {
            return Err(format!(
                "[NX_DB_MIGRATION_SOURCE_CORRUPT] Plaintext DB failed integrity_check: {source_integrity}"
            ));
        }

        source_counts = collect_table_row_counts(&plain_conn)?;

        let backup_lit = sql_string_literal(&backup_path.to_string_lossy());
        plain_conn
            .execute_batch(&format!("VACUUM INTO '{backup_lit}';"))
            .map_err(|e| format!("[NX_DB_MIGRATION_BACKUP_FAILED] Plaintext VACUUM INTO backup failed: {e}"))?;
    }

    // Verify backup is intact before exporting to encrypted DB
    {
        if !is_plaintext_sqlite_file(&backup_path)? {
            return Err("[NX_DB_MIGRATION_BACKUP_FAILED] Backup verification failed header check.".to_string());
        }
        let bak_conn = Connection::open(&backup_path)
            .map_err(|e| format!("[NX_DB_MIGRATION_BACKUP_FAILED] Cannot reopen backup DB: {e}"))?;
        let bak_integrity: String = bak_conn
            .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
            .map_err(|e| format!("[NX_DB_MIGRATION_BACKUP_FAILED] Backup integrity check failed: {e}"))?;
        if !bak_integrity.eq_ignore_ascii_case("ok") {
            return Err(format!(
                "[NX_DB_MIGRATION_BACKUP_FAILED] Backup integrity_check returned {bak_integrity}"
            ));
        }
        let bak_counts = collect_table_row_counts(&bak_conn)?;
        if bak_counts != source_counts {
            return Err("[NX_DB_MIGRATION_BACKUP_FAILED] Backup row counts diverged from source DB.".to_string());
        }
    }

    // 2. Run SQLCipher ATTACH + sqlcipher_export into staging file
    {
        let plain_conn = Connection::open(db_path)
            .map_err(|e| format!("[NX_DB_MIGRATION_EXPORT_FAILED] Failed reopening plaintext DB for export: {e}"))?;
        let staging_lit = sql_string_literal(&staging_path.to_string_lossy());
        let hex_key = format_sqlcipher_hex_key(key);
        plain_conn
            .execute_batch(&format!(
                "PRAGMA busy_timeout = 5000;\nATTACH DATABASE '{staging_lit}' AS encrypted KEY \"{hex}\";\nSELECT sqlcipher_export('encrypted');\nDETACH DATABASE encrypted;",
                hex = &*hex_key
            ))
            .map_err(|e| {
                let _ = fs::remove_file(&staging_path);
                format!("[NX_DB_MIGRATION_EXPORT_FAILED] sqlcipher_export failed cleanly; source DB untouched: {e}")
            })?;
    }

    // 3. Verify encrypted staging file is NOT plaintext, opens with key, passes integrity & row counts
    if is_plaintext_sqlite_file(&staging_path)? {
        let _ = fs::remove_file(&staging_path);
        return Err("[NX_DB_MIGRATION_VERIFY_FAILED] Staging database still has plaintext SQLite header.".to_string());
    }
    {
        let enc_conn = Connection::open(&staging_path)
            .map_err(|e| format!("[NX_DB_MIGRATION_VERIFY_FAILED] Failed opening staging SQLCipher DB: {e}"))?;
        apply_sqlcipher_key(&enc_conn, key)?;
        let enc_integrity: String = enc_conn
            .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
            .map_err(|e| format!("[NX_DB_MIGRATION_VERIFY_FAILED] Encrypted staging integrity check failed: {e}"))?;
        if !enc_integrity.eq_ignore_ascii_case("ok") {
            return Err(format!(
                "[NX_DB_MIGRATION_VERIFY_FAILED] Encrypted staging integrity_check returned {enc_integrity}"
            ));
        }
        let staged_counts = collect_table_row_counts(&enc_conn)?;
        if staged_counts != source_counts {
            return Err(format!(
                "[NX_DB_MIGRATION_VERIFY_FAILED] Migrated row counts mismatch. Source={source_counts:?}, Encrypted={staged_counts:?}"
            ));
        }
    }

    // Verify encrypted DB reopens cleanly (simulates restart after migration)
    {
        let reopen_conn = Connection::open(&staging_path)
            .map_err(|e| format!("[NX_DB_MIGRATION_VERIFY_FAILED] Reopen failed: {e}"))?;
        apply_sqlcipher_key(&reopen_conn, key)?;
        reopen_conn
            .execute_batch("PRAGMA wal_checkpoint(TRUNCATE);")
            .map_err(|e| format!("[NX_DB_MIGRATION_VERIFY_FAILED] Encrypted staging checkpoint failed: {e}"))?;
    }

    // 4. Atomic swap: db_path -> old_path, staging_path -> db_path
    remove_sqlite_sidecar_files(&staging_path);
    fs::rename(db_path, &old_path)
        .map_err(|e| format!("[NX_DB_MIGRATION_SWAP_FAILED] Failed moving plaintext DB to .old: {e}"))?;
    remove_sqlite_sidecar_files(db_path);

    if let Err(err) = fs::rename(&staging_path, db_path) {
        let _ = fs::rename(&old_path, db_path);
        return Err(format!(
            "[NX_DB_MIGRATION_SWAP_FAILED] Failed activating encrypted DB (rolled back cleanly): {err}"
        ));
    }

    let _ = fs::remove_file(&old_path);
    cleanup_old_migration_backups(&backup_dir, 3);
    Ok(backup_path)
}

pub fn open_and_migrate_with_store(
    db_path: PathBuf,
    store: &dyn SecureSecretStore,
) -> Result<DesktopDbState, String> {
    let parent = db_path
        .parent()
        .ok_or_else(|| "Database path does not have a parent directory".to_string())?
        .to_path_buf();
    fs::create_dir_all(&parent).map_err(|e| format!("Failed creating app data dir: {e}"))?;

    recover_interrupted_migration_artifacts(&db_path)?;

    let key_path = db_key_path_for(&db_path)?;
    let key_res = resolve_or_initialize_db_key(&db_path, &key_path, store)?;

    let mut migrated_from_plaintext = false;
    let mut migration_backup_path: Option<String> = None;

    if key_res.db_exists && key_res.db_is_plaintext {
        let backup = migrate_plaintext_to_sqlcipher(&db_path, &key_res.key)?;
        migrated_from_plaintext = true;
        migration_backup_path = Some(backup.to_string_lossy().to_string());
    }

    let conn = Connection::open(&db_path).map_err(|e| format!("Failed opening SQLCipher DB: {e}"))?;
    let cipher_version = apply_sqlcipher_key(&conn, &key_res.key)?;
    configure_encrypted_connection_pragmas(&conn)?;
    apply_pending_migrations_and_check(&conn)?;

    // Ensure disk database header is never plaintext
    if db_path.exists() && is_plaintext_sqlite_file(&db_path)? {
        return Err("[NX_DB_NOT_ENCRYPTED] Database file still carries a plaintext SQLite header.".to_string());
    }

    Ok(DesktopDbState {
        app_data_dir: parent,
        db_path,
        encryption_status: DbEncryptionStatus {
            sqlcipher_active: true,
            cipher_version,
            cipher_spec: "AES-256-CBC (SQLCipher 4)".to_string(),
            key_protection: if cfg!(target_os = "windows") {
                "WINDOWS_DPAPI_CURRENT_USER".to_string()
            } else {
                "PLATFORM_SECRET_STORE".to_string()
            },
            migrated_from_plaintext,
            migration_backup_path,
        },
        conn: Mutex::new(conn),
    })
}

pub fn open_and_migrate(db_path: PathBuf) -> Result<DesktopDbState, String> {
    let store = default_secret_store();
    open_and_migrate_with_store(db_path, &store)
}

pub fn verify_isolated_staging_sqlite_snapshot(
    staging_path: &Path,
    expected_tenant_id: Option<&str>,
    key: &[u8; 32],
) -> Result<i64, String> {
    let conn = Connection::open(staging_path)
        .map_err(|e| format!("[NX_BACKUP_STAGE_OPEN_FAILED] Cannot open staging restore DB: {e}"))?;
    apply_sqlcipher_key(&conn, key)?;
    let integrity: String = conn
        .query_row("PRAGMA integrity_check;", [], |r| r.get(0))
        .map_err(|e| format!("[NX_BACKUP_STAGE_INTEGRITY_FAILED] Staging DB integrity check failed: {e}"))?;
    if !integrity.eq_ignore_ascii_case("ok") {
        return Err(format!(
            "[NX_BACKUP_STAGE_INTEGRITY_FAILED] Staging DB integrity_check returned {integrity}"
        ));
    }
    let schema_ver: i64 = conn
        .query_row(
            "SELECT COALESCE(MAX(version), 0) FROM nexstock_schema_migrations",
            [],
            |r| r.get(0),
        )
        .unwrap_or(0);
    if let Some(expected_tid) = expected_tenant_id {
        if !expected_tid.is_empty() {
            let conflicting_rows: i64 = conn
                .query_row(
                    "SELECT COUNT(*) FROM local_sync_outbox WHERE tenant_id <> ?1",
                    rusqlite::params![expected_tid],
                    |r| r.get(0),
                )
                .unwrap_or(0);
            if conflicting_rows > 0 {
                return Err(
                    "[NX_BACKUP_TENANT_MISMATCH] Staged DB contains outbox rows for another tenant."
                        .to_string(),
                );
            }
        }
    }
    Ok(schema_ver)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::security::{load_existing_db_key, WindowsDpapiSecretStore};
    use std::io::Read;

    struct WrongUserMockSecretStore;

    impl SecureSecretStore for WrongUserMockSecretStore {
        fn protect_secret(&self, _description: &str, plaintext: &[u8]) -> Result<Vec<u8>, String> {
            let mut out = b"MOCK".to_vec();
            out.extend_from_slice(plaintext);
            Ok(out)
        }

        fn unprotect_secret(&self, _blob: &[u8]) -> Result<zeroize::Zeroizing<Vec<u8>>, String> {
            Err("[NX_SEC_KEY_INACCESSIBLE] Simulated different Windows user SID".to_string())
        }
    }

    #[test]
    fn opens_fresh_sqlcipher_database_and_blocks_plaintext_reader() {
        let dir = std::env::temp_dir().join(format!("nexstock-db-enc-{}", uuid::Uuid::new_v4()));
        let db_path = dir.join("nexstock-offline.sqlite3");

        let state = open_and_migrate(db_path.clone()).expect("fresh SQLCipher open succeeds");
        assert!(state.encryption_status.sqlcipher_active);
        assert!(!state.encryption_status.migrated_from_plaintext);

        {
            let conn = state.conn.lock().unwrap();
            let count: i64 = conn
                .query_row("SELECT COUNT(*) FROM nexstock_schema_migrations", [], |r| r.get(0))
                .unwrap();
            let max_ver: i64 = conn
                .query_row("SELECT MAX(version) FROM nexstock_schema_migrations", [], |r| r.get(0))
                .unwrap();
            assert_eq!(count, 12);
            assert_eq!(max_ver, 12);

            conn.execute(
                "INSERT INTO local_subscription_entitlement (tenant_id, snapshot_json, updated_at) VALUES (?1, ?2, datetime('now'))",
                rusqlite::params!["t-1", "{\"tier\":\"ENTERPRISE\"}"],
            )
            .unwrap();
            conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);").unwrap();
        }
        drop(state);

        // Verify file bytes on disk do NOT begin with "SQLite format 3\0"
        let mut header = [0u8; 16];
        fs::File::open(&db_path).unwrap().read_exact(&mut header).unwrap();
        assert_ne!(&header, b"SQLite format 3\0");

        // Opening without key must fail (standard unencrypted SQLite cannot read DB)
        let unkeyed = Connection::open(&db_path).unwrap();
        assert!(
            unkeyed
                .query_row("SELECT COUNT(*) FROM sqlite_master", [], |r| r.get::<_, i64>(0))
                .is_err()
        );
        drop(unkeyed);

        // Reopening through DPAPI succeeds & preserves data
        let reopened = open_and_migrate(db_path).expect("reopen with DPAPI key succeeds");
        let conn = reopened.conn.lock().unwrap();
        let tier: String = conn
            .query_row(
                "SELECT snapshot_json FROM local_subscription_entitlement WHERE tenant_id = 't-1'",
                [],
                |r| r.get(0),
            )
            .unwrap();
        assert_eq!(tier, "{\"tier\":\"ENTERPRISE\"}");
        drop(conn);
        drop(reopened);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn migrates_existing_plaintext_database_preserving_all_rows_and_fails_closed_on_missing_or_wrong_key() {
        let dir = std::env::temp_dir().join(format!("nexstock-db-mig-{}", uuid::Uuid::new_v4()));
        fs::create_dir_all(&dir).unwrap();
        let db_path = dir.join("nexstock-offline.sqlite3");

        // Build realistic legacy plaintext SQLite DB (header = SQLite format 3\0)
        {
            let plain = Connection::open(&db_path).unwrap();
            plain
                .execute_batch("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;")
                .unwrap();
            apply_pending_migrations_and_check(&plain).unwrap();
            plain
                .execute(
                    "INSERT INTO local_device_security_state (singleton_id, tenant_id, device_id, status, last_verified_at) VALUES (1, 'ten-1', 'dev-1', 'ACTIVE', '2026-12-03T10:00:00Z')",
                    [],
                )
                .unwrap();
            plain
                .execute(
                    "INSERT INTO local_sync_outbox (command_id, tenant_id, branch_id, device_id, actor_user_id, command_type, schema_version, payload_json, occurred_at, status) VALUES ('cmd-1', 'ten-1', 'br-1', 'dev-1', 'usr-1', 'POS_RECORD_SALE', 1, '{\"total\":\"50.00\"}', '2026-12-03T10:00:00Z', 'PENDING')",
                    [],
                )
                .unwrap();
            plain
                .execute(
                    "INSERT INTO local_sync_conflicts (id, tenant_id, branch_id, device_id, command_id, command_type, entity_type, conflict_code, status, created_at) VALUES ('conf-1', 'ten-1', 'br-1', 'dev-1', 'cmd-err', 'POS_RECORD_SALE', 'POS_INVOICE', 'NEGATIVE_STOCK_VARIANCE', 'OPEN', '2026-12-03T10:05:00Z')",
                    [],
                )
                .unwrap();
        }
        assert!(is_plaintext_sqlite_file(&db_path).unwrap());

        // Migrate cleanly
        let state = open_and_migrate(db_path.clone()).expect("plaintext migration succeeds");
        assert!(state.encryption_status.migrated_from_plaintext);
        assert!(state.encryption_status.migration_backup_path.is_some());
        let backup_path = PathBuf::from(state.encryption_status.migration_backup_path.as_ref().unwrap());
        assert!(backup_path.exists());

        {
            let conn = state.conn.lock().unwrap();
            let cmd_status: String = conn
                .query_row(
                    "SELECT status FROM local_sync_outbox WHERE command_id = 'cmd-1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(cmd_status, "PENDING");
            let conf_code: String = conn
                .query_row(
                    "SELECT conflict_code FROM local_sync_conflicts WHERE id = 'conf-1'",
                    [],
                    |r| r.get(0),
                )
                .unwrap();
            assert_eq!(conf_code, "NEGATIVE_STOCK_VARIANCE");
            let mig_count: i64 = conn
                .query_row("SELECT COUNT(*) FROM nexstock_schema_migrations", [], |r| r.get(0))
                .unwrap();
            assert_eq!(mig_count, 12);
        }
        drop(state);

        // Subsequent open must NOT re-run migration
        let second = open_and_migrate(db_path.clone()).expect("second open is idempotent");
        assert!(!second.encryption_status.migrated_from_plaintext);
        drop(second);

        // Fail-closed test 1: inaccessible DPAPI key (different user)
        let wrong_user = WrongUserMockSecretStore;
        let err_wrong_user = open_and_migrate_with_store(db_path.clone(), &wrong_user)
            .err()
            .expect("wrong user must fail closed");
        assert!(err_wrong_user.contains("NX_SEC_KEY_INACCESSIBLE"));

        // Fail-closed test 2: missing DPAPI key when encrypted DB exists must NOT regenerate key!
        let key_path = db_key_path_for(&db_path).unwrap();
        let saved_key_bytes = fs::read(&key_path).unwrap();
        fs::remove_file(&key_path).unwrap();
        let err_missing = open_and_migrate(db_path.clone())
            .err()
            .expect("missing DPAPI key must fail closed");
        assert!(err_missing.contains("NX_SEC_KEY_MISSING"));
        assert!(!key_path.exists(), "must never silently regenerate key file");

        // Restoring original key unlocks DB again cleanly
        fs::write(&key_path, &saved_key_bytes).unwrap();
        let restored_key = load_existing_db_key(&key_path, &WindowsDpapiSecretStore).unwrap();
        assert_eq!(restored_key.len(), 32);

        // Simulated interrupted migration: active DB moved to .old + stale .enc.staging file
        let old_path = db_path.with_extension("sqlite3.old");
        let stale_staging = db_path.with_extension("sqlite3.enc.staging");
        fs::rename(&db_path, &old_path).unwrap();
        fs::write(&stale_staging, b"corrupt-partial-staging").unwrap();
        let recovered = open_and_migrate(db_path.clone()).expect("interrupted migration recovers .old cleanly");
        assert!(!old_path.exists());
        assert!(!stale_staging.exists());
        assert!(db_path.exists());
        drop(recovered);

        let _ = fs::remove_dir_all(&dir);
    }
}
