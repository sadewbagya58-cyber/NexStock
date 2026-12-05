import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/providers.dart';
import '../../../app/theme/nexstock_tokens.dart';
import '../../../core/config/env_config.dart';
import '../../auth/application/auth_controller.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authControllerProvider);
    final env = ref.watch(envConfigProvider);
    final themeMode = ref.watch(themeModeProvider);
    final nx = context.nx;

    return ListView(
      padding: const EdgeInsets.all(16),
      children: [
        Card(
          child: Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  auth.user?.fullName ?? 'Signed In User',
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: nx.textPrimary,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  auth.user?.email ?? '',
                  style: TextStyle(color: nx.textSecondary),
                ),
                const SizedBox(height: 8),
                Text(
                  'Role: ${auth.selectedTenant?.role ?? '-'}',
                  style: TextStyle(color: nx.textMuted, fontSize: 12.5),
                ),
              ],
            ),
          ),
        ),
        const SizedBox(height: 12),
        Card(
          child: Column(
            children: [
              SwitchListTile(
                title: const Text('Dark Theme'),
                subtitle: const Text('Toggle NexStock Light / Dark palette'),
                secondary: const Icon(Icons.dark_mode_outlined),
                value: themeMode == ThemeMode.dark,
                onChanged: (_) =>
                    ref.read(themeModeProvider.notifier).toggleTheme(),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.storefront_outlined),
                title: const Text('Active Business & Branch'),
                subtitle: Text(
                  '${auth.selectedTenant?.businessName ?? '-'} • ${auth.selectedBranch?.name ?? '-'}',
                ),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => context.push('/select-branch'),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.security_outlined),
                title: const Text('Local Storage & Encryption'),
                subtitle: Text(
                  '${auth.sqlCipherVersion} • Schema v${auth.schemaVersion} (Migrations 0001–0012)',
                ),
              ),
              const Divider(height: 1),
              ListTile(
                leading: const Icon(Icons.cloud_done_outlined),
                title: const Text('API Endpoint & Platform'),
                subtitle: Text(
                  '${env.apiBaseUrl} • ${env.environment == AppEnvironment.prod ? 'PROD' : 'DEV'} • FLUTTER_MOBILE',
                ),
              ),
              if (auth.deviceContext != null) ...[
                const Divider(height: 1),
                ListTile(
                  leading: const Icon(Icons.devices_outlined),
                  title: const Text('Enrolled Device ID'),
                  subtitle: Text(auth.deviceContext!.deviceId),
                ),
              ],
            ],
          ),
        ),
        const SizedBox(height: 20),
        ElevatedButton.icon(
          style: ElevatedButton.styleFrom(
            backgroundColor: nx.statusDanger,
            foregroundColor: Colors.white,
          ),
          onPressed: () => ref.read(authControllerProvider.notifier).logout(),
          icon: const Icon(Icons.logout),
          label: const Text('Sign Out'),
        ),
      ],
    );
  }
}
