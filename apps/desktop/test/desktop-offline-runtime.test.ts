import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DesktopOfflinePosRuntime,
  DesktopOfflineStore,
  getCanonicalSqliteMigrations,
  getDesktopConnectionBanner,
} from '../src/index.js';

describe('@nexstock/desktop — Tauri v2 Offline-First SQLite Runtime & Bridge', () => {
  it('1. Tauri v2 native crate manifests and Rust sources exist and declare all offline IPC commands', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    expect(existsSync(resolve(tauriRoot, 'Cargo.toml'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'tauri.conf.json'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'build.rs'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'capabilities/default.json'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'src/main.rs'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'src/lib.rs'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'src/db.rs'))).toBe(true);
    expect(existsSync(resolve(tauriRoot, 'src/commands.rs'))).toBe(true);
    expect(getCanonicalSqliteMigrations()).toHaveLength(12);

    const banner = getDesktopConnectionBanner({
      isOnline: false,
      pendingOutboxCount: 2,
      isSyncInFlight: false,
    });
    expect(banner).toBeTruthy();
  });

  it('2. Bootstraps SQLite 0001..0010, saves sync snapshot, resolves hybrid barcodes offline (FEFO + explicit NB-B lock + expiry block), and queues POS_RECORD_SALE + print job', () => {
    const db = new DatabaseSync(':memory:');
    const store = new DesktopOfflineStore(db);

    const initialStatus = store.getStatus();
    expect(initialStatus.schemaVersion).toBe(12);
    expect(initialStatus.pendingOutboxCount).toBe(0);

    const tenantId = '0192b4d0-1111-7000-8000-000000000010';
    const warehouseId = '0192b4d0-1111-7000-8000-000000000020';
    const branchId = '0192b4d0-1111-7000-8000-000000000030';
    const productId = '0192b4d0-1111-7000-8000-000000000040';
    const batchEarlyId = '0192b4d0-1111-7000-8000-000000000051';
    const batchLateId = '0192b4d0-1111-7000-8000-000000000052';
    const batchExpId = '0192b4d0-1111-7000-8000-000000000053';

    const snap = store.saveSyncSnapshot({
      tenantId,
      branding: { shopDisplayName: 'Lanka Herbals Main', logoUrl: '/uploads/logo.png' },
      policies: { batchPricingFallbackPolicy: 'BLOCK_MISSING', defaultBatchAllocationPolicy: 'FEFO' },
      products: [
        {
          id: productId,
          sku: 'SOAP-100G',
          name: 'Herbal Soap 100G',
          baseUom: 'PCS',
          sellingPrice: '140.0000',
          purchaseCost: '90.0000',
          primaryBarcode: '8901234567893',
        },
      ],
      batches: [
        {
          id: batchEarlyId,
          productId,
          warehouseId,
          branchId,
          batchNumber: 'SOAP-A',
          status: 'ACTIVE',
          availableQuantity: '10.000000',
          sellingPrice: '150.0000',
          unitCost: '100.0000',
          internalBarcode: 'NB-BSOAPA01',
          expiryDate: '2028-06-30',
        },
        {
          id: batchLateId,
          productId,
          warehouseId,
          branchId,
          batchNumber: 'SOAP-B',
          status: 'ACTIVE',
          availableQuantity: '20.000000',
          sellingPrice: '180.0000',
          unitCost: '120.0000',
          internalBarcode: 'NB-BSOAPB02',
          expiryDate: '2029-12-31',
        },
        {
          id: batchExpId,
          productId,
          warehouseId,
          branchId,
          batchNumber: 'SOAP-EXP',
          status: 'ACTIVE',
          availableQuantity: '5.000000',
          sellingPrice: '150.0000',
          unitCost: '100.0000',
          internalBarcode: 'NB-BSOAPEXP',
          expiryDate: '2025-01-01',
        },
      ],
    });
    expect(snap.savedProducts).toBe(1);
    expect(snap.savedBatches).toBe(3);

    // Manufacturer EAN-13 selects earliest valid non-expired FEFO batch (SOAP-A @ 150)
    const eanLookup = store.resolveBarcodeOffline({
      tenantId,
      warehouseId,
      code: '8901234567893',
    });
    expect(eanLookup.matchType).toBe('PRODUCT_BARCODE');
    expect(eanLookup.batchId).toBe(batchEarlyId);
    expect(eanLookup.sellingPrice).toBe('150.0000');

    // Internal batch barcode NB-BSOAPB02 locks explicitly onto SOAP-B @ 180
    const batchLookup = store.resolveBarcodeOffline({
      tenantId,
      warehouseId,
      code: 'NB-BSOAPB02',
    });
    expect(batchLookup.matchType).toBe('INTERNAL_BATCH_BARCODE');
    expect(batchLookup.batchId).toBe(batchLateId);
    expect(batchLookup.sellingPrice).toBe('180.0000');

    // Expired internal batch barcode is blocked
    const expLookup = store.resolveBarcodeOffline({
      tenantId,
      warehouseId,
      code: 'NB-BSOAPEXP',
    });
    expect(expLookup.isBlocked).toBe(true);
    expect(expLookup.blockReason).toBe('POS_BATCH_EXPIRED');

    // Queue offline sale from SOAP-B -> decrements local batch available qty & creates POS_RECORD_SALE outbox cmd
    const queued = store.queueOfflineSale({
      tenantId,
      branchId,
      warehouseId,
      registerId: '0192b4d0-1111-7000-8000-000000000090',
      shiftId: '0192b4d0-1111-7000-8000-000000000091',
      cashierUserId: '0192b4d0-1111-7000-8000-000000000092',
      deviceId: 'tauri-win-01',
      currencyCode: 'LKR',
      grandTotal: '360.0000',
      paymentMethod: 'CASH',
      tenderedAmount: '400.0000',
      lines: [
        {
          productId,
          sku: 'SOAP-100G',
          productName: 'Herbal Soap 100G',
          batchId: batchLateId,
          uomCode: 'PCS',
          quantity: '2.000000',
          unitPrice: '180.0000',
          unitCostSnapshot: '120.0000',
          lineTotal: '360.0000',
          entrySource: 'BARCODE_SCAN',
        },
      ],
    });
    expect(queued.invoiceNumber.startsWith('OFF-')).toBe(true);

    // After decrementing 2 from 20 -> 18 available
    const afterLookup = store.resolveBarcodeOffline({
      tenantId,
      warehouseId,
      code: 'NB-BSOAPB02',
    });
    expect(afterLookup.availableQuantity).toBe('18.000000');

    store.queuePrintJob({
      tenantId,
      branchId,
      productId,
      batchId: batchLateId,
      barcodeValue: 'NB-BSOAPB02',
      labelFormat: 'THERMAL_50X30',
      printQuantity: 4,
      isReprint: false,
      printedByUserId: '0192b4d0-1111-7000-8000-000000000092',
    });

    const st = store.getStatus();
    expect(st.pendingOutboxCount).toBe(1);
    expect(st.queuedPrintJobs).toBe(1);

    const pending = store.getPendingOutboxCommands(tenantId);
    expect(pending).toHaveLength(1);
    expect(pending[0]?.commandType).toBe('POS_RECORD_SALE');

    store.markSyncPushResult({
      ackedCommandIds: [queued.commandId],
      quarantinedCommands: [],
    });
    expect(store.getStatus().pendingOutboxCount).toBe(0);
  });

  it('3. Phase 9.3 Desktop Offline POS workflow: catalog, customers, discounts, taxes, cash checkout & draft recovery', async () => {
    const db = new DatabaseSync(':memory:');
    const runtime = DesktopOfflinePosRuntime.fromSqlite(db, 'LKR');
    const tenantId = randomUUID();
    const branchId = randomUUID();
    const whId = randomUUID();
    const regId = randomUUID();
    const shiftId = randomUUID();
    const userId = randomUUID();
    const prodId = randomUUID();
    const taxGrpId = randomUUID();
    const custId = randomUUID();

    await runtime.engine.bindDeviceSession({
      deviceId: randomUUID(),
      tenantId,
      branchId,
      branchCode: 'CMB-01',
      branchName: 'Colombo Main',
      warehouseId: whId,
      registerId: regId,
      actorUserId: userId,
      roleCodes: ['CASHIER'],
      permissions: ['pos:sale:create', 'pos:sale:read', 'inv:movement:post'],
      allLocationsAccess: false,
      allowedBranchIds: [branchId],
      clientPlatform: 'TAURI_DESKTOP',
      enrolledAt: new Date().toISOString(),
      offlineAuthExpiresAt: new Date(Date.now() + 3600_000).toISOString(),
    });

    await runtime.engine.ingestServerSnapshot({
      tenantId,
      branchId,
      snapshot: {
        tenantId,
        branchId,
        currencyCode: 'LKR',
        syncedAt: new Date().toISOString(),
        globalPrices: [
          {
            productId: prodId,
            sku: 'TEA-500G',
            name: 'Ceylon Tea 500G',
            baseUom: 'PCS',
            priceUom: 'PCS',
            purchaseCost: '400.0000',
            sellingPrice: '500.0000',
            minSellingPrice: '450.0000',
            maxDiscountPct: '10.00',
            taxGroupId: taxGrpId,
            trackInventory: true,
            primaryBarcode: '4790001112223',
            syncVersion: 1,
          },
        ],
        branchOverrides: [],
        taxGroups: [{ id: taxGrpId, code: 'STD', name: 'Standard VAT', isActive: true }],
        taxRates: [
          {
            id: randomUUID(),
            taxGroupId: taxGrpId,
            code: 'VAT',
            name: 'VAT 15%',
            ratePercentage: '15.0000',
            isCompound: false,
            priority: 1,
            isActive: true,
          },
        ],
        customers: [
          {
            id: custId,
            customerNumber: 'C-009',
            name: 'Nimali Perera',
            phone: '+94770001122',
            email: null,
            status: 'ACTIVE',
          },
        ],
        balances: [
          {
            branchId,
            warehouseId: whId,
            productId: prodId,
            qtyOnHand: '15.000000',
            qtyReserved: '0.000000',
            availableQty: '15.000000',
            movingAvgCost: '400.0000',
          },
        ],
      },
    });

    const customers = await runtime.engine.listCustomers({
      tenantId,
      branchId,
      query: 'Nimali',
      isOnline: false,
    });
    expect(customers).toHaveLength(1);

    // Save draft, recover it, then complete cash sale (2 x 500 = 1000 - 50 disc = 950 taxable + 15% VAT (142.50) = 1092.50)
    await runtime.engine.saveDraftCart({
      tenantId,
      branchId,
      userId,
      registerId: regId,
      customerId: custId,
      customerName: 'Nimali Perera',
      lines: [{ productId: prodId, quantity: '2', lineDiscount: '50.00' }],
      isOnline: false,
    });

    const recovered = await runtime.engine.recoverSessionState({
      tenantId,
      branchId,
      userId,
      isOnline: false,
    });
    expect(recovered.draftCart?.lines).toHaveLength(1);

    const sale = await runtime.engine.recordOfflineCashSale({
      tenantId,
      branchId,
      warehouseId: whId,
      currencyCode: 'LKR',
      input: {
        registerId: regId,
        shiftId,
        customerId: custId,
        customerName: 'Nimali Perera',
        lines: [{ productId: prodId, quantity: '2', lineDiscount: '50.00' }],
        paymentMethod: 'CASH',
        tenderedAmount: '1500.00',
        isOnline: false,
      },
    });
    expect(sale.invoice.grandTotal).toBe('1092.5000');
    expect(sale.invoice.changeGiven).toBe('407.5000');
    expect(sale.serverConfirmed).toBe(false);
    expect(sale.syncState).toBe('PENDING_SYNC');

    // Phase 9.5 & 9.9 checks on Desktop runtime: offline inventory adjustment + checksummed backup
    const deskAdj = await runtime.inventory.recordStockAdjustment({
      tenantId,
      branchId,
      input: {
        warehouseId: whId,
        productId: prodId,
        movementType: 'ADJUSTMENT_POSITIVE',
        quantity: '3.000000',
        reason: 'Desktop shelf recount adjustment',
        isOnline: false,
      },
    });
    expect(Number(deskAdj.newProjectedBalance)).toBeGreaterThan(0);
    const deskStatus = await runtime.sync.getStatus(tenantId, branchId);
    expect(deskStatus.pendingCount).toBe(2);
    const deskBackup = await runtime.sync.exportBackup();
    expect(deskBackup.pendingOutbox).toHaveLength(2);
    expect(deskBackup.checksumSha256.length).toBe(64);
    db.close();
  });

  it('4. Stage 2 Foundation: verifies Rust 0001..0012 SQLite migrations, IPC contract parity, Tauri dev config & WebView bridge', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    const dbRs = readFileSync(resolve(tauriRoot, 'src/db.rs'), 'utf8');
    const commandsRs = readFileSync(resolve(tauriRoot, 'src/commands.rs'), 'utf8');
    const libRs = readFileSync(resolve(tauriRoot, 'src/lib.rs'), 'utf8');
    const tauriConf = readFileSync(resolve(tauriRoot, 'tauri.conf.json'), 'utf8');
    const offlineClientJs = readFileSync(
      resolve(process.cwd(), '../web/public/nexstock-offline-client.js'),
      'utf8',
    );
    const webHtml = readFileSync(resolve(process.cwd(), '../web/public/index.html'), 'utf8');

    // All 12 canonical migrations embedded in Rust + incremental tracking + integrity check
    for (const mig of getCanonicalSqliteMigrations()) {
      expect(dbRs).toContain(mig.filename);
    }
    expect(dbRs).toContain('applied_versions');
    expect(dbRs).toContain('local_subscription_entitlement');
    expect(dbRs).toContain('PRAGMA quick_check;');

    // Rust IPC contract parity with SyncCatalogPricingResponse / SyncPushBatchRequest & Response
    expect(commandsRs).toContain('pub struct SaveSyncSnapshotRequest');
    expect(commandsRs).toContain('req: SaveSyncSnapshotRequest');
    expect(commandsRs).toContain('INSERT INTO local_products');
    expect(commandsRs).toContain('INSERT INTO local_customers');
    expect(commandsRs).toContain('INSERT INTO local_inventory_balances');
    expect(commandsRs).toContain('INSERT INTO local_sales_payments');
    expect(commandsRs).toContain('INSERT INTO local_sales_invoice_sync_meta');
    expect(commandsRs).toContain('"branchId": target_branch_id');
    expect(commandsRs).toContain('"localSeq": seq_cursor');
    expect(commandsRs).toContain('.get("receipts")');
    expect(commandsRs).toContain('pub fn desktop_apply_sync_receipts');
    expect(libRs).toContain('commands::desktop_apply_sync_receipts');

    // Canonical Web SPA hosted directly via Tauri dev/build config + Tauri URL resolution
    expect(tauriConf).toContain('"frontendDist": "../../web/public"');
    expect(tauriConf).toContain('"devUrl": "http://localhost:4173"');
    expect(tauriConf).toContain('beforeDevCommand');
    expect(tauriConf).toContain('tauri.localhost');
    expect(webHtml).toContain("protocol === 'tauri:' || hostname === 'tauri.localhost'");

    // Bridge parity inside nexstock-offline-client.js
    expect(offlineClientJs).toContain('desktop_apply_sync_receipts');
    expect(offlineClientJs).toContain('getDesktopRuntimeStatus');
    expect(offlineClientJs).toContain('checkDesktopIntegrity');
    expect(offlineClientJs).toContain('queueDesktopPrintJob');
    expect(offlineClientJs).toContain('flushDesktopSyncOutbox');
  });

  it('5. Stage 3 Native Polish: verifies window_state persistence, WAL shutdown checkpoint, min size, splash & barcode-safe shortcuts', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    const winStateRs = readFileSync(resolve(tauriRoot, 'src/window_state.rs'), 'utf8');
    const libRs = readFileSync(resolve(tauriRoot, 'src/lib.rs'), 'utf8');
    const commandsRs = readFileSync(resolve(tauriRoot, 'src/commands.rs'), 'utf8');
    const tauriConf = readFileSync(resolve(tauriRoot, 'tauri.conf.json'), 'utf8');
    const webHtml = readFileSync(resolve(process.cwd(), '../web/public/index.html'), 'utf8');

    expect(tauriConf).toContain('"minWidth": 800');
    expect(tauriConf).toContain('"minHeight": 600');
    expect(winStateRs).toContain('pub struct WindowState');
    expect(winStateRs).toContain('clamp_dimensions');
    expect(libRs).toContain('nexstock-window-state.json');
    expect(libRs).toContain('WindowEvent::CloseRequested');
    expect(libRs).toContain('PRAGMA wal_checkpoint(TRUNCATE);');
    expect(libRs).toContain('commands::desktop_toggle_fullscreen');
    expect(commandsRs).toContain('pub fn desktop_toggle_fullscreen(');

    expect(webHtml).toContain('id="nexstockDesktopBootSplash"');
    expect(webHtml).toContain('function dismissDesktopBootSplash(');
    expect(webHtml).toContain('function setupDesktopKeyboardShortcuts(');
    expect(webHtml).toContain('desktop_toggle_fullscreen');
  });

  it('6. Stage 4 Offline Engine: verifies SQLite inventory/transfer/waste/conflict/security IPC parity & GS1 barcode support', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    const commandsRs = readFileSync(resolve(tauriRoot, 'src/commands.rs'), 'utf8');
    const libRs = readFileSync(resolve(tauriRoot, 'src/lib.rs'), 'utf8');
    const offlineClientJs = readFileSync(
      resolve(process.cwd(), '../web/public/nexstock-offline-client.js'),
      'utf8',
    );
    const webHtml = readFileSync(resolve(process.cwd(), '../web/public/index.html'), 'utf8');

    // Rust Stage 4 commands registered
    for (const cmd of [
      'desktop_clear_draft_cart',
      'desktop_set_device_security_state',
      'desktop_queue_offline_movement',
      'desktop_queue_offline_transfer',
      'desktop_queue_offline_waste_draft',
      'desktop_list_outbox',
      'desktop_resolve_local_conflict',
    ]) {
      expect(commandsRs).toContain(`pub fn ${cmd}`);
      expect(libRs).toContain(`commands::${cmd}`);
    }
    expect(commandsRs).toContain('assert_desktop_offline_security');
    expect(commandsRs).toContain('OFFLINE_AUTH_EXPIRED');
    expect(commandsRs).toContain('OFFLINE_DEVICE_REVOKED');
    expect(commandsRs).toContain('OFFLINE_SUBSCRIPTION_READ_ONLY');

    // Bridge parity inside nexstock-offline-client.js
    expect(offlineClientJs).toContain('function parseGs1BarcodeString(');
    expect(offlineClientJs).toContain('function invokeTauriStrict(');
    expect(offlineClientJs).toContain('desktop_queue_offline_movement');
    expect(offlineClientJs).toContain('desktop_queue_offline_transfer');
    expect(offlineClientJs).toContain('desktop_queue_offline_waste_draft');
    expect(offlineClientJs).toContain('desktop_resolve_local_conflict');
    expect(offlineClientJs).toContain('desktop_clear_draft_cart');
    expect(offlineClientJs).toContain('wasteDrafts: await listOfflineWasteDrafts');

    // Web SPA Stage 4 fixes
    expect(webHtml).toContain('stockIntakeLotId: c.stockIntakeLotId || null');
    expect(webHtml).toContain('serialId: c.serialId || null');
    expect(webHtml).toContain('getDesktopRuntimeStatus');
    expect(webHtml).toContain('checkDesktopIntegrity');
  });

  it('7. Stage 5 Security & Sync Reliability: verifies auto-enrollment bridge, IN_FLIGHT outbox crash rollback, zero x-user-id fallback, and explicit sync command handlers', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    const commandsRs = readFileSync(resolve(tauriRoot, 'src/commands.rs'), 'utf8');
    const offlineClientJs = readFileSync(
      resolve(process.cwd(), '../web/public/nexstock-offline-client.js'),
      'utf8',
    );
    const webHtml = readFileSync(resolve(process.cwd(), '../web/public/index.html'), 'utf8');
    const apiAppTs = readFileSync(resolve(process.cwd(), '../../apps/api/src/app.ts'), 'utf8');
    const syncSvcTs = readFileSync(
      resolve(process.cwd(), '../../apps/api/src/modules/sync/application/sync.service.ts'),
      'utf8',
    );

    // 1. Auto device enrollment + security sync in offline client and Web SPA
    expect(offlineClientJs).toContain('async function enrollDeviceIfEntitled(params)');
    expect(offlineClientJs).toContain('/v1/sync/devices/enroll');
    expect(offlineClientJs).toContain('desktop_set_device_security_state');
    expect(webHtml).toContain('enrollDeviceIfEntitled');

    // 2. Crash-safe IN_FLIGHT lock & rollback across sales, movements, transfers & waste drafts
    expect(commandsRs).toContain('UPDATE local_inventory_movements_queue');
    expect(commandsRs).toContain('UPDATE local_stock_transfers');
    expect(commandsRs).toContain('UPDATE local_waste_drafts_queue');
    expect(commandsRs).toContain('rollback_in_flight');

    // 3. Backend /v1/sync/push uses AuthenticatedTenantHeadersSchema (no x-user-id fallback) & requireEnrolled: true
    const syncPushStart = apiAppTs.indexOf("'/v1/sync/push'");
    expect(syncPushStart).toBeGreaterThan(-1);
    const syncPushSlice = apiAppTs.slice(syncPushStart, syncPushStart + 1800);
    expect(syncPushSlice).toContain('AuthenticatedTenantHeadersSchema');
    expect(syncPushSlice).toContain('requireEnrolled: true');
    expect(syncPushSlice).not.toContain('x-user-id');

    // 4. Explicit domain handlers & zero silent APPLIED fallback
    for (const cmdType of [
      'POS_OPEN_SHIFT',
      'POS_CLOSE_SHIFT',
      'INV_RECEIVE_TRANSFER',
      'INV_SUBMIT_STOCKTAKE_COUNT',
    ]) {
      expect(syncSvcTs).toContain(`rawCmdType === '${cmdType}'`);
    }
    expect(syncSvcTs).toContain('SYNC_UNSUPPORTED_COMMAND');
    expect(syncSvcTs).not.toContain("return { status: 'APPLIED' };");
  });

  it('8. Stage 5.5 DB Encryption, DPAPI & Recovery Backups: verifies SQLCipher, DPAPI key protection, non-destructive migration, token isolation & Argon2id+AES-GCM backups', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    const cargoToml = readFileSync(resolve(tauriRoot, 'Cargo.toml'), 'utf8');
    const securityRs = readFileSync(resolve(tauriRoot, 'src/security.rs'), 'utf8');
    const cryptoBackupRs = readFileSync(resolve(tauriRoot, 'src/crypto_backup.rs'), 'utf8');
    const dbRs = readFileSync(resolve(tauriRoot, 'src/db.rs'), 'utf8');
    const commandsRs = readFileSync(resolve(tauriRoot, 'src/commands.rs'), 'utf8');
    const libRs = readFileSync(resolve(tauriRoot, 'src/lib.rs'), 'utf8');
    const webHtml = readFileSync(resolve(process.cwd(), '../web/public/index.html'), 'utf8');

    expect(cargoToml).toContain('bundled-sqlcipher-vendored-openssl');
    expect(cargoToml).toContain('windows-sys');
    expect(cargoToml).toContain('Win32_Security_Cryptography');
    expect(cargoToml).toContain('aes-gcm');
    expect(cargoToml).toContain('argon2');
    expect(cargoToml).toContain('zeroize');

    expect(securityRs).toContain('CryptProtectData');
    expect(securityRs).toContain('CryptUnprotectData');
    expect(securityRs).toContain('CRYPTPROTECT_UI_FORBIDDEN');
    expect(securityRs).toContain('NX_SEC_KEY_MISSING');
    expect(securityRs).toContain('NX_SEC_KEY_INACCESSIBLE');

    expect(dbRs).toContain('sqlcipher_export');
    expect(dbRs).toContain('VACUUM INTO');
    expect(dbRs).toContain('PRAGMA temp_store = MEMORY');
    expect(cryptoBackupRs).toContain('Algorithm::Argon2id');
    expect(cryptoBackupRs).toContain('Aes256Gcm');
    expect(cryptoBackupRs).toContain('NX_BACKUP_AUTH_FAILED');

    for (const cmd of [
      'desktop_store_auth_session',
      'desktop_has_auth_session',
      'desktop_refresh_auth_session',
      'desktop_clear_auth_session',
      'desktop_export_encrypted_backup',
      'desktop_import_encrypted_backup',
    ]) {
      expect(
        commandsRs.includes(`pub fn ${cmd}`) || commandsRs.includes(`pub async fn ${cmd}`),
      ).toBe(true);
      expect(libRs).toContain(`commands::${cmd}`);
    }

    expect(webHtml).toContain('function persistClientAuthTokens(');
    expect(webHtml).toContain('refreshDesktopAccessToken');
    expect(webHtml).toContain('openEncryptedRecoveryRestoreModal');
  });

  it('9. Stage 6 Hardening: verifies Desktop CSP inline event handlers, external opener IPC, NSIS downgrade hooks & HTTPS signing prep', () => {
    const tauriRoot = resolve(process.cwd(), 'src-tauri');
    const tauriConf = readFileSync(resolve(tauriRoot, 'tauri.conf.json'), 'utf8');
    const commandsRs = readFileSync(resolve(tauriRoot, 'src/commands.rs'), 'utf8');
    const libRs = readFileSync(resolve(tauriRoot, 'src/lib.rs'), 'utf8');
    const nsisHooks = readFileSync(resolve(tauriRoot, 'windows/installer-hooks.nsh'), 'utf8');
    const webHtml = readFileSync(resolve(process.cwd(), '../web/public/index.html'), 'utf8');
    const offlineClientJs = readFileSync(
      resolve(process.cwd(), '../web/public/nexstock-offline-client.js'),
      'utf8',
    );

    expect(tauriConf).toContain("script-src-attr 'unsafe-inline'");
    expect(tauriConf).toContain('http://ipc.localhost');
    expect(tauriConf).toContain('"allowDowngrades": false');
    expect(tauriConf).toContain('"tsp": true');
    expect(tauriConf).toContain('"timestampUrl": "https://timestamp.digicert.com"');
    expect(tauriConf).toContain('"installerHooks": "windows/installer-hooks.nsh"');

    expect(nsisHooks).toContain('NSIS_HOOK_PREINSTALL');
    expect(nsisHooks).toContain('NexStockGuiInitDowngradeCheck');
    expect(nsisHooks).toContain('SetErrorLevel 2');

    expect(commandsRs).toContain('pub fn desktop_open_external_url');
    expect(libRs).toContain('commands::desktop_open_external_url');
    expect(offlineClientJs).toContain('openExternalUrl');
    expect(webHtml).toContain('function setupDesktopExternalLinks()');
    expect(webHtml).toContain('function resolveUnauthenticatedEntryView()');
    expect(webHtml).toContain('function isLoopbackHttpUrl(rawUrl)');
    expect(webHtml).toContain("localStorage.removeItem('nexstock_allow_local_api')");
    expect(webHtml).toContain('async function authPublicFetch(');
    expect(commandsRs).toContain('Duration::from_secs(35)');
    expect(tauriConf).toContain("style-src 'self' blob: 'unsafe-inline'");
    expect(tauriConf).toContain("style-src-attr 'unsafe-inline'");
    expect(tauriConf).toContain("img-src 'self' data: blob: https:");
    expect(webHtml).not.toContain('topbarVersionBadge');
  });
});
