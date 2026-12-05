import 'dart:async';
import 'dart:convert';

import 'package:dio/dio.dart';
import 'package:uuid/uuid.dart';

import '../config/env_config.dart';
import '../storage/secure_vault.dart';

class ProblemDetailsException implements Exception {
  const ProblemDetailsException({
    required this.statusCode,
    required this.title,
    required this.detail,
    this.errorCode,
  });

  final int statusCode;
  final String title;
  final String detail;
  final String? errorCode;

  bool get isNetworkOrTransient =>
      statusCode == 0 ||
      statusCode == 502 ||
      statusCode == 503 ||
      statusCode == 504;

  @override
  String toString() =>
      'ProblemDetailsException($statusCode${errorCode != null ? '/$errorCode' : ''}): $detail';
}

int? decodeJwtExpiryEpochMs(String? jwt) {
  if (jwt == null || jwt.trim().isEmpty) return null;
  final parts = jwt.split('.');
  if (parts.length != 3) return null;
  try {
    final normalized = base64Url.normalize(parts[1]);
    final payload =
        jsonDecode(utf8.decode(base64Url.decode(normalized))) as Map<String, dynamic>;
    final exp = payload['exp'];
    if (exp is int) return exp * 1000;
    if (exp is num) return exp.toInt() * 1000;
    return null;
  } catch (_) {
    return null;
  }
}

class NexStockSessionContext {
  String? accessToken;
  int? accessTokenExpiresAtMs;
  String? tenantId;
  String? branchId;
  bool offlineModeForced = false;
}

class NexStockApiClient {
  NexStockApiClient({
    required this.envConfig,
    required this.vault,
    required this.sessionContext,
    Dio? dio,
    this.onSessionRevokedOrExpired,
  }) : _dio = dio ??
            Dio(
              BaseOptions(
                baseUrl: envConfig.apiBaseUrl,
                connectTimeout: const Duration(seconds: 35),
                receiveTimeout: const Duration(seconds: 35),
                sendTimeout: const Duration(seconds: 35),
                headers: const {'content-type': 'application/json'},
              ),
            );

  final EnvConfig envConfig;
  final SecureVaultPort vault;
  final NexStockSessionContext sessionContext;
  final Dio _dio;
  final Future<void> Function()? onSessionRevokedOrExpired;

  final Uuid _uuid = const Uuid();
  Future<bool?>? _activeRefreshFuture;
  DateTime? _lastHealthWarmAt;

  String get baseUrl => envConfig.apiBaseUrl;

  Future<bool> warmProductionApiHealth({bool force = false}) async {
    final now = DateTime.now();
    if (!force &&
        _lastHealthWarmAt != null &&
        now.difference(_lastHealthWarmAt!) < const Duration(seconds: 25)) {
      return true;
    }
    try {
      final res = await _dio.get<dynamic>(
        '/v1/health/live',
        options: Options(
          sendTimeout: const Duration(seconds: 35),
          receiveTimeout: const Duration(seconds: 35),
          extra: const {'skipAuth': true},
        ),
      );
      _lastHealthWarmAt = DateTime.now();
      return (res.statusCode ?? 0) >= 200 && (res.statusCode ?? 0) < 300;
    } catch (_) {
      return false;
    }
  }

  /// Single-flight mutex refresh against `POST /v1/auth/refresh`.
  /// Returns `true` on success, `false` on explicit 401/403 expiry (and clears vault),
  /// or `null` on offline / network / 5xx transient error (preserves offline session!).
  Future<bool?> refreshAccessToken() {
    if (_activeRefreshFuture != null) {
      return _activeRefreshFuture!;
    }
    final completer = Completer<bool?>();
    _activeRefreshFuture = completer.future;

    () async {
      try {
        final stored = await vault.loadAuthSession();
        if (stored == null || stored.refreshToken.isEmpty) {
          completer.complete(false);
          return;
        }

        Response<dynamic> res;
        try {
          res = await _dio.post<dynamic>(
            '/v1/auth/refresh',
            data: {'refreshToken': stored.refreshToken},
            options: Options(
              validateStatus: (_) => true,
              sendTimeout: const Duration(seconds: 35),
              receiveTimeout: const Duration(seconds: 35),
            ),
          );
        } catch (_) {
          completer.complete(null);
          return;
        }

        final code = res.statusCode ?? 0;
        if (code == 401 || code == 403) {
          await vault.clearAuthSession();
          sessionContext.accessToken = null;
          sessionContext.accessTokenExpiresAtMs = null;
          if (onSessionRevokedOrExpired != null) {
            await onSessionRevokedOrExpired!();
          }
          completer.complete(false);
          return;
        }

        if (code < 200 || code >= 300) {
          completer.complete(null);
          return;
        }

        final data = res.data is Map<String, dynamic>
            ? res.data as Map<String, dynamic>
            : <String, dynamic>{};
        final token = (data['token'] ?? data['accessToken']) as String?;
        if (token == null || token.trim().isEmpty) {
          completer.complete(false);
          return;
        }

        sessionContext.accessToken = token;
        sessionContext.accessTokenExpiresAtMs = decodeJwtExpiryEpochMs(token);

        final rotatedRefresh = data['refreshToken'] as String?;
        if (rotatedRefresh != null && rotatedRefresh.trim().isNotEmpty) {
          final userMap = data['user'] is Map<String, dynamic>
              ? data['user'] as Map<String, dynamic>
              : null;
          await vault.saveAuthSession(
            ProtectedAuthSession(
              refreshToken: rotatedRefresh.trim(),
              userId: (userMap?['id'] as String?) ?? stored.userId,
              email: (userMap?['email'] as String?) ?? stored.email,
              updatedAt: DateTime.now().toUtc().toIso8601String(),
            ),
          );
        }

        completer.complete(true);
      } catch (_) {
        completer.complete(null);
      } finally {
        _activeRefreshFuture = null;
      }
    }();

    return completer.future;
  }

  Future<Map<String, dynamic>> postPublic(
    String path,
    Map<String, dynamic> body,
  ) async {
    Future<Response<dynamic>> attempt() => _dio.post<dynamic>(
          path,
          data: body,
          options: Options(validateStatus: (_) => true),
        );

    Response<dynamic> res;
    try {
      res = await attempt();
      if (res.statusCode == 502 ||
          res.statusCode == 503 ||
          res.statusCode == 504) {
        await warmProductionApiHealth(force: true);
        res = await attempt();
      }
    } on DioException catch (e) {
      final warmed = await warmProductionApiHealth(force: true);
      if (warmed) {
        try {
          res = await attempt();
        } on DioException catch (e2) {
          throw ProblemDetailsException(
            statusCode: e2.response?.statusCode ?? 0,
            title: 'Network Error',
            detail:
                'Unable to connect to NexStock API server ($baseUrl). Please verify your internet connection or wait for the server to wake up.',
          );
        }
      } else {
        throw ProblemDetailsException(
          statusCode: e.response?.statusCode ?? 0,
          title: 'Network Error',
          detail:
              'Unable to connect to NexStock API server ($baseUrl). Please verify your internet connection or wait for the server to wake up.',
        );
      }
    }

    return _unwrapJsonMap(res);
  }

  Future<dynamic> request(
    String method,
    String path, {
    Map<String, dynamic>? queryParameters,
    dynamic data,
    String? tenantIdOverride,
    String? branchIdOverride,
    bool omitBranchHeader = false,
    String? idempotencyKey,
    bool retriedAfter401 = false,
  }) async {
    if (sessionContext.offlineModeForced) {
      throw const ProblemDetailsException(
        statusCode: 0,
        title: 'Offline Mode',
        detail: 'Device is currently operating in forced offline mode.',
        errorCode: 'OFFLINE_MODE_ACTIVE',
      );
    }

    final nowMs = DateTime.now().millisecondsSinceEpoch;
    final expMs = sessionContext.accessTokenExpiresAtMs;
    if (!retriedAfter401 &&
        (sessionContext.accessToken == null ||
            (expMs != null && nowMs + 30000 >= expMs))) {
      final refreshed = await refreshAccessToken();
      if (refreshed == false) {
        throw const ProblemDetailsException(
          statusCode: 401,
          title: 'Unauthorized',
          detail: 'Session expired. Please sign in again.',
          errorCode: 'IAM_AUTH_EXPIRED',
        );
      }
      if (refreshed == null && sessionContext.accessToken == null) {
        throw const ProblemDetailsException(
          statusCode: 0,
          title: 'Offline / Server Unavailable',
          detail: 'Unable to refresh session while offline or server is waking.',
          errorCode: 'AUTH_REFRESH_TRANSIENT',
        );
      }
    }

    final upperMethod = method.toUpperCase();
    final isMutating = upperMethod == 'POST' ||
        upperMethod == 'PUT' ||
        upperMethod == 'PATCH' ||
        upperMethod == 'DELETE';
    final effectiveTenant = tenantIdOverride ?? sessionContext.tenantId;
    final effectiveBranch =
        omitBranchHeader ? null : (branchIdOverride ?? sessionContext.branchId);

    final headers = <String, dynamic>{
      if (sessionContext.accessToken != null)
        'authorization': 'Bearer ${sessionContext.accessToken}',
      if (effectiveTenant != null && effectiveTenant.isNotEmpty)
        'x-tenant-id': effectiveTenant,
      if (effectiveBranch != null && effectiveBranch.isNotEmpty)
        'x-branch-id': effectiveBranch,
      if (isMutating) 'idempotency-key': idempotencyKey ?? _uuid.v7(),
    };

    Response<dynamic> res;
    try {
      res = await _dio.request<dynamic>(
        path,
        data: data,
        queryParameters: queryParameters,
        options: Options(
          method: upperMethod,
          headers: headers,
          validateStatus: (_) => true,
        ),
      );
    } on DioException catch (e) {
      throw ProblemDetailsException(
        statusCode: e.response?.statusCode ?? 0,
        title: 'Network Error',
        detail: e.message ?? 'Network request failed while contacting $baseUrl.',
      );
    }

    if (res.statusCode == 401 && !retriedAfter401) {
      final refreshed = await refreshAccessToken();
      if (refreshed == true) {
        return request(
          method,
          path,
          queryParameters: queryParameters,
          data: data,
          tenantIdOverride: tenantIdOverride,
          branchIdOverride: branchIdOverride,
          omitBranchHeader: omitBranchHeader,
          idempotencyKey: idempotencyKey,
          retriedAfter401: true,
        );
      }
    }

    return _unwrapDynamic(res);
  }

  Map<String, dynamic> _unwrapJsonMap(Response<dynamic> res) {
    final body = _unwrapDynamic(res);
    if (body is Map<String, dynamic>) return body;
    return <String, dynamic>{};
  }

  dynamic _unwrapDynamic(Response<dynamic> res) {
    final code = res.statusCode ?? 0;
    if (code >= 200 && code < 300) {
      return res.data;
    }
    final map = res.data is Map<String, dynamic>
        ? res.data as Map<String, dynamic>
        : <String, dynamic>{};
    throw ProblemDetailsException(
      statusCode: code,
      title: (map['title'] as String?) ?? 'Request Failed',
      detail: (map['detail'] as String?) ??
          (map['message'] as String?) ??
          (map['error_description'] as String?) ??
          (map['error'] as String?) ??
          'HTTP $code error from NexStock API.',
      errorCode: map['errorCode'] as String?,
    );
  }
}
