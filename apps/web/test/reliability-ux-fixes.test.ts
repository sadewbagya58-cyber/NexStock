import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WEB_PUBLIC = resolve(__dirname, '../public');

describe('@nexstock/web — Reliability, Mouse Interaction & Navigation Performance Fixes', () => {
  const html = readFileSync(resolve(WEB_PUBLIC, 'index.html'), 'utf8');
  const offlineClientJs = readFileSync(resolve(WEB_PUBLIC, 'nexstock-offline-client.js'), 'utf8');

  describe('ISSUE 01 — Session Refresh & Header Connection Accuracy', () => {
    it('executes NexStockOfflineClient.refreshDesktopAccessToken safely when Tauri IPC throws or returns null', async () => {
      const storage = new Map<string, string>();
      let invokeBehavior: 'throw' | 'null' | 'ok' | 'expired' = 'throw';
      const sandbox: Record<string, unknown> = {
        console,
        Date,
        Promise,
        localStorage: {
          getItem: (k: string) => storage.get(k) ?? null,
          setItem: (k: string, v: string) => storage.set(k, String(v)),
          removeItem: (k: string) => storage.delete(k),
        },
        navigator: { onLine: true },
        window: {
          __TAURI_INTERNALS__: {
            invoke: async () => {
              if (invokeBehavior === 'throw') throw new Error('IPC bridge busy');
              if (invokeBehavior === 'null') return null;
              if (invokeBehavior === 'expired') return { ok: false, expired: true, temporaryError: false };
              return { ok: true, expired: false, token: 'fresh-jwt', user: { id: 'u1' } };
            },
          },
        },
      };
      sandbox.window = Object.assign(sandbox.window as object, sandbox);
      sandbox.globalThis = sandbox;
      vm.runInNewContext(offlineClientJs, sandbox);

      const client = (sandbox.window as { NexStockOfflineClient: {
        refreshDesktopAccessToken: (url: string) => Promise<{ ok: boolean; expired: boolean; temporaryError: boolean; token?: string }>;
      } }).NexStockOfflineClient;

      storage.set('nexstock_refresh_token', 'legacy-rt');
      invokeBehavior = 'throw';
      const errRes = await client.refreshDesktopAccessToken('https://api.example.test');
      expect(errRes.ok).toBe(false);
      expect(errRes.expired).toBe(false);
      expect(errRes.temporaryError).toBe(true);
      expect(storage.get('nexstock_refresh_token')).toBe('legacy-rt');

      invokeBehavior = 'null';
      const nullRes = await client.refreshDesktopAccessToken('https://api.example.test');
      expect(nullRes.expired).toBe(false);
      expect(nullRes.temporaryError).toBe(true);

      invokeBehavior = 'ok';
      const okRes = await client.refreshDesktopAccessToken('https://api.example.test');
      expect(okRes.ok).toBe(true);
      expect(okRes.token).toBe('fresh-jwt');
      expect(storage.has('nexstock_refresh_token')).toBe(false);
    });

    it('configures 35s Render cold-start tolerance, retry, and header sync indicator helpers', () => {
      const refreshStart = html.indexOf('async function refreshAccessToken(');
      const refreshEnd = html.indexOf('// Helper: Toast Notifications', refreshStart);
      const refreshBody = html.slice(refreshStart, refreshEnd);

      expect(refreshBody).toContain('35000');
      expect(refreshBody).toContain('warmProductionApiHealth(baseUrl)');
      expect(refreshBody).toContain('setTopbarSyncIndicator');
      expect(html).toContain('setTimeout(() => controller.abort(), 35000)');
      expect(html).not.toContain("state.currentView !== 'signin'");
      expect(html).toContain('function isAuthScreenActive()');
      expect(html).toContain('fastPathHadError');
      expect(html).toContain('viewCurrentlyFailed');
    });
  });

  describe('ISSUE 02 — Global Desktop Mouse Interaction & NexSelect Stability', () => {
    it('guards NexSelect MutationObserver against infinite renderList DOM churn loops', () => {
      const nsStart = html.indexOf('function syncNexSelectUI(');
      const nsEnd = html.indexOf('window.enhanceNexSelects', nsStart);
      const nsBody = html.slice(nsStart, nsEnd);

      expect(nsBody).toContain('_isMutatingNexSelectDom');
      expect(nsBody).toContain('syncSelectionOnly');
      expect(nsBody).toContain("closest('.nex-select-menu')");
      expect(nsBody).toContain("targetEl.tagName === 'SELECT'");
    });

    it('protects async-picker popovers, modals, hover hitboxes, and user-select specificity', () => {
      expect(html).toContain('pointerDownInsidePicker');
      expect(html).toContain('resultsEl.tabIndex = -1');
      expect(html).toContain('.modal-overlay.active');
      expect(html).toContain('hasActiveInteractiveOverlayOrEdit()');
      expect(html).not.toContain('refreshNexSelect(');
      expect(html).toContain('main.main-content label.btn');
    });
  });

  describe('ISSUE 03 — Stale-While-Revalidate View Caching & Scoped Invalidation', () => {
    it('evaluates tenant-scoped cache TTLs and selective mutation invalidation accurately at runtime', () => {
      const cacheStart = html.indexOf('const inFlightGetRequests = new Map();');
      const cacheEnd = html.indexOf('function clearTenantViewCache()', cacheStart);
      const cacheSnippet = html.slice(cacheStart, cacheEnd);

      const sandbox: Record<string, unknown> = {
        Map,
        Set,
        Array,
        Date,
        String,
        state: {
          tenantId: 't1',
          branchId: 'b1',
          warehouseId: 'w1',
          userRole: 'TENANT_OWNER',
        },
        clearTenantViewCache: () => {},
      };
      vm.runInNewContext(cacheSnippet, sandbox);
      const { setViewCache, getViewCache, invalidateTenantViewCacheForMutation } = sandbox as {
        setViewCache: (k: string, d: unknown) => void;
        getViewCache: (k: string, ttl?: number) => { data: unknown; isFresh: boolean } | null;
        invalidateTenantViewCacheForMutation: (ep: string) => void;
      };

      setViewCache('products', ['p1']);
      setViewCache('pos-checkout::w1', true);
      setViewCache('branches:all', ['b1']);

      expect(getViewCache('products', 90000)?.isFresh).toBe(true);
      expect(getViewCache('pos-checkout::w1', 60000)?.isFresh).toBe(true);

      // Sale mutation must invalidate pos-checkout::w1 and products while preserving unrelated branches:all
      invalidateTenantViewCacheForMutation('/v1/pos/sales');
      expect(getViewCache('pos-checkout::w1', 60000)).toBeNull();
      expect(getViewCache('products', 90000)).toBeNull();
      expect(getViewCache('branches:all', 90000)?.isFresh).toBe(true);
    });

    it('enables HTML view cache painting across views and throttles POS snapshot background sync', () => {
      const rvStart = html.indexOf('function renderView(viewName');
      const rvEnd = html.indexOf('switch (viewName)', rvStart);
      const rvHeader = html.slice(rvStart, rvEnd);

      expect(rvHeader).toContain('paintCachedHtmlIfPresent(viewName, container)');
      expect(rvHeader).not.toContain("viewName !== 'dashboard' && viewName !== 'products'");
      expect(html).toContain('_lastSnapshotSyncMap');

      const prodStart = html.indexOf('async function renderProductsView(');
      const prodEnd = html.indexOf('function filterProductsTable', prodStart);
      const prodBody = html.slice(prodStart, prodEnd);
      expect(prodBody).not.toContain('state.posCachedProducts = null');
    });
  });
});
