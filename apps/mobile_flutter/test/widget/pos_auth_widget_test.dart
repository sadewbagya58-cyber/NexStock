import 'dart:convert';
import 'dart:io';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:nexstock_mobile/app/providers.dart';
import 'package:nexstock_mobile/core/config/env_config.dart';
import 'package:nexstock_mobile/core/network/api_client.dart';
import 'package:nexstock_mobile/core/rbac/permissions.dart';
import 'package:nexstock_mobile/core/storage/secure_vault.dart';
import 'package:nexstock_mobile/core/storage/sqlcipher_db.dart';
import 'package:nexstock_mobile/features/auth/domain/auth_models.dart';
import 'package:nexstock_mobile/features/sync/application/offline_sync_engine.dart';
import 'package:nexstock_mobile/features/sync/data/offline_storage_dao.dart';
import 'package:nexstock_mobile/main.dart';
import 'package:sqlite3/sqlite3.dart' as sqlite;

class _OfflineHttpAdapter implements HttpClientAdapter {
  @override
  void close({bool force = false}) {}

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) async =>
      ResponseBody.fromString(
        '{"title":"Offline","detail":"No network"}',
        503,
        headers: {
          Headers.contentTypeHeader: ['application/json'],
        },
      );
}

class _DirectSqlite3Transaction implements LocalSqlTransaction {
  _DirectSqlite3Transaction(this._db);
  final sqlite.Database _db;

  @override
  Future<void> execute(String sql, [List<Object?> arguments = const []]) async {
    _db.execute(sql, arguments);
  }

  @override
  Future<int> rawInsert(String sql, [List<Object?> arguments = const []]) async {
    _db.execute(sql, arguments);
    return _db.lastInsertRowId;
  }

  @override
  Future<List<Map<String, Object?>>> rawQuery(
    String sql, [
    List<Object?> arguments = const [],
  ]) async {
    final rs = _db.select(sql, arguments);
    return rs
        .map((row) => {for (final k in row.keys) k: row[k]})
        .toList();
  }

  @override
  Future<int> rawUpdate(String sql, [List<Object?> arguments = const []]) async {
    _db.execute(sql, arguments);
    return _db.updatedRows;
  }
}

class _DirectSqlite3Database implements LocalSqlDatabase {
  _DirectSqlite3Database(this._db);
  final sqlite.Database _db;

  @override
  Future<void> execute(String sql, [List<Object?> arguments = const []]) async {
    _db.execute(sql, arguments);
  }

  @override
  Future<int> rawInsert(String sql, [List<Object?> arguments = const []]) async {
    _db.execute(sql, arguments);
    return _db.lastInsertRowId;
  }

  @override
  Future<List<Map<String, Object?>>> rawQuery(
    String sql, [
    List<Object?> arguments = const [],
  ]) async {
    final rs = _db.select(sql, arguments);
    return rs
        .map((row) => {for (final k in row.keys) k: row[k]})
        .toList();
  }

  @override
  Future<int> rawUpdate(String sql, [List<Object?> arguments = const []]) async {
    _db.execute(sql, arguments);
    return _db.updatedRows;
  }

  @override
  Future<T> transaction<T>(
    Future<T> Function(LocalSqlTransaction txn) action,
  ) async {
    _db.execute('BEGIN IMMEDIATE');
    try {
      final res = await action(_DirectSqlite3Transaction(_db));
      _db.execute('COMMIT');
      return res;
    } catch (_) {
      _db.execute('ROLLBACK');
      rethrow;
    }
  }

  @override
  Future<void> close() async {
    _db.dispose();
  }
}

class _WidgetFakeSyncTransport implements SyncTransportPort {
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
        'tenantId': 't-w1',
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
      {'deviceAuthorized': true};

  @override
  Future<Map<String, dynamic>> pushBatch({
    required String deviceId,
    required String branchId,
    required List<Map<String, dynamic>> commands,
  }) async =>
      {
        'receipts': commands
            .map((c) => {'commandId': c['commandId'], 'status': 'APPLIED'})
            .toList(),
      };

  @override
  Future<Map<String, dynamic>> resolveConflict({
    required String conflictId,
    required String action,
    String? notes,
  }) async =>
      {'status': 'RESOLVED'};
}

void main() {
  testWidgets(
      'Renders NexStock Login screen cleanly when unauthenticated, toggles theme, and validates empty submit',
      (tester) async {
    final vault = InMemorySecureVault();
    final localDb = _DirectSqlite3Database(sqlite.sqlite3.openInMemory());
    final env = EnvConfig.fromDefines(rawEnv: 'prod');
    final dio = Dio(BaseOptions(baseUrl: env.apiBaseUrl))
      ..httpClientAdapter = _OfflineHttpAdapter();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          envConfigProvider.overrideWithValue(env),
          secureVaultProvider.overrideWithValue(vault),
          apiClientProvider.overrideWithValue(
            NexStockApiClient(
              envConfig: env,
              vault: vault,
              sessionContext: NexStockSessionContext(),
              dio: dio,
            ),
          ),
          databaseBootstrapperFnProvider.overrideWithValue(
            (_) async => (
              db: localDb,
              cipherVersion: 'SQLCipher-Test',
              schemaVersion: 12,
            ),
          ),
        ],
        child: const NexStockApp(enableConnectivityListener: false),
      ),
    );

    await tester.pumpAndSettle();

    expect(find.text('Sign in to NexStock'), findsOneWidget);
    expect(find.byKey(const Key('login_email_field')), findsOneWidget);
    expect(find.byKey(const Key('login_password_field')), findsOneWidget);
    expect(
      find.text('API: https://nexstock-vu5i.onrender.com (PROD)'),
      findsOneWidget,
    );

    await tester.tap(find.byIcon(Icons.dark_mode_outlined));
    await tester.pumpAndSettle();
    expect(find.byIcon(Icons.light_mode_outlined), findsOneWidget);

    await tester.tap(find.byKey(const Key('login_submit_button')));
    await tester.pumpAndSettle();
    expect(find.text('Enter a valid email address'), findsOneWidget);

    await localDb.close();
  });

  testWidgets(
      'Offline cold-start restores authenticated session, runs POS checkout to OFF-* receipt, and navigates tablet shell',
      (tester) async {
    tester.view.physicalSize = const Size(1000, 800);
    tester.view.devicePixelRatio = 1.0;
    addTearDown(tester.view.resetPhysicalSize);
    addTearDown(tester.view.resetDevicePixelRatio);

    final vault = InMemorySecureVault();
    final localDb = _DirectSqlite3Database(sqlite.sqlite3.openInMemory());
    final now = DateTime.now().toUtc().toIso8601String();
    const tId = 't-w1';
    const bId = 'b-w1';
    const wId = 'w-w1';
    const rId = 'r-w1';

    await tester.runAsync(() async {
      final migrations = await NexStockDatabaseBootstrapper
          .loadAndVerifyMigrationsFromDirectory(
        Directory('assets/migrations'),
      );
      await NexStockDatabaseBootstrapper.initializeAndMigrateDatabase(
        localDb: localDb,
        migrations: migrations,
      );

      final dao = OfflineStorageDao(localDb);

      await vault.saveAuthSession(
        ProtectedAuthSession(
          refreshToken: 'rt-offline-demo',
          userId: 'u-w1',
          email: 'cashier@nexstock.test',
          updatedAt: now,
        ),
      );
      await vault.writeString(
        'nx_cached_profile_v1',
        jsonEncode({
          'user': const AuthUser(
            id: 'u-w1',
            email: 'cashier@nexstock.test',
            fullName: 'Ada Cashier',
          ).toJson(),
          'memberships': [
            const TenantMembershipSummary(
              tenantId: tId,
              businessName: 'Sunrise Grocers',
              slug: 'sunrise',
              baseCurrency: 'USD',
              status: 'ACTIVE',
              role: 'CASHIER',
              roles: ['CASHIER'],
              permissions: ['pos:sale:create'],
              allLocationsAccess: true,
              branches: [
                TenantBranchSummary(
                  id: bId,
                  code: 'BR-01',
                  name: 'Downtown Branch',
                  defaultWarehouseId: wId,
                ),
              ],
            ).toJson(),
          ],
        }),
      );

      await dao.saveDeviceContext(
        OfflineDeviceContext(
          deviceId: 'dev-w1',
          tenantId: tId,
          branchId: bId,
          warehouseId: wId,
          registerId: rId,
          actorUserId: 'u-w1',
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
              'code': 'BR-01',
              'name': 'Downtown Branch',
              'defaultWarehouseId': wId,
            },
          ],
          'warehouses': [
            {
              'id': wId,
              'branchId': bId,
              'code': 'WH-01',
              'name': 'Downtown WH',
            },
          ],
          'registers': [
            {
              'id': rId,
              'branchId': bId,
              'warehouseId': wId,
              'code': 'REG-01',
              'name': 'Register 1',
            },
          ],
          'globalPrices': [
            {
              'productId': 'prod-coffee',
              'sku': 'COF-01',
              'name': 'Arabica Beans 250g',
              'baseUom': 'PCS',
              'priceUom': 'PCS',
              'purchaseCost': '5.0000',
              'sellingPrice': '9.5000',
              'valuationMethod': 'FIFO',
              'trackingMode': 'NONE',
              'allocationPolicy': 'FEFO',
              'productQtyMode': 'STANDARD',
              'trackInventory': true,
              'primaryBarcode': '8800112233441',
            },
          ],
          'balances': [
            {
              'warehouseId': wId,
              'productId': 'prod-coffee',
              'qtyOnHand': '20.000000',
              'qtyReserved': '0.000000',
            },
          ],
        },
      );
    });

    final env = EnvConfig.fromDefines(rawEnv: 'dev', rawApiUrl: 'http://127.0.0.1:1');
    final dio = Dio(BaseOptions(baseUrl: env.apiBaseUrl))
      ..httpClientAdapter = _OfflineHttpAdapter();

    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          envConfigProvider.overrideWithValue(env),
          secureVaultProvider.overrideWithValue(vault),
          apiClientProvider.overrideWithValue(
            NexStockApiClient(
              envConfig: env,
              vault: vault,
              sessionContext: NexStockSessionContext(),
              dio: dio,
            ),
          ),
          customSyncTransportProvider.overrideWithValue(_WidgetFakeSyncTransport()),
          databaseBootstrapperFnProvider.overrideWithValue(
            (_) async => (
              db: localDb,
              cipherVersion: 'SQLCipher-Test',
              schemaVersion: 12,
            ),
          ),
        ],
        child: const NexStockApp(enableConnectivityListener: false),
      ),
    );

    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    await tester.pumpAndSettle();

    expect(find.text('Sunrise Grocers'), findsOneWidget);
    expect(find.text('Open POS Terminal'), findsOneWidget);

    await tester.tap(find.text('Open POS Terminal'));
    await tester.pumpAndSettle();

    expect(find.text('Arabica Beans 250g'), findsOneWidget);
    await tester.tap(find.text('Arabica Beans 250g'));
    await tester.pumpAndSettle();

    expect(find.byKey(const Key('pos_complete_checkout_button')), findsOneWidget);
    await tester.tap(find.byKey(const Key('pos_complete_checkout_button')));
    await tester.pumpAndSettle();

    expect(find.text('POS Receipt'), findsOneWidget);
    expect(find.text('PENDING_SYNC'), findsOneWidget);
    expect(find.textContaining('Receipt: OFF-'), findsOneWidget);

    await tester.tap(find.text('Done'));
    await tester.pumpAndSettle();

    await tester.tap(find.text('Sync'));
    await tester.pumpAndSettle();
    expect(find.text('Offline Outbox & Sync Center'), findsOneWidget);

    await localDb.close();
  });
}
