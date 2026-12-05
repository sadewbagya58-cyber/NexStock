import 'dart:convert';
import 'dart:io';

import 'package:crypto/crypto.dart';
import 'package:flutter/services.dart' show rootBundle;
import 'package:path/path.dart' as p;
import 'package:path_provider/path_provider.dart';
import 'package:sqflite_common/sqlite_api.dart' as sqflite_api;
import 'package:sqflite_sqlcipher/sqflite.dart' as cipher;

import 'secure_vault.dart';

const int currentMobileSqliteSchemaVersion = 12;

class MigrationChecksumException implements Exception {
  const MigrationChecksumException(this.message);
  final String message;

  @override
  String toString() => 'MigrationChecksumException: $message';
}

class SqlMigrationAsset {
  const SqlMigrationAsset({
    required this.version,
    required this.filename,
    required this.sha256,
    required this.sql,
  });

  final int version;
  final String filename;
  final String sha256;
  final String sql;
}

abstract interface class LocalSqlDatabase {
  Future<void> execute(String sql, [List<Object?> arguments = const []]);
  Future<List<Map<String, Object?>>> rawQuery(
    String sql, [
    List<Object?> arguments = const [],
  ]);
  Future<int> rawInsert(String sql, [List<Object?> arguments = const []]);
  Future<int> rawUpdate(String sql, [List<Object?> arguments = const []]);
  Future<T> transaction<T>(Future<T> Function(LocalSqlTransaction txn) action);
  Future<void> close();
}

abstract interface class LocalSqlTransaction {
  Future<void> execute(String sql, [List<Object?> arguments = const []]);
  Future<List<Map<String, Object?>>> rawQuery(
    String sql, [
    List<Object?> arguments = const [],
  ]);
  Future<int> rawInsert(String sql, [List<Object?> arguments = const []]);
  Future<int> rawUpdate(String sql, [List<Object?> arguments = const []]);
}

class SqfliteLocalSqlDatabase implements LocalSqlDatabase {
  SqfliteLocalSqlDatabase(this._db);

  final sqflite_api.Database _db;

  @override
  Future<void> execute(String sql, [List<Object?> arguments = const []]) =>
      _db.execute(sql, arguments);

  @override
  Future<List<Map<String, Object?>>> rawQuery(
    String sql, [
    List<Object?> arguments = const [],
  ]) =>
      _db.rawQuery(sql, arguments);

  @override
  Future<int> rawInsert(String sql, [List<Object?> arguments = const []]) =>
      _db.rawInsert(sql, arguments);

  @override
  Future<int> rawUpdate(String sql, [List<Object?> arguments = const []]) =>
      _db.rawUpdate(sql, arguments);

  @override
  Future<T> transaction<T>(
    Future<T> Function(LocalSqlTransaction txn) action,
  ) =>
      _db.transaction((txn) => action(_SqfliteTxnWrapper(txn)));

  @override
  Future<void> close() => _db.close();
}

class _SqfliteTxnWrapper implements LocalSqlTransaction {
  _SqfliteTxnWrapper(this._txn);
  final sqflite_api.Transaction _txn;

  @override
  Future<void> execute(String sql, [List<Object?> arguments = const []]) =>
      _txn.execute(sql, arguments);

  @override
  Future<List<Map<String, Object?>>> rawQuery(
    String sql, [
    List<Object?> arguments = const [],
  ]) =>
      _txn.rawQuery(sql, arguments);

  @override
  Future<int> rawInsert(String sql, [List<Object?> arguments = const []]) =>
      _txn.rawInsert(sql, arguments);

  @override
  Future<int> rawUpdate(String sql, [List<Object?> arguments = const []]) =>
      _txn.rawUpdate(sql, arguments);
}

List<String> splitSqlStatements(String rawSql) {
  final lines = rawSql
      .split(RegExp(r'\r?\n'))
      .where((line) => !line.trimLeft().startsWith('--'))
      .join('\n');

  final statements = <String>[];
  final buffer = StringBuffer();
  var inSingleQuote = false;

  for (var i = 0; i < lines.length; i++) {
    final ch = lines[i];
    if (ch == "'") {
      if (inSingleQuote && i + 1 < lines.length && lines[i + 1] == "'") {
        buffer.write("''");
        i++;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      buffer.write(ch);
      continue;
    }
    if (ch == ';' && !inSingleQuote) {
      final stmt = buffer.toString().trim();
      if (stmt.isNotEmpty) statements.add(stmt);
      buffer.clear();
      continue;
    }
    buffer.write(ch);
  }
  final tail = buffer.toString().trim();
  if (tail.isNotEmpty) statements.add(tail);
  return statements;
}

class NexStockDatabaseBootstrapper {
  static Future<List<SqlMigrationAsset>> loadAndVerifyMigrationsFromBundle() async {
    final manifestStr =
        await rootBundle.loadString('assets/migrations/manifest.json');
    final manifestList = (jsonDecode(manifestStr) as List<dynamic>)
        .cast<Map<String, dynamic>>();
    final assets = <SqlMigrationAsset>[];

    for (final entry in manifestList) {
      final filename = entry['filename'] as String;
      final expectedSha = (entry['sha256'] as String).toLowerCase();
      final version = entry['version'] as int;
      final data = await rootBundle.load('assets/migrations/$filename');
      final bytes = data.buffer.asUint8List();
      final actualSha = sha256.convert(bytes).toString().toLowerCase();
      if (actualSha != expectedSha) {
        throw MigrationChecksumException(
          'Checksum mismatch for $filename (expected $expectedSha, got $actualSha).',
        );
      }
      assets.add(
        SqlMigrationAsset(
          version: version,
          filename: filename,
          sha256: actualSha,
          sql: utf8.decode(bytes),
        ),
      );
    }
    assets.sort((a, b) => a.version.compareTo(b.version));
    return assets;
  }

  static Future<List<SqlMigrationAsset>> loadAndVerifyMigrationsFromDirectory(
    Directory migrationsDir,
  ) async {
    final manifestFile = File(p.join(migrationsDir.path, 'manifest.json'));
    final manifestList =
        (jsonDecode(await manifestFile.readAsString()) as List<dynamic>)
            .cast<Map<String, dynamic>>();
    final assets = <SqlMigrationAsset>[];

    for (final entry in manifestList) {
      final filename = entry['filename'] as String;
      final expectedSha = (entry['sha256'] as String).toLowerCase();
      final version = entry['version'] as int;
      final fileBytes =
          await File(p.join(migrationsDir.path, filename)).readAsBytes();
      final actualSha = sha256.convert(fileBytes).toString().toLowerCase();
      if (actualSha != expectedSha) {
        throw MigrationChecksumException(
          'Checksum mismatch for $filename (expected $expectedSha, got $actualSha).',
        );
      }
      assets.add(
        SqlMigrationAsset(
          version: version,
          filename: filename,
          sha256: actualSha,
          sql: utf8.decode(fileBytes),
        ),
      );
    }
    assets.sort((a, b) => a.version.compareTo(b.version));
    return assets;
  }

  static Future<({LocalSqlDatabase db, String cipherVersion, int schemaVersion})>
      openEncryptedMobileDatabase({
    required SecureVaultPort vault,
    String dbFileName = 'nexstock_offline.sqlite3',
  }) async {
    final docsDir = await getApplicationSupportDirectory();
    await docsDir.create(recursive: true);
    final dbPath = p.join(docsDir.path, dbFileName);
    final dbFile = File(dbPath);
    final exists = await dbFile.exists();
    final keyHex = await vault.getOrCreateSqlCipherKey(dbFileExists: exists);

    final rawDb = await cipher.openDatabase(
      dbPath,
      password: keyHex,
      singleInstance: true,
    );
    final localDb = SqfliteLocalSqlDatabase(rawDb);
    final migrations = await loadAndVerifyMigrationsFromBundle();
    return initializeAndMigrateDatabase(localDb: localDb, migrations: migrations);
  }

  static Future<({LocalSqlDatabase db, String cipherVersion, int schemaVersion})>
      initializeAndMigrateDatabase({
    required LocalSqlDatabase localDb,
    required List<SqlMigrationAsset> migrations,
  }) async {
    // Use rawQuery for PRAGMAs that may return rows cleanly in both SQLCipher and FFI sqlite3
    await localDb.rawQuery('PRAGMA journal_mode = WAL');
    await localDb.execute('PRAGMA foreign_keys = ON');
    await localDb.execute('PRAGMA synchronous = NORMAL');
    await localDb.rawQuery('PRAGMA busy_timeout = 5000');
    await localDb.execute('PRAGMA temp_store = MEMORY');

    String cipherVersion = 'sqlite';
    try {
      final cipherRows = await localDb.rawQuery('PRAGMA cipher_version');
      if (cipherRows.isNotEmpty && cipherRows.first.values.isNotEmpty) {
        final v = cipherRows.first.values.first?.toString();
        if (v != null && v.isNotEmpty) cipherVersion = 'SQLCipher $v';
      }
    } catch (_) {
      // Plain sqlite3_ffi in headless test runner does not define PRAGMA cipher_version.
    }

    await localDb.execute('''
      CREATE TABLE IF NOT EXISTS nexstock_schema_migrations (
        version INTEGER PRIMARY KEY,
        name TEXT NOT NULL,
        checksum TEXT NOT NULL,
        applied_at TEXT NOT NULL
      ) STRICT
    ''');

    final appliedRows = await localDb.rawQuery(
      'SELECT version, checksum FROM nexstock_schema_migrations',
    );
    final appliedMap = <int, String>{};
    for (final row in appliedRows) {
      final v = row['version'] as int;
      final c = row['checksum'] as String;
      appliedMap[v] = c;
    }

    for (final m in migrations) {
      final prevChecksum = appliedMap[m.version];
      if (prevChecksum != null) {
        if (prevChecksum.toLowerCase() != m.sha256.toLowerCase()) {
          throw MigrationChecksumException(
            'Applied migration ${m.filename} (v${m.version}) checksum mismatch on disk.',
          );
        }
        continue;
      }

      final stmts = splitSqlStatements(m.sql);
      await localDb.transaction((txn) async {
        for (final stmt in stmts) {
          final upper = stmt.trimLeft().toUpperCase();
          if (upper.startsWith('PRAGMA JOURNAL_MODE') ||
              upper.startsWith('PRAGMA FOREIGN_KEYS')) {
            // Skip connection-level PRAGMAs inside transaction (already configured above).
            continue;
          }
          await txn.execute(stmt);
        }
        await txn.rawInsert(
          '''
          INSERT INTO nexstock_schema_migrations (version, name, checksum, applied_at)
          VALUES (?, ?, ?, ?)
          ''',
          [
            m.version,
            m.filename,
            m.sha256,
            DateTime.now().toUtc().toIso8601String(),
          ],
        );
      });
    }

    await localDb.execute('''
      CREATE TABLE IF NOT EXISTS local_subscription_entitlement (
        singleton_id INTEGER PRIMARY KEY CHECK (singleton_id = 1),
        tenant_id TEXT NOT NULL,
        snapshot_json TEXT NOT NULL,
        updated_at TEXT NOT NULL
      ) STRICT
    ''');

    final qc = await localDb.rawQuery('PRAGMA quick_check');
    final qcVal = qc.isEmpty || qc.first.values.isEmpty
        ? null
        : qc.first.values.first?.toString().toLowerCase();
    if (qcVal != 'ok') {
      throw StateError('SQLite PRAGMA quick_check failed: $qcVal');
    }

    final maxRows = await localDb.rawQuery(
      'SELECT COALESCE(MAX(version), 0) AS v FROM nexstock_schema_migrations',
    );
    final schemaVersion = (maxRows.first['v'] as int?) ?? 0;
    return (
      db: localDb,
      cipherVersion: cipherVersion,
      schemaVersion: schemaVersion,
    );
  }
}
