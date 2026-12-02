import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export interface SqliteMigrationSpec {
  readonly dialect: 'sqlite';
  readonly version: number;
  readonly name: string;
  readonly filename: string;
  readonly sql: string;
}

export interface SqliteDatabaseExecutor {
  exec(sql: string): unknown;
}

const currentDir = dirname(fileURLToPath(import.meta.url));
const migrationsDir = existsSync(resolve(currentDir, '../migrations'))
  ? resolve(currentDir, '../migrations')
  : resolve(currentDir, '../../migrations');

export function getCanonicalSqliteMigrations(): readonly SqliteMigrationSpec[] {
  const filename1 = '0001_local_sync_foundation.sql';
  const sql1 = readFileSync(resolve(migrationsDir, filename1), 'utf-8');
  const filename2 = '0002_local_catalog_and_inventory.sql';
  const sql2 = readFileSync(resolve(migrationsDir, filename2), 'utf-8');
  const filename3 = '0003_local_pos_and_billing.sql';
  const sql3 = readFileSync(resolve(migrationsDir, filename3), 'utf-8');
  const filename4 = '0004_local_advanced_inventory.sql';
  const sql4 = readFileSync(resolve(migrationsDir, filename4), 'utf-8');
  const filename5 = '0005_local_uom_and_variable_products.sql';
  const sql5 = readFileSync(resolve(migrationsDir, filename5), 'utf-8');
  const filename6 = '0006_local_branch_pricing.sql';
  const sql6 = readFileSync(resolve(migrationsDir, filename6), 'utf-8');
  const filename7 = '0007_local_batch_pricing_and_barcodes.sql';
  const sql7 = readFileSync(resolve(migrationsDir, filename7), 'utf-8');
  const filename8 = '0008_offline_pos_data_and_recovery.sql';
  const sql8 = readFileSync(resolve(migrationsDir, filename8), 'utf-8');
  const filename9 = '0009_offline_inventory_sync_and_recovery.sql';
  const sql9 = readFileSync(resolve(migrationsDir, filename9), 'utf-8');
  const filename10 = '0010_local_smart_intake_and_barcodes.sql';
  const sql10 = readFileSync(resolve(migrationsDir, filename10), 'utf-8');
  const filename11 = '0011_waste_drafts_queue.sql';
  const sql11 = readFileSync(resolve(migrationsDir, filename11), 'utf-8');
  const filename12 = '0012_local_branch_contact.sql';
  const sql12 = readFileSync(resolve(migrationsDir, filename12), 'utf-8');
  return [
    {
      dialect: 'sqlite',
      version: 1,
      name: '0001_local_sync_foundation',
      filename: filename1,
      sql: sql1,
    },
    {
      dialect: 'sqlite',
      version: 2,
      name: '0002_local_catalog_and_inventory',
      filename: filename2,
      sql: sql2,
    },
    {
      dialect: 'sqlite',
      version: 3,
      name: '0003_local_pos_and_billing',
      filename: filename3,
      sql: sql3,
    },
    {
      dialect: 'sqlite',
      version: 4,
      name: '0004_local_advanced_inventory',
      filename: filename4,
      sql: sql4,
    },
    {
      dialect: 'sqlite',
      version: 5,
      name: '0005_local_uom_and_variable_products',
      filename: filename5,
      sql: sql5,
    },
    {
      dialect: 'sqlite',
      version: 6,
      name: '0006_local_branch_pricing',
      filename: filename6,
      sql: sql6,
    },
    {
      dialect: 'sqlite',
      version: 7,
      name: '0007_local_batch_pricing_and_barcodes',
      filename: filename7,
      sql: sql7,
    },
    {
      dialect: 'sqlite',
      version: 8,
      name: '0008_offline_pos_data_and_recovery',
      filename: filename8,
      sql: sql8,
    },
    {
      dialect: 'sqlite',
      version: 9,
      name: '0009_offline_inventory_sync_and_recovery',
      filename: filename9,
      sql: sql9,
    },
    {
      dialect: 'sqlite',
      version: 10,
      name: '0010_local_smart_intake_and_barcodes',
      filename: filename10,
      sql: sql10,
    },
    {
      dialect: 'sqlite',
      version: 11,
      name: '0011_waste_drafts_queue',
      filename: filename11,
      sql: sql11,
    },
    {
      dialect: 'sqlite',
      version: 12,
      name: '0012_local_branch_contact',
      filename: filename12,
      sql: sql12,
    },
  ];
}

/**
 * Initializes a local SQLite database connection (Tauri Desktop / Node SQLite test harness)
 * with required SQLite PRAGMAs (`journal_mode = WAL`, `foreign_keys = ON`) and applies
 * all canonical offline SQLite migrations in order.
 */
export function initializeLocalSqliteDatabase(
  db: SqliteDatabaseExecutor,
): readonly SqliteMigrationSpec[] {
  const migrations = getCanonicalSqliteMigrations();
  for (const migration of migrations) {
    db.exec(migration.sql);
  }
  return migrations;
}
