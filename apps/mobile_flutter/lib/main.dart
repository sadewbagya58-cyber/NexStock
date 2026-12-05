import 'dart:async';

import 'package:connectivity_plus/connectivity_plus.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import 'app/providers.dart';
import 'app/router.dart';
import 'app/theme/nexstock_theme.dart';
import 'app/theme/nexstock_tokens.dart';
import 'features/auth/application/auth_controller.dart';

void main() {
  WidgetsFlutterBinding.ensureInitialized();
  runApp(
    const ProviderScope(
      child: NexStockApp(),
    ),
  );
}

class NexStockApp extends ConsumerStatefulWidget {
  const NexStockApp({
    super.key,
    this.enableConnectivityListener = true,
  });

  final bool enableConnectivityListener;

  @override
  ConsumerState<NexStockApp> createState() => _NexStockAppState();
}

class _NexStockAppState extends ConsumerState<NexStockApp> {
  StreamSubscription<List<ConnectivityResult>>? _connSub;

  @override
  void initState() {
    super.initState();
    Future.microtask(
      () => ref.read(authControllerProvider.notifier).bootstrap(),
    );

    if (widget.enableConnectivityListener) {
      _connSub = Connectivity().onConnectivityChanged.listen((results) {
        final hasNetwork =
            results.any((r) => r != ConnectivityResult.none);
        final auth = ref.read(authControllerProvider);
        ref
            .read(authControllerProvider.notifier)
            .markOfflineMode(!hasNetwork);
        if (hasNetwork && auth.status == AuthStatus.authenticated) {
          final syncEngine = ref.read(databaseRuntimeProvider).syncEngine;
          if (syncEngine != null) {
            unawaited(syncEngine.syncNow());
          }
        }
      });
    }
  }

  @override
  void dispose() {
    _connSub?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final router = ref.watch(routerProvider);
    final themeMode = ref.watch(themeModeProvider);

    return MaterialApp.router(
      title: 'NexStock',
      debugShowCheckedModeBanner: false,
      themeMode: themeMode,
      theme: buildNexStockTheme(NexStockPalette.light),
      darkTheme: buildNexStockTheme(NexStockPalette.dark),
      routerConfig: router,
    );
  }
}
