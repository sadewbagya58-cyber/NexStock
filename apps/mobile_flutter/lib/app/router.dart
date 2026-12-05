import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../features/auth/application/auth_controller.dart';
import '../features/auth/presentation/forgot_password_screen.dart';
import '../features/auth/presentation/login_screen.dart';
import '../features/auth/presentation/signup_screen.dart';
import '../features/dashboard/presentation/dashboard_screen.dart';
import '../features/pos/presentation/pos_screen.dart';
import '../features/settings/presentation/settings_screen.dart';
import '../features/sync/presentation/sync_center_screen.dart';
import '../features/tenant/presentation/tenant_branch_select_screen.dart';
import 'app_shell.dart';
import 'theme/nexstock_theme.dart';
import 'theme/nexstock_tokens.dart';

class _RouterRefreshNotifier extends ChangeNotifier {
  _RouterRefreshNotifier(this.ref) {
    ref.listen<AuthState>(authControllerProvider, (_, __) => notifyListeners());
  }
  final Ref ref;
}

final routerProvider = Provider<GoRouter>((ref) {
  final refreshNotifier = _RouterRefreshNotifier(ref);
  ref.onDispose(refreshNotifier.dispose);

  return GoRouter(
    initialLocation: '/splash',
    refreshListenable: refreshNotifier,
    redirect: (context, state) {
      final auth = ref.read(authControllerProvider);
      final loc = state.matchedLocation;

      if (auth.status == AuthStatus.bootstrapping) {
        return loc == '/splash' ? null : '/splash';
      }
      if (auth.status == AuthStatus.lockedError) {
        return loc == '/splash' ? null : '/splash';
      }
      if (auth.status == AuthStatus.unauthenticated) {
        if (loc == '/login' || loc == '/signup' || loc == '/forgot-password') {
          return null;
        }
        return '/login';
      }
      if (auth.status == AuthStatus.needsBusinessOnboarding ||
          auth.status == AuthStatus.needsTenantSelection) {
        return loc == '/select-branch' ? null : '/select-branch';
      }

      // Authenticated
      if (loc == '/splash' ||
          loc == '/login' ||
          loc == '/signup' ||
          loc == '/forgot-password') {
        return '/dashboard';
      }
      return null;
    },
    routes: [
      GoRoute(
        path: '/splash',
        builder: (_, __) => const _SplashScreen(),
      ),
      GoRoute(
        path: '/login',
        builder: (_, __) => const LoginScreen(),
      ),
      GoRoute(
        path: '/signup',
        builder: (_, __) => const SignUpScreen(),
      ),
      GoRoute(
        path: '/forgot-password',
        builder: (_, __) => const ForgotPasswordScreen(),
      ),
      GoRoute(
        path: '/select-branch',
        builder: (_, __) => const TenantBranchSelectScreen(),
      ),
      ShellRoute(
        builder: (context, state, child) => AppShell(
          location: state.matchedLocation,
          child: child,
        ),
        routes: [
          GoRoute(
            path: '/dashboard',
            builder: (_, __) => const DashboardScreen(),
          ),
          GoRoute(
            path: '/pos',
            builder: (_, __) => const PosScreen(),
          ),
          GoRoute(
            path: '/sync',
            builder: (_, __) => const SyncCenterScreen(),
          ),
          GoRoute(
            path: '/settings',
            builder: (_, __) => const SettingsScreen(),
          ),
        ],
      ),
    ],
  );
});

class _SplashScreen extends ConsumerWidget {
  const _SplashScreen();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final nx = context.nx;

    return Scaffold(
      body: Center(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              const NexStockBrandLogo(iconSize: 42, fontSize: 28),
              const SizedBox(height: 20),
              if (auth.status == AuthStatus.lockedError) ...[
                Text(
                  auth.errorMessage ?? 'Local security vault failed to open.',
                  textAlign: TextAlign.center,
                  style: TextStyle(color: nx.statusDanger),
                ),
                const SizedBox(height: 16),
                ElevatedButton(
                  onPressed: () =>
                      ref.read(authControllerProvider.notifier).bootstrap(),
                  child: const Text('Retry'),
                ),
              ] else ...[
                const CircularProgressIndicator(),
                const SizedBox(height: 14),
                Text(
                  'Unlocking encrypted storage...',
                  style: TextStyle(color: nx.textSecondary),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}
