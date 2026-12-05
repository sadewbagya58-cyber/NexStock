import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../app/providers.dart';
import '../../../app/theme/nexstock_tokens.dart';
import '../../auth/application/auth_controller.dart';
import '../application/offline_sync_engine.dart';
import '../data/offline_storage_dao.dart';

class SyncCenterScreen extends ConsumerStatefulWidget {
  const SyncCenterScreen({super.key});

  @override
  ConsumerState<SyncCenterScreen> createState() => _SyncCenterScreenState();
}

class _SyncCenterScreenState extends ConsumerState<SyncCenterScreen> {
  OutboxSummaryCounts? _counts;
  List<OfflineOutboxCommandRecord> _outbox = const [];
  List<OfflineSyncConflictRecord> _conflicts = const [];
  List<OfflineInvoiceSummaryRecord> _invoices = const [];
  SyncRunResult? _lastSync;
  bool _syncing = false;
  String? _statusNote;

  @override
  void initState() {
    super.initState();
    Future.microtask(_load);
  }

  Future<void> _load() async {
    final auth = ref.read(authControllerProvider);
    final dao = ref.read(databaseRuntimeProvider).dao;
    final tenant = auth.selectedTenant;
    final branch = auth.selectedBranch;
    if (dao == null || tenant == null || branch == null) return;

    final counts = await dao.getOutboxCounts(tenant.tenantId);
    final outbox = await dao.listAllOutboxCommands(tenant.tenantId, limit: 40);
    final conflicts = await dao.listConflicts(tenantId: tenant.tenantId);
    final invoices = await dao.listLocalInvoices(
      tenantId: tenant.tenantId,
      branchId: branch.id,
    );

    if (mounted) {
      setState(() {
        _counts = counts;
        _outbox = outbox;
        _conflicts = conflicts;
        _invoices = invoices;
      });
    }
  }

  Future<void> _syncNow() async {
    final syncEngine = ref.read(databaseRuntimeProvider).syncEngine;
    if (syncEngine == null) return;
    setState(() {
      _syncing = true;
      _statusNote = null;
    });
    final res = await syncEngine.syncNow();
    if (res.deviceRevoked) {
      ref.read(authControllerProvider.notifier).markDeviceRevoked();
    } else if (res.lastError == null) {
      ref.read(authControllerProvider.notifier).markOfflineMode(false);
    }
    await _load();
    if (mounted) {
      setState(() {
        _syncing = false;
        _lastSync = res;
        _statusNote = res.lastError ??
            'Synced ${res.appliedCount} applied, ${res.duplicateCount} deduplicated, ${res.quarantinedCount} quarantined.';
      });
    }
  }

  Future<void> _resolveConflict(
    OfflineSyncConflictRecord conflict,
    String action,
  ) async {
    final syncEngine = ref.read(databaseRuntimeProvider).syncEngine;
    final auth = ref.read(authControllerProvider);
    if (syncEngine == null ||
        auth.selectedTenant == null ||
        auth.selectedBranch == null) {
      return;
    }
    setState(() => _syncing = true);
    try {
      await syncEngine.resolveConflictOnline(
        tenantId: auth.selectedTenant!.tenantId,
        branchId: auth.selectedBranch!.id,
        conflictId: conflict.id,
        action: action,
        notes: 'Resolved from NexStock Mobile Sync Center',
      );
      await _load();
    } catch (err) {
      if (mounted) {
        setState(() => _statusNote = 'Conflict resolution error: $err');
      }
    } finally {
      if (mounted) setState(() => _syncing = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authControllerProvider);
    final nx = context.nx;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Card(
            child: Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'Offline Outbox & Sync Center',
                          style: TextStyle(
                            fontSize: 17,
                            fontWeight: FontWeight.w700,
                            color: nx.textPrimary,
                          ),
                        ),
                      ),
                      Switch(
                        value: !auth.isOfflineSession,
                        onChanged: (online) {
                          ref
                              .read(authControllerProvider.notifier)
                              .markOfflineMode(!online);
                        },
                      ),
                    ],
                  ),
                  Text(
                    auth.isOfflineSession
                        ? 'Simulating / Operating Offline (Local Queue Mode)'
                        : 'Online Mode • Auto & Manual Sync Enabled',
                    style: TextStyle(fontSize: 12.5, color: nx.textSecondary),
                  ),
                  const SizedBox(height: 12),
                  if (_counts != null)
                    Wrap(
                      spacing: 8,
                      runSpacing: 8,
                      children: [
                        Chip(label: Text('Pending: ${_counts!.pending}')),
                        Chip(label: Text('In Flight: ${_counts!.inFlight}')),
                        Chip(label: Text('Synced: ${_counts!.synced}')),
                        Chip(
                          label: Text('Quarantined: ${_counts!.quarantined}'),
                        ),
                      ],
                    ),
                  if (_statusNote != null) ...[
                    const SizedBox(height: 10),
                    Text(
                      _statusNote!,
                      style: TextStyle(
                        fontSize: 12.5,
                        color: (_lastSync?.lastError != null)
                            ? nx.statusDanger
                            : nx.statusSuccess,
                      ),
                    ),
                  ],
                  const SizedBox(height: 12),
                  SizedBox(
                    width: double.infinity,
                    child: ElevatedButton.icon(
                      onPressed: _syncing || auth.isOfflineSession
                          ? null
                          : _syncNow,
                      icon: _syncing
                          ? const SizedBox(
                              width: 18,
                              height: 18,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: Colors.white,
                              ),
                            )
                          : const Icon(Icons.sync),
                      label: Text(_syncing ? 'Synchronizing...' : 'Sync Now'),
                    ),
                  ),
                ],
              ),
            ),
          ),
          if (_conflicts.isNotEmpty) ...[
            const SizedBox(height: 16),
            Text(
              'Sync Conflicts (${_conflicts.length})',
              style: TextStyle(
                fontSize: 16,
                fontWeight: FontWeight.w700,
                color: nx.statusDanger,
              ),
            ),
            const SizedBox(height: 8),
            ..._conflicts.map(
              (c) => Card(
                margin: const EdgeInsets.only(bottom: 10),
                child: Padding(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${c.commandType} • ${c.conflictCode} (${c.status})',
                        style: const TextStyle(fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '${c.localReferenceNumber ?? c.commandId} • ${c.details}',
                        style: TextStyle(fontSize: 12, color: nx.textSecondary),
                      ),
                      if (c.status == 'OPEN' || c.status == 'QUARANTINED') ...[
                        const SizedBox(height: 10),
                        Wrap(
                          spacing: 8,
                          children: [
                            OutlinedButton(
                              onPressed: auth.isOfflineSession || _syncing
                                  ? null
                                  : () => _resolveConflict(
                                        c,
                                        'ACCEPT_WITH_STOCK_OVERRIDE',
                                      ),
                              child: const Text('Stock Override'),
                            ),
                            OutlinedButton(
                              onPressed: auth.isOfflineSession || _syncing
                                  ? null
                                  : () => _resolveConflict(c, 'RETRY_REPLAY'),
                              child: const Text('Retry'),
                            ),
                            TextButton(
                              onPressed: auth.isOfflineSession || _syncing
                                  ? null
                                  : () => _resolveConflict(c, 'DISMISS'),
                              child: const Text('Dismiss'),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ],
          const SizedBox(height: 16),
          Text(
            'Local Receipts (${_invoices.length})',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: nx.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          ..._invoices.take(15).map(
                (inv) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    title: Text(inv.invoiceNumber),
                    subtitle: Text(
                      '${inv.currencyCode} ${inv.grandTotal} • ${inv.createdAt}',
                    ),
                    trailing: Text(
                      inv.syncState,
                      style: TextStyle(
                        fontSize: 11.5,
                        fontWeight: FontWeight.w700,
                        color: inv.syncState == 'SERVER_CONFIRMED'
                            ? nx.statusSuccess
                            : nx.statusWarning,
                      ),
                    ),
                  ),
                ),
              ),
          const SizedBox(height: 16),
          Text(
            'Outbox Queue (${_outbox.length})',
            style: TextStyle(
              fontSize: 16,
              fontWeight: FontWeight.w700,
              color: nx.textPrimary,
            ),
          ),
          const SizedBox(height: 8),
          ..._outbox.take(25).map(
                (cmd) => Card(
                  margin: const EdgeInsets.only(bottom: 8),
                  child: ListTile(
                    title: Text('#${cmd.localSeq} ${cmd.commandType}'),
                    subtitle: Text(
                      cmd.lastError ?? cmd.occurredAt,
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                    ),
                    trailing: Text(
                      cmd.status,
                      style: TextStyle(
                        fontWeight: FontWeight.w700,
                        color: cmd.status == 'SYNCED'
                            ? nx.statusSuccess
                            : (cmd.status == 'QUARANTINED'
                                ? nx.statusDanger
                                : nx.statusWarning),
                      ),
                    ),
                  ),
                ),
              ),
        ],
      ),
    );
  }
}
