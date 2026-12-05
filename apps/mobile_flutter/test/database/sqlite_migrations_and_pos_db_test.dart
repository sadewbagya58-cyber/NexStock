import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:nexstock_mobile/core/rbac/permissions.dart';
import 'package:nexstock_mobile/core/storage/sqlcipher_db.dart';
import 'package:nexstock_mobile/features/pos/domain/offline_pos_engine.dart';
import 'package:nexstock_mobile/features/sync/application/offline_sync_engine.dart';
import 'package:nexstock_mobile/features/sync/data/offline_storage_dao.dart';
import 'package:sqflite_common_ffi/sqflite_ffi.dart';

class _FakeSyncTransport implements SyncTransportPort {
  final List<Map<String, dynamic>> pushedBatches = [];

  @override
  Future<Map<String, dynamic>> enrollDevice({
    required String deviceId,
    required String branchId,
    required String deviceName,
    required String appVersion,
  }) async =>
      {
        'deviceId': deviceId,
        'branchId': branchId,
        'offlineAuthExpiresAt': DateTime.now()
            .toUtc()
            .add(const Duration(days: 7))
            .toIso8601String(),
      };

  @override
  Future<Map<String, dynamic>> fetchCatalogSnapshot({
    required String branchId,
  }) async =>
      const {};

  @override
  Future<Map<String, dynamic>> fetchSubscriptionEntitlement() async => {
        'tenantId': 't1',
        'planCode': 'GROWTH',
        'status': 'ACTIVE',
        'features': {'mobileOfflinePos': true},
      };

  @override
  Future<Map<String, dynamic>> pullDelta({
    required String branchId,
    required String deviceId,
    String? since,
  }) async =>
      {
        'deviceAuthorized': true,
        'freshness': DateTime.now().toUtc().toIso8601String(),
      };

  @override
  Future<Map<String, dynamic>> pushBatch({
    required String deviceId,
    required String branchId,
    required List<Map<String, dynamic>> commands,
  }) async {
    pushedBatches.add({'commands': commands});
    return {
      'receipts': commands
          .map(
            (c) => {
              'commandId': c['commandId'],
              'status': 'APPLIED',
              'serverReferenceId': c['commandType'] == 'POS_OPEN_SHIFT'
                  ? 'server-shift-001'
                  : 'srv-sale-001',
              'serverReferenceNumber': 'INV-2026-0001',
            },
          )
          .toList(),
    };
  }

  @override
  Future<Map<String, dynamic>> resolveConflict({
    required String conflictId,
    required String action,
    String? notes,
  }) async =>
      {'status': 'RESOLVED'};
}

void main() {
  sqfliteFfiInit();

  Future<({LocalSqlDatabase db, OfflineStorageDao dao})>
      openInMemoryMigratedDb() async {
    final raw = await databaseFactoryFfi.openDatabase(inMemoryDatabasePath);
    final localDb = SqfliteLocalSqlDatabase(raw);
    final migrations =
        await NexStockDatabaseBootstrapper.loadAndVerifyMigrationsFromDirectory(
      Directory('assets/migrations'),
    );
    final boot =
        await NexStockDatabaseBootstrapper.initializeAndMigrateDatabase(
      localDb: localDb,
      migrations: migrations,
    );
    expect(boot.schemaVersion, equals(12));
    return (db: boot.db, dao: OfflineStorageDao(boot.db));
  }

  group('Canonical SQLite Migrations 0001..0012 & Offline POS Persistence', () {
    test(
        'Applies migrations 0001..0012 cleanly and detects tampered migration checksums',
        () async {
      final setup = await openInMemoryMigratedDb();
      final tables = await setup.db.rawQuery(
        "SELECT name FROM sqlite_master WHERE type = 'table'",
      );
      final names = tables.map((r) => r['name'] as String).toSet();
      expect(
        names,
        containsAll([
          'local_device_metadata',
          'local_sync_outbox',
          'local_products',
          'local_pos_shifts',
          'local_sales_invoices',
          'local_device_permissions',
          'local_sync_conflicts',
          'local_branch_contacts',
        ]),
      );

      final migrations =
          await NexStockDatabaseBootstrapper.loadAndVerifyMigrationsFromDirectory(
        Directory('assets/migrations'),
      );
      final tampered = [
        SqlMigrationAsset(
          version: migrations.first.version,
          filename: migrations.first.filename,
          sha256: 'deadbeef' * 8,
          sql: '${migrations.first.sql}\n-- tampered',
        ),
        ...migrations.skip(1),
      ];
      await expectLater(
        NexStockDatabaseBootstrapper.initializeAndMigrateDatabase(
          localDb: setup.db,
          migrations: tampered,
        ),
        throwsA(isA<MigrationChecksumException>()),
      );
      await setup.db.close();
    });

    test(
        'Offline cash sale deducts Option A balance, generates OFF-* invoice, recovers IN_FLIGHT on restart, and syncs shift + sale',
        () async {
      final setup = await openInMemoryMigratedDb();
      final dao = setup.dao;
      const tId = 't1';
      const bId = 'b1';
      const wId = 'w1';
      const rId = 'r1';
      const uId = 'u1';
      final now = DateTime.now().toUtc().toIso8601String();

      await dao.saveDeviceContext(
        OfflineDeviceContext(
          deviceId: 'dev-1',
          tenantId: tId,
          branchId: bId,
          warehouseId: wId,
          registerId: rId,
          actorUserId: uId,
          clientPlatform: 'FLUTTER_MOBILE',
          allLocationsAccess: true,
          allowedBranchIds: const [bId],
          roleCodes: const ['CASHIER'],
          permissions: const ['pos:sale:create'],
          offlineAuthExpiresAt: DateTime.now()
              .toUtc()
              .add(const Duration(days: 7))
              .toIso8601String(),
          subscriptionSnapshot: const SubscriptionEntitlementSnapshot(
            planCode: 'GROWTH',
            status: 'ACTIVE',
            isReadOnly: false,
            offlineEntitled: true,
            mobileOfflinePos: true,
            desktopOfflinePos: false,
            stockTransfers: true,
            serialTracking: true,
          ),
        ),
      );

      await dao.saveSyncSnapshot(
        tenantId: tId,
        branchId: bId,
        snapshot: {
          'currencyCode': 'USD',
          'syncedAt': now,
          'branches': [
            {
              'id': bId,
              'code': 'BR-1',
              'name': 'Main Store',
              'defaultWarehouseId': wId,
            },
          ],
          'warehouses': [
            {
              'id': wId,
              'branchId': bId,
              'code': 'WH-1',
              'name': 'Main Stockroom',
            },
          ],
          'registers': [
            {
              'id': rId,
              'branchId': bId,
              'warehouseId': wId,
              'code': 'REG-1',
              'name': 'Register 1',
            },
          ],
          'globalPrices': [
            {
              'productId': 'p1',
              'sku': 'MILK-1',
              'name': 'Fresh Milk 1L',
              'baseUom': 'PCS',
              'priceUom': 'PCS',
              'purchaseCost': '2.0000',
              'sellingPrice': '3.5000',
              'valuationMethod': 'FIFO',
              'trackingMode': 'NONE',
              'allocationPolicy': 'FEFO',
              'productQtyMode': 'STANDARD',
              'trackInventory': true,
              'primaryBarcode': '4791000100011',
            },
          ],
          'balances': [
            {
              'warehouseId': wId,
              'productId': 'p1',
              'qtyOnHand': '10.000000',
              'qtyReserved': '0.000000',
            },
          ],
        },
      );

      await dao.upsertLocalShift(
        OfflinePosShiftRecord(
          id: 'local-shift-1',
          tenantId: tId,
          branchId: bId,
          registerId: rId,
          openedByUserId: uId,
          currencyCode: 'USD',
          openingCashFloat: '100.0000',
          expectedClosingCash: '100.0000',
          status: 'OPEN',
          openedAt: now,
        ),
      );
      await dao.enqueueOutboxCommand(
        commandId: 'cmd-shift-1',
        tenantId: tId,
        branchId: bId,
        deviceId: 'dev-1',
        actorUserId: uId,
        commandType: 'POS_OPEN_SHIFT',
        payload: {
          'localShiftId': 'local-shift-1',
          'registerId': rId,
          'openingCashFloat': '100.0000',
        },
      );

      final engine = OfflinePosEngine(dao);
      final sale = await engine.recordOfflineCashSale(
        tenantId: tId,
        branchId: bId,
        warehouseId: wId,
        registerId: rId,
        shiftId: 'local-shift-1',
        currencyCode: 'USD',
        paymentMethod: 'CASH',
        tenderedAmount: '10.00',
        lines: const [CartLineInput(productId: 'p1', quantity: '2')],
        isOnline: false,
      );

      expect(sale.invoiceNumber, startsWith('OFF-'));
      expect(sale.grandTotal, equals('7.0000'));
      expect(sale.changeGiven, equals('3.0000'));
      expect(sale.syncState, equals('PENDING_SYNC'));

      final prod = await dao.getProductById(
        tenantId: tId,
        branchId: bId,
        warehouseId: wId,
        productId: 'p1',
      );
      expect(prod!.availableQty, equals('8.000000'));

      await dao.markOutboxCommandsInFlight(
        tenantId: tId,
        commandIds: [sale.outboxCommandId],
      );
      final recovered = await dao.recoverInFlightOutboxCommands(tId);
      expect(recovered, equals(1));

      final transport = _FakeSyncTransport();
      final syncEngine = OfflineSyncEngine(dao: dao, transport: transport);
      final syncRes = await syncEngine.syncNow();
      expect(syncRes.appliedCount, equals(2));
      expect(transport.pushedBatches.length, equals(2));
      final secondBatchSalePayload =
          transport.pushedBatches[1]['commands'][0]['payload']
              as Map<String, dynamic>;
      expect(secondBatchSalePayload['shiftId'], equals('server-shift-001'));

      final invoices = await dao.listLocalInvoices(tenantId: tId, branchId: bId);
      expect(invoices.first.syncState, equals('SERVER_CONFIRMED'));
      await setup.db.close();
    });

    test(
        'Variable weight UoM sale, GS1-128 / NB-* batch resolution, shift adjustment & close, and conflict resolution work end-to-end',
        () async {
      final setup = await openInMemoryMigratedDb();
      final dao = setup.dao;
      const tId = 't-var';
      const bId = 'b-var';
      const wId = 'w-var';
      const rId = 'r-var';
      const uId = 'u-var';
      final now = DateTime.now().toUtc().toIso8601String();

      await dao.saveDeviceContext(
        OfflineDeviceContext(
          deviceId: 'dev-var',
          tenantId: tId,
          branchId: bId,
          warehouseId: wId,
          registerId: rId,
          actorUserId: uId,
          clientPlatform: 'FLUTTER_MOBILE',
          allLocationsAccess: true,
          allowedBranchIds: const [bId],
          roleCodes: const ['BRANCH_MANAGER'],
          permissions: const ['pos:sale:create', 'sync:conflict:resolve'],
          offlineAuthExpiresAt: DateTime.now()
              .toUtc()
              .add(const Duration(days: 7))
              .toIso8601String(),
          subscriptionSnapshot: const SubscriptionEntitlementSnapshot(
            planCode: 'GROWTH',
            status: 'ACTIVE',
            isReadOnly: false,
            offlineEntitled: true,
            mobileOfflinePos: true,
            desktopOfflinePos: false,
            stockTransfers: true,
            serialTracking: true,
          ),
        ),
      );

      await dao.saveSyncSnapshot(
        tenantId: tId,
        branchId: bId,
        snapshot: {
          'currencyCode': 'LKR',
          'syncedAt': now,
          'branches': [
            {
              'id': bId,
              'code': 'BR-V',
              'name': 'Bulk Store',
              'defaultWarehouseId': wId,
            },
          ],
          'warehouses': [
            {
              'id': wId,
              'branchId': bId,
              'code': 'WH-V',
              'name': 'Bulk Warehouse',
            },
          ],
          'registers': [
            {
              'id': rId,
              'branchId': bId,
              'warehouseId': wId,
              'code': 'REG-V',
              'name': 'Bulk Register',
            },
          ],
          'globalPrices': [
            {
              'productId': 'p-tea',
              'sku': 'TEA-KG',
              'name': 'Ceylon Bulk Tea',
              'baseUom': 'KG',
              'priceUom': 'KG',
              'purchaseCost': '180.0000',
              'sellingPrice': '263.0000',
              'valuationMethod': 'FIFO',
              'trackingMode': 'BATCH',
              'allocationPolicy': 'FEFO',
              'productQtyMode': 'VARIABLE',
              'trackInventory': true,
              'primaryBarcode': '04791000100011',
            },
          ],
          'balances': [
            {
              'warehouseId': wId,
              'productId': 'p-tea',
              'qtyOnHand': '10.000000',
              'qtyReserved': '0.000000',
            },
          ],
          'batches': [
            {
              'batchId': 'batch-1',
              'productId': 'p-tea',
              'warehouseId': wId,
              'batchNumber': 'BATCH-2026-A1',
              'internalBarcode': 'NB-B2026TEA1',
              'receivedDate': '2026-01-01',
              'expiryDate': '2028-12-31',
              'availableQuantity': '10.000000',
              'unitCost': '180.0000',
              'batchPricingMode': 'INHERIT_PRODUCT',
              'status': 'ACTIVE',
            },
          ],
          'unitConversions': [
            {
              'id': 'conv-g',
              'productId': 'p-tea',
              'uomCode': 'G',
              'uomName': 'Gram',
              'conversionFactorToBase': '0.001000',
            },
          ],
        },
      );

      final gs1Match = await dao.resolveBarcode(
        tenantId: tId,
        branchId: bId,
        warehouseId: wId,
        rawCode: ']C101047910001000111728120010BATCH-2026-A1',
      );
      expect(gs1Match, isNotNull);
      expect(gs1Match!.product.id, equals('p-tea'));
      expect(gs1Match.batch?.batchId, equals('batch-1'));

      final nbMatch = await dao.resolveBarcode(
        tenantId: tId,
        branchId: bId,
        warehouseId: wId,
        rawCode: 'NB-B2026TEA1',
      );
      expect(nbMatch, isNotNull);
      expect(nbMatch!.batch?.batchNumber, equals('BATCH-2026-A1'));

      final engine = OfflinePosEngine(dao);
      final sale = await engine.recordOfflineCashSale(
        tenantId: tId,
        branchId: bId,
        warehouseId: wId,
        registerId: rId,
        currencyCode: 'LKR',
        paymentMethod: 'CASH',
        tenderedAmount: '200.00',
        lines: const [
          CartLineInput(
            productId: 'p-tea',
            quantity: '750',
            uomCode: 'G',
            batchId: 'batch-1',
            entrySource: 'BARCODE_SCAN',
          ),
        ],
        isOnline: false,
      );
      expect(sale.grandTotal, equals('197.2500'));
      expect(sale.changeGiven, equals('2.7500'));

      final tea = await dao.getProductById(
        tenantId: tId,
        branchId: bId,
        warehouseId: wId,
        productId: 'p-tea',
      );
      expect(tea!.availableQty, equals('9.250000'));

      await dao.upsertLocalShift(
        OfflinePosShiftRecord(
          id: 'shift-var-1',
          tenantId: tId,
          branchId: bId,
          registerId: rId,
          openedByUserId: uId,
          currencyCode: 'LKR',
          openingCashFloat: '1000.0000',
          expectedClosingCash: '1197.2500',
          status: 'OPEN',
          openedAt: now,
        ),
      );
      final adjusted = await dao.adjustLocalShiftCash(
        tenantId: tId,
        shiftId: 'shift-var-1',
        adjustmentType: 'CASH_OUT',
        amount: '100.0000',
      );
      expect(adjusted.expectedClosingCash, equals('1097.2500'));

      final closed = await dao.closeLocalShift(
        tenantId: tId,
        branchId: bId,
        deviceId: 'dev-var',
        userId: uId,
        shiftId: 'shift-var-1',
        countedClosingCash: '1090.0000',
        notes: 'Till close',
      );
      expect(closed.status, equals('CLOSED'));
      expect(closed.cashVariance, equals('-7.2500'));

      await dao.applySyncPushReceipts(
        tenantId: tId,
        deviceId: 'dev-var',
        branchId: bId,
        pushedAt: now,
        receipts: [
          {
            'commandId': sale.outboxCommandId,
            'status': 'QUARANTINED',
            'conflictId': 'conf-1',
            'conflictCode': 'INSUFFICIENT_STOCK',
            'errorMessage': 'Server stock fell below 0.75 KG',
          },
        ],
      );
      var conflicts = await dao.listConflicts(tenantId: tId);
      expect(conflicts.length, equals(1));
      expect(conflicts.first.status, equals('QUARANTINED'));

      await dao.markConflictResolved(
        tenantId: tId,
        conflictId: 'conf-1',
        status: 'RESOLVED',
        action: 'ACCEPT_WITH_STOCK_OVERRIDE',
        notes: 'Approved by manager',
      );
      conflicts = await dao.listConflicts(tenantId: tId);
      expect(conflicts.first.status, equals('RESOLVED'));
      await setup.db.close();
    });
  });
}
