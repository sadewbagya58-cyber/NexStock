import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../app/providers.dart';
import '../../../app/theme/nexstock_tokens.dart';
import '../../auth/application/auth_controller.dart';
import '../../auth/domain/auth_models.dart';
import '../../sync/data/offline_storage_dao.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  DashboardKpiSummary? _summary;
  OutboxSummaryCounts? _outboxCounts;
  bool _loading = false;
  String? _loadError;

  @override
  void initState() {
    super.initState();
    Future.microtask(_refresh);
  }

  Future<void> _refresh() async {
    final auth = ref.read(authControllerProvider);
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    if (tenant == null || branch == null) return;

    setState(() {
      _loading = true;
      _loadError = null;
    });

    final dbRuntime = ref.read(databaseRuntimeProvider);
    if (dbRuntime.dao != null) {
      final counts = await dbRuntime.dao!.getOutboxCounts(tenant.tenantId);
      if (mounted) {
        setState(() => _outboxCounts = counts);
      }
    }

    if (auth.hasPermission('reports:view')) {
      try {
        final api = ref.read(apiClientProvider);
        final res = await api.request(
          'GET',
          '/v1/dashboard/summary',
          tenantIdOverride: tenant.tenantId,
          branchIdOverride: branch.id,
          queryParameters: {'branchId': branch.id, 'datePreset': 'TODAY'},
        ) as Map<String, dynamic>;
        if (mounted) {
          setState(() => _summary = DashboardKpiSummary.fromJson(res));
        }
      } catch (err) {
        if (mounted) {
          setState(() => _loadError = 'Offline or cached mode ($err)');
        }
      }
    }

    if (mounted) setState(() => _loading = false);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    final nx = context.nx;
    final entitlement = auth.entitlement;
    final isReadOnly = entitlement != null && entitlement.isReadOnly;
    final hasOfflinePosFeature =
        entitlement == null || entitlement.mobileOfflinePos;

    return RefreshIndicator(
      onRefresh: _refresh,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          if (auth.deviceSecurityStatus == 'REVOKED')
            _BannerCard(
              color: nx.statusDanger,
              icon: Icons.gpp_bad_outlined,
              title: 'Device Revoked',
              subtitle:
                  'This device has been revoked by your administrator. Offline writes are blocked until re-authorized.',
            ),
          if (isReadOnly)
            _BannerCard(
              color: nx.statusWarning,
              icon: Icons.warning_amber_rounded,
              title: 'Subscription ${entitlement.status}',
              subtitle:
                  'Account is currently in read-only mode. New checkout mutations are blocked until billing is restored.',
            ),
          if (!hasOfflinePosFeature)
            _BannerCard(
              color: nx.statusInfo,
              icon: Icons.offline_bolt_outlined,
              title: 'Offline POS Requires Growth Plan or Above',
              subtitle:
                  'Current plan (${entitlement.planCode}) restricts offline queue execution. Upgrade to unlock full offline POS.',
            ),
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          auth.selectedTenant?.businessName ?? 'Business',
                          style: TextStyle(
                            fontSize: 18,
                            fontWeight: FontWeight.w700,
                            color: nx.textPrimary,
                          ),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Branch: ${auth.selectedBranch?.name ?? '-'} • ${auth.selectedTenant?.baseCurrency ?? ''}',
                          style: TextStyle(color: nx.textSecondary),
                        ),
                        const SizedBox(height: 6),
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          children: [
                            _StatusChip(
                              label: auth.isOfflineSession
                                  ? 'Offline Mode'
                                  : 'Connected',
                              color: auth.isOfflineSession
                                  ? nx.statusWarning
                                  : nx.statusSuccess,
                            ),
                            if (_outboxCounts != null)
                              _StatusChip(
                                label:
                                    'Outbox: ${_outboxCounts!.totalUnsynced} pending',
                                color: _outboxCounts!.totalUnsynced > 0
                                    ? nx.statusWarning
                                    : nx.statusSuccess,
                              ),
                          ],
                        ),
                      ],
                    ),
                  ),
                  TextButton.icon(
                    onPressed: () => context.push('/select-branch'),
                    icon: const Icon(Icons.swap_horiz),
                    label: const Text('Switch'),
                  ),
                ],
              ),
            ),
          ),
          const SizedBox(height: 16),
          Row(
            children: [
              Expanded(
                child: ElevatedButton.icon(
                  onPressed: () => context.go('/pos'),
                  icon: const Icon(Icons.point_of_sale),
                  label: const Text('Open POS Terminal'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => context.go('/sync'),
                  icon: const Icon(Icons.sync),
                  label: const Text('Sync Center'),
                ),
              ),
            ],
          ),
          const SizedBox(height: 16),
          if (!auth.hasPermission('reports:view'))
            Card(
              child: Padding(
                padding: const EdgeInsets.all(16),
                child: Text(
                  'Signed in as ${auth.selectedTenant?.role ?? 'Cashier'}. Use POS Terminal to process customer sales and manage shifts.',
                  style: TextStyle(color: nx.textSecondary),
                ),
              ),
            )
          else ...[
            Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  "Today's Branch KPIs",
                  style: TextStyle(
                    fontSize: 16,
                    fontWeight: FontWeight.w700,
                    color: nx.textPrimary,
                  ),
                ),
                if (_loading)
                  const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  ),
              ],
            ),
            if (_loadError != null && _summary == null) ...[
              const SizedBox(height: 8),
              Text(
                _loadError!,
                style: TextStyle(color: nx.textMuted, fontSize: 12),
              ),
            ],
            const SizedBox(height: 10),
            GridView.count(
              crossAxisCount:
                  MediaQuery.of(context).size.width >= 720 ? 4 : 2,
              crossAxisSpacing: 12,
              mainAxisSpacing: 12,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              childAspectRatio: 1.5,
              children: [
                _KpiTile(
                  label: 'Total Sales',
                  value: _summary != null
                      ? '${_summary!.currencyCode} ${_summary!.totalSales}'
                      : '-',
                  icon: Icons.payments_outlined,
                ),
                _KpiTile(
                  label: 'Orders',
                  value: _summary != null ? '${_summary!.totalOrders}' : '-',
                  icon: Icons.receipt_long_outlined,
                ),
                _KpiTile(
                  label: 'Low Stock Alerts',
                  value: _summary != null
                      ? '${_summary!.lowStockAlerts}'
                      : '-',
                  icon: Icons.inventory_2_outlined,
                ),
                _KpiTile(
                  label: 'Active Products',
                  value: _summary != null ? '${_summary!.totalProducts}' : '-',
                  icon: Icons.category_outlined,
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

class _BannerCard extends StatelessWidget {
  const _BannerCard({
    required this.color,
    required this.icon,
    required this.title,
    required this.subtitle,
  });

  final Color color;
  final IconData icon;
  final String title;
  final String subtitle;

  @override
  Widget build(BuildContext context) {
    return Container(
      margin: const EdgeInsets.only(bottom: 12),
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.1),
        borderRadius: BorderRadius.circular(NexStockSpacing.radiusMd),
        border: Border.all(color: color.withValues(alpha: 0.45)),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, color: color),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(fontWeight: FontWeight.w700, color: color),
                ),
                const SizedBox(height: 2),
                Text(
                  subtitle,
                  style: TextStyle(
                    fontSize: 12.5,
                    color: context.nx.textPrimary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StatusChip extends StatelessWidget {
  const _StatusChip({required this.label, required this.color});
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(999),
      ),
      child: Text(
        label,
        style: TextStyle(
          color: color,
          fontSize: 11.5,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _KpiTile extends StatelessWidget {
  const _KpiTile({
    required this.label,
    required this.value,
    required this.icon,
  });

  final String label;
  final String value;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final nx = context.nx;
    return Card(
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          mainAxisAlignment: MainAxisAlignment.spaceBetween,
          children: [
            Icon(icon, size: 20, color: nx.accentPrimary),
            Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 18,
                    fontWeight: FontWeight.w700,
                    color: nx.textPrimary,
                  ),
                ),
                Text(
                  label,
                  style: TextStyle(fontSize: 12, color: nx.textSecondary),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}
