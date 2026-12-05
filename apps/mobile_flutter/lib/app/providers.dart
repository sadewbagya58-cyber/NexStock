import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/config/env_config.dart';
import '../core/network/api_client.dart';
import '../core/storage/secure_vault.dart';
import '../core/storage/sqlcipher_db.dart';
import '../features/pos/domain/offline_pos_engine.dart';
import '../features/sync/application/offline_sync_engine.dart';
import '../features/sync/data/offline_storage_dao.dart';

typedef DatabaseBootstrapFn = Future<
    ({
      LocalSqlDatabase db,
      String cipherVersion,
      int schemaVersion,
    })> Function(SecureVaultPort vault);

class MobileDatabaseRuntime {
  LocalSqlDatabase? db;
  OfflineStorageDao? dao;
  OfflinePosEngine? posEngine;
  OfflineSyncEngine? syncEngine;
  String cipherVersion = 'uninitialized';
  int schemaVersion = 0;

  bool get isReady => db != null && dao != null && posEngine != null;

  void attach({
    required LocalSqlDatabase database,
    required NexStockApiClient apiClient,
    required String cipherVersion,
    required int schemaVersion,
    SyncTransportPort? customSyncTransport,
  }) {
    db = database;
    final storageDao = OfflineStorageDao(database);
    dao = storageDao;
    posEngine = OfflinePosEngine(storageDao);
    syncEngine = OfflineSyncEngine(
      dao: storageDao,
      transport: customSyncTransport ?? ApiSyncTransport(apiClient),
    );
    this.cipherVersion = cipherVersion;
    this.schemaVersion = schemaVersion;
  }
}

final envConfigProvider = Provider<EnvConfig>(
  (ref) => EnvConfig.fromDefines(),
);

final secureVaultProvider = Provider<SecureVaultPort>(
  (ref) => FlutterSecureStorageVault(),
);

final sessionContextProvider = Provider<NexStockSessionContext>(
  (ref) => NexStockSessionContext(),
);

final apiClientProvider = Provider<NexStockApiClient>((ref) {
  final env = ref.watch(envConfigProvider);
  final vault = ref.watch(secureVaultProvider);
  final ctx = ref.watch(sessionContextProvider);
  return NexStockApiClient(
    envConfig: env,
    vault: vault,
    sessionContext: ctx,
  );
});

final databaseBootstrapperFnProvider = Provider<DatabaseBootstrapFn>(
  (ref) => (vault) => NexStockDatabaseBootstrapper.openEncryptedMobileDatabase(
        vault: vault,
      ),
);

final customSyncTransportProvider = Provider<SyncTransportPort?>(
  (ref) => null,
);

final databaseRuntimeProvider = Provider<MobileDatabaseRuntime>(
  (ref) => MobileDatabaseRuntime(),
);

class ThemeModeNotifier extends Notifier<ThemeMode> {
  static const _themeKey = 'nx_ui_theme_mode';

  @override
  ThemeMode build() => ThemeMode.light;

  Future<void> loadSavedTheme() async {
    final vault = ref.read(secureVaultProvider);
    final raw = await vault.readString(_themeKey);
    if (raw == 'dark') {
      state = ThemeMode.dark;
    } else if (raw == 'light') {
      state = ThemeMode.light;
    } else if (raw == 'system') {
      state = ThemeMode.system;
    }
  }

  Future<void> toggleTheme() async {
    final next = state == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark;
    state = next;
    final vault = ref.read(secureVaultProvider);
    await vault.writeString(
      _themeKey,
      next == ThemeMode.dark ? 'dark' : 'light',
    );
  }
}

final themeModeProvider = NotifierProvider<ThemeModeNotifier, ThemeMode>(
  ThemeModeNotifier.new,
);
