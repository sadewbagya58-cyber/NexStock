import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:uuid/uuid.dart';

class ProtectedAuthSession {
  const ProtectedAuthSession({
    required this.refreshToken,
    this.userId,
    this.email,
    required this.updatedAt,
  });

  final String refreshToken;
  final String? userId;
  final String? email;
  final String updatedAt;

  factory ProtectedAuthSession.fromJson(Map<String, dynamic> json) =>
      ProtectedAuthSession(
        refreshToken: json['refreshToken'] as String? ?? '',
        userId: json['userId'] as String?,
        email: json['email'] as String?,
        updatedAt: json['updatedAt'] as String? ?? '',
      );

  Map<String, dynamic> toJson() => {
        'refreshToken': refreshToken,
        if (userId != null) 'userId': userId,
        if (email != null) 'email': email,
        'updatedAt': updatedAt,
      };
}

class SecureVaultException implements Exception {
  const SecureVaultException(this.code, this.message);
  final String code;
  final String message;

  @override
  String toString() => '$code: $message';
}

abstract interface class SecureVaultPort {
  Future<String> getOrCreateSqlCipherKey({required bool dbFileExists});
  Future<void> saveAuthSession(ProtectedAuthSession session);
  Future<ProtectedAuthSession?> loadAuthSession();
  Future<bool> hasAuthSession();
  Future<void> clearAuthSession();
  Future<String> getOrCreateDeviceId();
  Future<void> writeString(String key, String value);
  Future<String?> readString(String key);
  Future<void> deleteKey(String key);
}

class _BaseSecureVault implements SecureVaultPort {
  _BaseSecureVault({
    required Future<String?> Function(String key) readFn,
    required Future<void> Function(String key, String value) writeFn,
    required Future<void> Function(String key) deleteFn,
  })  : _readFn = readFn,
        _writeFn = writeFn,
        _deleteFn = deleteFn;

  static const _dbKeyHexKey = 'nx_dbk1_key_hex';
  static const _dbKeyShaKey = 'nx_dbk1_key_sha256';
  static const _authSessionKey = 'nx_auth1_session_json';
  static const _deviceIdKey = 'nx_device_id';

  final Future<String?> Function(String key) _readFn;
  final Future<void> Function(String key, String value) _writeFn;
  final Future<void> Function(String key) _deleteFn;

  @override
  Future<String> getOrCreateSqlCipherKey({required bool dbFileExists}) async {
    final storedHex = await _readFn(_dbKeyHexKey);
    final storedSha = await _readFn(_dbKeyShaKey);

    if (storedHex != null && storedHex.isNotEmpty) {
      if (storedHex.length != 64 || !RegExp(r'^[0-9a-fA-F]{64}$').hasMatch(storedHex)) {
        throw const SecureVaultException(
          'NX_SEC_KEY_INACCESSIBLE',
          'Stored SQLCipher key format is corrupt.',
        );
      }
      final expectedSha = sha256.convert(_hexToBytes(storedHex)).toString();
      if (storedSha == null || storedSha.toLowerCase() != expectedSha.toLowerCase()) {
        throw const SecureVaultException(
          'NX_SEC_KEY_INACCESSIBLE',
          'SQLCipher key integrity checksum mismatch.',
        );
      }
      return storedHex;
    }

    // Fail-closed: if an encrypted DB already exists on disk without a key in Keystore/Keychain,
    // never silently overwrite or regenerate the key.
    if (dbFileExists) {
      throw const SecureVaultException(
        'NX_SEC_KEY_MISSING',
        'Encrypted local database exists but hardware-backed protection key is missing.',
      );
    }

    final rng = Random.secure();
    final keyBytes = List<int>.generate(32, (_) => rng.nextInt(256));
    final keyHex = _bytesToHex(keyBytes);
    final keySha = sha256.convert(keyBytes).toString();
    await _writeFn(_dbKeyHexKey, keyHex);
    await _writeFn(_dbKeyShaKey, keySha);
    return keyHex;
  }

  @override
  Future<void> saveAuthSession(ProtectedAuthSession session) async {
    if (session.refreshToken.trim().isEmpty) {
      throw const SecureVaultException(
        'NX_AUTH_INVALID',
        'Refresh token cannot be empty.',
      );
    }
    await _writeFn(_authSessionKey, jsonEncode(session.toJson()));
  }

  @override
  Future<ProtectedAuthSession?> loadAuthSession() async {
    final raw = await _readFn(_authSessionKey);
    if (raw == null || raw.trim().isEmpty) return null;
    try {
      final decoded = jsonDecode(raw) as Map<String, dynamic>;
      final session = ProtectedAuthSession.fromJson(decoded);
      return session.refreshToken.trim().isEmpty ? null : session;
    } catch (_) {
      return null;
    }
  }

  @override
  Future<bool> hasAuthSession() async => (await loadAuthSession()) != null;

  @override
  Future<void> clearAuthSession() async {
    await _deleteFn(_authSessionKey);
  }

  @override
  Future<String> getOrCreateDeviceId() async {
    final existing = await _readFn(_deviceIdKey);
    if (existing != null && existing.trim().isNotEmpty) {
      return existing.trim();
    }
    final generated = const Uuid().v7();
    await _writeFn(_deviceIdKey, generated);
    return generated;
  }

  @override
  Future<void> writeString(String key, String value) => _writeFn(key, value);

  @override
  Future<String?> readString(String key) => _readFn(key);

  @override
  Future<void> deleteKey(String key) => _deleteFn(key);
}

class FlutterSecureStorageVault extends _BaseSecureVault {
  FlutterSecureStorageVault()
      : super(
          readFn: (k) => _storage.read(key: k),
          writeFn: (k, v) => _storage.write(key: k, value: v),
          deleteFn: (k) => _storage.delete(key: k),
        );

  static const FlutterSecureStorage _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
    iOptions: IOSOptions(
      accessibility: KeychainAccessibility.first_unlock_this_device,
    ),
  );
}

class InMemorySecureVault extends _BaseSecureVault {
  InMemorySecureVault() : this._internal(<String, String>{});

  InMemorySecureVault._internal(Map<String, String> backing)
      : _backing = backing,
        super(
          readFn: (k) async => backing[k],
          writeFn: (k, v) async => backing[k] = v,
          deleteFn: (k) async => backing.remove(k),
        );

  final Map<String, String> _backing;

  Map<String, String> debugSnapshot() => Map.unmodifiable(_backing);
}

List<int> _hexToBytes(String hex) {
  final out = <int>[];
  for (var i = 0; i < hex.length; i += 2) {
    out.add(int.parse(hex.substring(i, i + 2), radix: 16));
  }
  return out;
}

String _bytesToHex(List<int> bytes) =>
    bytes.map((b) => b.toRadixString(16).padLeft(2, '0')).join();
