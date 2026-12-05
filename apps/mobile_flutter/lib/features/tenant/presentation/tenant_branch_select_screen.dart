import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/theme/nexstock_theme.dart';
import '../../../app/theme/nexstock_tokens.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';

class TenantBranchSelectScreen extends ConsumerStatefulWidget {
  const TenantBranchSelectScreen({super.key});

  @override
  ConsumerState<TenantBranchSelectScreen> createState() =>
      _TenantBranchSelectScreenState();
}

class _TenantBranchSelectScreenState
    extends ConsumerState<TenantBranchSelectScreen> {
  final _businessNameCtrl = TextEditingController();
  final _branchNameCtrl = TextEditingController(text: 'Main Branch');
  final _currencyCtrl = TextEditingController(text: 'USD');
  String _businessType = 'RETAIL';

  @override
  void dispose() {
    _businessNameCtrl.dispose();
    _branchNameCtrl.dispose();
    _currencyCtrl.dispose();
    super.dispose();
  }

  Future<void> _showCreateBusinessDialog() async {
    await showDialog<void>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setLocal) => AlertDialog(
          title: const Text('Create Business Workspace'),
          content: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                TextField(
                  controller: _businessNameCtrl,
                  decoration: const InputDecoration(labelText: 'Business Name'),
                ),
                const SizedBox(height: 12),
                DropdownButtonFormField<String>(
                  initialValue: _businessType,
                  decoration: const InputDecoration(labelText: 'Business Type'),
                  items: const [
                    DropdownMenuItem(value: 'RETAIL', child: Text('Retail')),
                    DropdownMenuItem(
                      value: 'RESTAURANT',
                      child: Text('Restaurant'),
                    ),
                    DropdownMenuItem(
                      value: 'DISTRIBUTION',
                      child: Text('Distribution'),
                    ),
                    DropdownMenuItem(
                      value: 'WHOLESALE',
                      child: Text('Wholesale'),
                    ),
                    DropdownMenuItem(
                      value: 'SERVICES',
                      child: Text('Services'),
                    ),
                  ],
                  onChanged: (v) =>
                      setLocal(() => _businessType = v ?? 'RETAIL'),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _currencyCtrl,
                  decoration: const InputDecoration(
                    labelText: 'Base Currency (ISO 3-letter)',
                  ),
                ),
                const SizedBox(height: 12),
                TextField(
                  controller: _branchNameCtrl,
                  decoration:
                      const InputDecoration(labelText: 'First Branch Name'),
                ),
              ],
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(ctx).pop(),
              child: const Text('Cancel'),
            ),
            ElevatedButton(
              onPressed: () async {
                if (_businessNameCtrl.text.trim().length < 2) return;
                Navigator.of(ctx).pop();
                await ref
                    .read(authControllerProvider.notifier)
                    .onboardBusiness(
                      businessName: _businessNameCtrl.text,
                      businessType: _businessType,
                      currency: _currencyCtrl.text,
                      firstBranchName: _branchNameCtrl.text,
                    );
              },
              child: const Text('Create Business'),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final authState = ref.watch(authControllerProvider);
    final nx = context.nx;

    return Scaffold(
      appBar: AppBar(
        title: const NexStockBrandLogo(iconSize: 22, fontSize: 17),
        actions: [
          IconButton(
            tooltip: 'Sign Out',
            onPressed: () => ref.read(authControllerProvider.notifier).logout(),
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: SafeArea(
        child: Center(
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 680),
            child: ListView(
              padding: const EdgeInsets.all(20),
              children: [
                Text(
                  authState.memberships.isEmpty
                      ? 'Set up your first business'
                      : 'Select Business & Branch',
                  style: TextStyle(
                    fontSize: 22,
                    fontWeight: FontWeight.w700,
                    color: nx.textPrimary,
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  authState.user != null
                      ? 'Signed in as ${authState.user!.fullName} (${authState.user!.email})'
                      : 'Choose an active branch to enroll this mobile POS device.',
                  style: TextStyle(color: nx.textSecondary, fontSize: 13),
                ),
                if (authState.errorMessage != null) ...[
                  const SizedBox(height: 12),
                  Container(
                    padding: const EdgeInsets.all(12),
                    decoration: BoxDecoration(
                      color: nx.statusDanger.withValues(alpha: 0.1),
                      borderRadius: BorderRadius.circular(8),
                    ),
                    child: Text(
                      authState.errorMessage!,
                      style: TextStyle(color: nx.statusDanger),
                    ),
                  ),
                ],
                const SizedBox(height: 16),
                if (authState.memberships.isEmpty)
                  Card(
                    child: Padding(
                      padding: const EdgeInsets.all(20),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'No business workspace linked yet',
                            style: TextStyle(
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                              color: nx.textPrimary,
                            ),
                          ),
                          const SizedBox(height: 8),
                          Text(
                            'Create a new NexStock business to provision your first branch, warehouse, and POS register.',
                            style: TextStyle(color: nx.textSecondary),
                          ),
                          const SizedBox(height: 16),
                          ElevatedButton.icon(
                            onPressed: authState.isBusy
                                ? null
                                : _showCreateBusinessDialog,
                            icon: const Icon(Icons.add_business_outlined),
                            label: const Text('Create Business Workspace'),
                          ),
                        ],
                      ),
                    ),
                  )
                else
                  ...authState.memberships.map(
                    (m) => _TenantCard(
                      membership: m,
                      isBusy: authState.isBusy,
                      selectedTenantId: authState.selectedTenant?.tenantId,
                      selectedBranchId: authState.selectedBranch?.id,
                      onSelectBranch: (branchId) => ref
                          .read(authControllerProvider.notifier)
                          .selectTenantAndBranch(
                            tenantId: m.tenantId,
                            branchId: branchId,
                          ),
                    ),
                  ),
                const SizedBox(height: 16),
                OutlinedButton.icon(
                  onPressed:
                      authState.isBusy ? null : _showCreateBusinessDialog,
                  icon: const Icon(Icons.add_business_outlined),
                  label: const Text('Create Another Business'),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TenantCard extends StatelessWidget {
  const _TenantCard({
    required this.membership,
    required this.isBusy,
    required this.selectedTenantId,
    required this.selectedBranchId,
    required this.onSelectBranch,
  });

  final TenantMembershipSummary membership;
  final bool isBusy;
  final String? selectedTenantId;
  final String? selectedBranchId;
  final void Function(String branchId) onSelectBranch;

  @override
  Widget build(BuildContext context) {
    final nx = context.nx;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(
                      membership.businessName,
                      style: TextStyle(
                        fontSize: 16,
                        fontWeight: FontWeight.w700,
                        color: nx.textPrimary,
                      ),
                    ),
                  ),
                  Chip(
                    label: Text(
                      '${membership.baseCurrency} • ${membership.role}',
                      style: const TextStyle(fontSize: 11),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 8),
              if (membership.branches.isEmpty)
                Text(
                  'No active branches assigned.',
                  style: TextStyle(color: nx.textSecondary, fontSize: 13),
                )
              else
                ...membership.branches.map((b) {
                  final active = selectedTenantId == membership.tenantId &&
                      selectedBranchId == b.id;
                  return ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Icon(
                      Icons.storefront_outlined,
                      color: active ? nx.accentPrimary : nx.textSecondary,
                    ),
                    title: Text(
                      b.name,
                      style: TextStyle(
                        fontWeight: FontWeight.w600,
                        color: nx.textPrimary,
                      ),
                    ),
                    subtitle: Text(
                      b.code,
                      style: TextStyle(color: nx.textMuted, fontSize: 12),
                    ),
                    trailing: ElevatedButton(
                      onPressed: isBusy ? null : () => onSelectBranch(b.id),
                      child: Text(active ? 'Active' : 'Open Branch'),
                    ),
                  );
                }),
            ],
          ),
        ),
      ),
    );
  }
}
