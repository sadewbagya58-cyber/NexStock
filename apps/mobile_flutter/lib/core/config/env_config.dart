enum AppEnvironment { prod, dev }

class EnvConfig {
  EnvConfig._({
    required this.environment,
    required this.apiBaseUrl,
    required this.appVersion,
  });

  static const String productionApiUrl = 'https://nexstock-vu5i.onrender.com';
  static const String defaultAndroidDevApiUrl = 'http://10.0.2.2:4000';
  static const String defaultLocalDevApiUrl = 'http://localhost:4000';

  final AppEnvironment environment;
  final String apiBaseUrl;
  final String appVersion;

  static final RegExp _loopbackRe = RegExp(
    r'^https?:\/\/(localhost|127\.\d{1,3}\.\d{1,3}\.\d{1,3}|10\.0\.2\.2|0\.0\.0\.0|\[::1\])(:\d+)?(\/|$)',
    caseSensitive: false,
  );

  static bool isLoopbackOrDevUrl(String rawUrl) {
    return _loopbackRe.hasMatch(rawUrl.trim());
  }

  /// Resolves the authoritative API base URL cleanly.
  /// Production builds ALWAYS ignore loopback or plain-HTTP overrides and default to Render HTTPS.
  /// Localhost/emulator API URLs are honored ONLY when [rawEnv] is explicitly `'dev'`.
  factory EnvConfig.fromDefines({
    String rawEnv = const String.fromEnvironment('NEXSTOCK_ENV', defaultValue: 'prod'),
    String rawApiUrl = const String.fromEnvironment('NEXSTOCK_API_URL', defaultValue: ''),
    String appVersion = const String.fromEnvironment('NEXSTOCK_APP_VERSION', defaultValue: '0.1.0+1'),
    String? persistedOverrideUrl,
    void Function()? onPurgeUnsafePersistedOverride,
  }) {
    final normalizedEnv = rawEnv.trim().toLowerCase();
    final env = normalizedEnv == 'dev' ? AppEnvironment.dev : AppEnvironment.prod;

    String cleanUrl(String? raw) {
      if (raw == null) return '';
      final trimmed = raw.trim().replaceAll(RegExp(r'/+$'), '');
      if (trimmed.isEmpty || trimmed == 'undefined' || trimmed == 'null') {
        return '';
      }
      return trimmed;
    }

    final defineUrl = cleanUrl(rawApiUrl);
    final persistedUrl = cleanUrl(persistedOverrideUrl);

    if (env == AppEnvironment.prod) {
      // Never allow stale persisted localhost overrides in production mobile builds.
      if (persistedUrl.isNotEmpty &&
          (isLoopbackOrDevUrl(persistedUrl) || !persistedUrl.toLowerCase().startsWith('https://'))) {
        onPurgeUnsafePersistedOverride?.call();
      }
      if (defineUrl.isNotEmpty &&
          defineUrl.toLowerCase().startsWith('https://') &&
          !isLoopbackOrDevUrl(defineUrl)) {
        return EnvConfig._(
          environment: env,
          apiBaseUrl: defineUrl,
          appVersion: appVersion,
        );
      }
      if (persistedUrl.isNotEmpty &&
          persistedUrl.toLowerCase().startsWith('https://') &&
          !isLoopbackOrDevUrl(persistedUrl)) {
        return EnvConfig._(
          environment: env,
          apiBaseUrl: persistedUrl,
          appVersion: appVersion,
        );
      }
      return EnvConfig._(
        environment: env,
        apiBaseUrl: productionApiUrl,
        appVersion: appVersion,
      );
    }

    // Explicit development environment
    final candidate = defineUrl.isNotEmpty
        ? defineUrl
        : (persistedUrl.isNotEmpty ? persistedUrl : defaultAndroidDevApiUrl);
    return EnvConfig._(
      environment: env,
      apiBaseUrl: candidate,
      appVersion: appVersion,
    );
  }
}
