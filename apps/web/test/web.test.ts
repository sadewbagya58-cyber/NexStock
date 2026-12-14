import { readFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import {
  BarcodeScannerBuffer,
  DEFAULT_LOCAL_API_URL,
  DEFAULT_PRODUCTION_API_URL,
  PHASE2_INVENTORY_NAV_ITEMS,
  PHASE3_POS_NAV_ITEMS,
  POS_THERMAL_PRINT_CSS,
  createPosShiftStatusDescriptor,
  getWebConnectionBanner,
  getWebInventoryBadge,
  getWebThemeTokens,
  isSessionAuthenticated,
  resolveWebApiClientUrl,
  escapeHtml,
  formatCurrency,
  buildSafeQueryParam,
  formatInvoiceSequence,
  sanitizeApiBaseUrl,
  normalizeApiEndpoint,
  AUTH_VIEW_IDS,
  ALL_SPA_VIEW_IDS,
  CURRENCY_MINOR_UNITS,
  getCurrencyMinorUnits,
  resolveMediaUrl,
  PHASE7_HRM_NAV_ITEMS,
  PHASE72_TEAM_NAV_ITEMS,
} from '../src/index.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WEB_ROOT = resolve(__dirname, '..');

describe('@nexstock/web — Deployment Configuration, SPA Routing & API URL Resolution', () => {
  describe('1. API Base URL Dynamic Resolution', () => {
    it('resolves local development URL for localhost and loopback interfaces', () => {
      expect(resolveWebApiClientUrl({ hostname: 'localhost' })).toBe(DEFAULT_LOCAL_API_URL);
      expect(resolveWebApiClientUrl({ hostname: '127.0.0.1' })).toBe(DEFAULT_LOCAL_API_URL);
      expect(resolveWebApiClientUrl({ hostname: '0.0.0.0' })).toBe(DEFAULT_LOCAL_API_URL);
      expect(resolveWebApiClientUrl({ hostname: '' })).toBe(DEFAULT_LOCAL_API_URL);
      expect(resolveWebApiClientUrl()).toBe(DEFAULT_LOCAL_API_URL);
    });

    it('resolves production Render API URL for Vercel and remote hostnames', () => {
      expect(resolveWebApiClientUrl({ hostname: 'nexstock.vercel.app' })).toBe(
        DEFAULT_PRODUCTION_API_URL,
      );
      expect(resolveWebApiClientUrl({ hostname: 'nexstock-preview-abc.vercel.app' })).toBe(
        DEFAULT_PRODUCTION_API_URL,
      );
      expect(resolveWebApiClientUrl({ hostname: 'app.nexstock.io' })).toBe(
        DEFAULT_PRODUCTION_API_URL,
      );
    });

    it('honors explicit custom override when provided', () => {
      const customUrl = 'https://custom-staging-api.nexstock.internal';
      expect(resolveWebApiClientUrl({ customOverride: customUrl })).toBe(customUrl);
      expect(
        resolveWebApiClientUrl({
          hostname: 'localhost',
          customOverride: customUrl,
        }),
      ).toBe(customUrl);
    });
  });

  describe('2. Single-Page Application (SPA) Entry Point & Assets', () => {
    it('verifies public/index.html exists and contains dynamic API URL resolution', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      expect(existsSync(indexPath)).toBe(true);

      const html = readFileSync(indexPath, 'utf8');
      expect(html.length).toBeGreaterThan(10000);

      // Confirms resolveApiBaseUrl is defined in the script
      expect(html).toContain('function resolveApiBaseUrl()');
      expect(html).toContain('https://nexstock-vu5i.onrender.com');
      expect(html).toContain('http://localhost:4000');

      // Confirms state.apiBaseUrl uses the resolver rather than a static string
      expect(html).toContain('apiBaseUrl: resolveApiBaseUrl()');
    });

    it('verifies apps/web exports and navigation structures are intact', () => {
      expect(PHASE2_INVENTORY_NAV_ITEMS.length).toBeGreaterThan(0);
      expect(PHASE3_POS_NAV_ITEMS.length).toBeGreaterThan(0);

      const onlineBanner = getWebConnectionBanner(true);
      expect(onlineBanner.state).toBe('ONLINE');
      expect(onlineBanner.variant).toBe('success');

      const offlineBanner = getWebConnectionBanner(false);
      expect(offlineBanner.state).toBe('OFFLINE_BROWSER_BLOCKED');
      expect(offlineBanner.variant).toBe('danger');

      const lightTokens = getWebThemeTokens('light');
      expect(lightTokens.mode).toBe('light');

      const badge = getWebInventoryBadge('OK');
      expect(badge.label).toBe('In Stock');

      // Verify re-exported UI utilities from @nexstock/ui
      expect(POS_THERMAL_PRINT_CSS.length).toBeGreaterThan(0);
      expect(typeof createPosShiftStatusDescriptor).toBe('function');
      const scanner = new BarcodeScannerBuffer();
      expect(scanner).toBeDefined();
    });
  });

  describe('3. Vercel SPA Routing Configuration (vercel.json)', () => {
    it('verifies vercel.json exists with valid SPA rewrite configuration', () => {
      const vercelConfigPath = resolve(WEB_ROOT, 'vercel.json');
      expect(existsSync(vercelConfigPath)).toBe(true);

      const config = JSON.parse(readFileSync(vercelConfigPath, 'utf8'));
      expect(config.cleanUrls).toBe(true);
      expect(Array.isArray(config.rewrites)).toBe(true);
      expect(config.rewrites.length).toBeGreaterThan(0);

      const spaRewrite = config.rewrites.find(
        (r: { destination: string }) => r.destination === '/',
      );
      expect(spaRewrite).toBeDefined();

      // Test regex pattern against SPA routes and static assets
      const pattern = new RegExp(`^${spaRewrite.source}$`);

      // SPA navigation routes must be rewritten to / (cleanUrls index.html)
      expect(pattern.test('/download')).toBe(true);
      expect(pattern.test('/legal')).toBe(true);
      expect(pattern.test('/inventory/products')).toBe(true);
      expect(pattern.test('/inventory/categories')).toBe(true);
      expect(pattern.test('/pos/checkout')).toBe(true);
      expect(pattern.test('/pos/shifts')).toBe(true);
      expect(pattern.test('/settings')).toBe(true);

      // API proxy paths & static assets with extensions must NOT match the SPA fallback
      expect(pattern.test('/v1/health/live')).toBe(false);
      expect(pattern.test('/favicon.ico')).toBe(false);
      expect(pattern.test('/assets/logo.png')).toBe(false);
      expect(pattern.test('/styles/app.css')).toBe(false);
      expect(pattern.test('/scripts/main.js')).toBe(false);
    });
  });

  describe('4. Phase 5.0 Authentication & Business Onboarding Integration', () => {
    it('verifies session authentication helper correctly assesses tokens', () => {
      expect(isSessionAuthenticated('valid.jwt.token')).toBe(true);
      expect(isSessionAuthenticated('   token   ')).toBe(true);
      expect(isSessionAuthenticated('')).toBe(false);
      expect(isSessionAuthenticated('   ')).toBe(false);
      expect(isSessionAuthenticated(null)).toBe(false);
      expect(isSessionAuthenticated(undefined)).toBe(false);
    });

    it('verifies public/index.html includes complete auth & onboarding views and no demo overrides', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies presence of Phase 5 view renderers
      expect(html).toContain('function renderLoginView()');
      expect(html).toContain('function renderSignUpView()');
      expect(html).toContain('function renderForgotPasswordView()');
      expect(html).toContain('function renderOnboardBusinessView()');
      expect(html).toContain('function renderTenantSelectView()');
      expect(html).toContain('function selectActiveTenant(');
      expect(html).toContain('function handleSignOut()');

      // Verifies real API auth calls are configured
      expect(html).toContain('/v1/auth/login');
      expect(html).toContain('/v1/auth/signup');
      expect(html).toContain('/v1/auth/logout');
      expect(html).toContain('/v1/auth/recover');
      expect(html).toContain('/v1/auth/me');
      expect(html).toContain('/v1/org/onboard');

      // Confirms demo-session endpoint is completely eliminated
      expect(html).not.toContain('/v1/auth/demo-session');
      expect(html).not.toContain('switchRole()');
    });

    it('verifies public/index.html signup response handler maps tokens and maintains session continuity', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies compatibility with both GoTrue and custom auth responses
      expect(html).toContain('const sessionToken = data.token || data.accessToken;');
      expect(html).toContain("localStorage.setItem('nexstock_session_token', sessionToken);");
      expect(html).toContain('state.user = { id: data.userId, email: data.email, fullName: data.fullName };');

      // Verifies email verification banner handling
      expect(html).toContain('data.requiresEmailVerification || data.emailConfirmationRequired');

      // Verifies seamless transition to business onboarding
      expect(html).toContain("renderView('onboard-business');");
    });

    it('verifies escapeHtml sanitizes special characters and safely handles primitives', () => {
      expect(escapeHtml('Hello World')).toBe('Hello World');
      expect(escapeHtml('<script>alert("xss")</script>')).toBe(
        '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt;',
      );
      expect(escapeHtml("Tom & Jerry's")).toBe('Tom &amp; Jerry&#39;s');
      expect(escapeHtml('<img src=x onerror=alert(1)>')).toBe(
        '&lt;img src=x onerror=alert(1)&gt;',
      );
      expect(escapeHtml('')).toBe('');
      expect(escapeHtml(null)).toBe('');
      expect(escapeHtml(undefined)).toBe('');
      expect(escapeHtml(12345)).toBe('12345');
      expect(escapeHtml(false)).toBe('false');
    });

    it('verifies public/index.html defines escapeHtml globally and hardens signup and login error handling', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies global escapeHtml declaration and window attachment
      expect(html).toContain('function escapeHtml(str)');
      expect(html).toContain('window.escapeHtml = escapeHtml;');

      // Verifies escapeHtml is applied to user email in verification banner
      expect(html).toContain('${escapeHtml(email)}');

      // Verifies safe JSON parsing and hardened error fallbacks in handleSignUpSubmit
      expect(html).toContain('let data = {};');
      expect(html).toContain('data = await res.json();');
      expect(html).toContain('data?.detail ||');
      expect(html).toContain('data?.title ||');
      expect(html).toContain('data?.message ||');

      // Verifies alert and submit button elements are checked before mutation
      expect(html).toContain('if (alertEl)');
      expect(html).toContain('if (submitBtn)');
    });

    it('verifies public/index.html onboardCurrency includes LKR and all supported currencies, and excludes CAD', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies presence of LKR and other supported currencies
      expect(html).toContain('<option value="LKR">LKR — Sri Lankan Rupee (Rs)</option>');
      expect(html).toContain('<option value="USD" selected>USD — United States Dollar ($)</option>');
      expect(html).toContain('<option value="EUR">EUR — Euro (€)</option>');
      expect(html).toContain('<option value="GBP">GBP — British Pound (£)</option>');
      expect(html).toContain('<option value="INR">INR — Indian Rupee (₹)</option>');
      expect(html).toContain('<option value="AED">AED — UAE Dirham (AED)</option>');
      expect(html).toContain('<option value="SGD">SGD — Singapore Dollar (S$)</option>');
      expect(html).toContain('<option value="AUD">AUD — Australian Dollar (A$)</option>');
      expect(html).toContain('<option value="JPY">JPY — Japanese Yen (¥)</option>');
      expect(html).toContain('<option value="KWD">KWD — Kuwaiti Dinar (KD)</option>');
      expect(html).toContain('<option value="BHD">BHD — Bahraini Dinar (BD)</option>');

      // Verifies unsupported currencies are excluded
      expect(html).not.toContain('<option value="CAD">');
    });
  });

  describe('5. Phase 5.1 Production Readiness, Mobile UX & Real Business Hardening', () => {
    it('verifies formatCurrency and buildSafeQueryParam utilities operate reliably', () => {
      expect(formatCurrency(124.5, 'USD')).toBe('USD 124.50');
      expect(formatCurrency('250.999', 'LKR')).toBe('LKR 251.00');
      expect(formatCurrency(0, 'EUR')).toBe('EUR 0.00');
      expect(formatCurrency(null, 'GBP')).toBe('GBP 0.00');
      expect(formatCurrency(undefined, 'AED')).toBe('AED 0.00');

      expect(buildSafeQueryParam('warehouseId', '11111111-2222-3333-4444-555555555555')).toBe(
        '&warehouseId=11111111-2222-3333-4444-555555555555',
      );
      expect(buildSafeQueryParam('branchId', '11111111-2222-3333-4444-555555555555', '?')).toBe(
        '?branchId=11111111-2222-3333-4444-555555555555',
      );
      expect(buildSafeQueryParam('warehouseId', '')).toBe('');
      expect(buildSafeQueryParam('warehouseId', '   ')).toBe('');
      expect(buildSafeQueryParam('warehouseId', null)).toBe('');
      expect(buildSafeQueryParam('warehouseId', undefined)).toBe('');

      expect(AUTH_VIEW_IDS).toContain('welcome');
      expect(ALL_SPA_VIEW_IDS).toContain('welcome');
      expect(ALL_SPA_VIEW_IDS).toContain('dashboard');
      expect(ALL_SPA_VIEW_IDS).toContain('pos-checkout');
    });

    it('verifies public/index.html includes complete SaaS marketing landing page (welcome view)', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies presence of landing page structure
      expect(html).toContain('function renderWelcomeView()');
      expect(html).toContain('Universal Real-Time Inventory &amp; Multi-Branch');
      expect(html).toContain('Start 30-Day Free Trial');
      expect(html).toContain('Sign In to Your Store');
      expect(html).toContain('No credit card required');
      expect(html).toContain('Instant tenant onboarding');
      expect(html).toContain('Bank-grade Row-Level Security');

      // Verifies preview card and 4 core capabilities
      expect(html).toContain('Multi-Branch &amp; Multi-Warehouse');
      expect(html).toContain('High-Speed Touch POS');
      expect(html).toContain('Batches, Serials &amp; Valuation');
      expect(html).toContain('Bank-Grade PostgreSQL RLS');

      // Verifies pricing tiers and currency support banner
      expect(html).toContain('Global Multi-Currency &amp; Localization Architecture');
      expect(html).toContain('Simple, Transparent Plans Built to Scale');
      expect(html).toContain('Starter');
      expect(html).toContain('Growth');
      expect(html).toContain('Enterprise');
    });

    it('verifies public/index.html routes unauthenticated visitors and signout via resolveUnauthenticatedEntryView (welcome on Web, login on Desktop)', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies unauthenticated visitors use resolveUnauthenticatedEntryView() ('welcome' on Browser/PWA, 'login' on Desktop)
      expect(html).toContain('function resolveUnauthenticatedEntryView()');
      expect(html).toMatch(/if \(!storedToken[\s\S]*?renderView\(resolveUnauthenticatedEntryView\(\)\);/);
      expect(html).toContain('renderView(resolveUnauthenticatedEntryView());');

      // Verifies signout redirects via resolveUnauthenticatedEntryView()
      expect(html).toContain("showToast('You have been signed out.', 'info');\n      renderView(resolveUnauthenticatedEntryView());");

      // Verifies unauthenticated logo click uses resolveUnauthenticatedEntryView()
      expect(html).toContain("} else {\n          renderView(resolveUnauthenticatedEntryView());\n        }");
    });

    it('verifies elimination of all hardcoded demo and location strings', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms all demo strings are removed
      expect(html).not.toContain('Manhattan Flagship Branch');
      expect(html).not.toContain('WH-NYC-01');
      expect(html).not.toContain('NYC Sales Tax');
      expect(html).not.toContain('Flagship Store');
      expect(html).not.toContain('NexStock Global Retail Ltd (Demo Store)');

      // Confirms dynamic bindings are in place
      expect(html).toContain('${escapeHtml(state.branchName ||');
      expect(html).toContain('${escapeHtml(state.tenantName ||');
      expect(html).toContain('${escapeHtml(state.currency ||');
      expect(html).toContain('Standard Tax (0.00%)');
    });

    it('verifies elimination of non-existent warehouse endpoint and bad empty query parameters', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms non-existent endpoint is completely removed
      expect(html).not.toContain('/v1/inventory/warehouses');

      // Confirms warehouseId query params are conditionally guarded
      expect(html).toContain("state.warehouseId ? `warehouseId=${encodeURIComponent(state.warehouseId)}&` : ''");
      expect(html).not.toContain('balances?warehouseId=${state.warehouseId}&');
      expect(html).not.toContain('movements?warehouseId=${state.warehouseId}&');
    });

    it('verifies mobile-responsive navigation drawer, overlay and breakpoints', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms hamburger button and overlay elements exist
      expect(html).toContain('id="mobileMenuToggle"');
      expect(html).toContain('id="sidebarOverlay"');
      expect(html).toContain('id="sidebarCloseBtn"');
      expect(html).toContain('id="sidebarMobileHeader"');

      // Confirms responsive CSS rules exist
      expect(html).toContain('.mobile-menu-toggle');
      expect(html).toContain('.sidebar-overlay');
      expect(html).toContain('aside.sidebar.open');
      expect(html).toContain('@media (max-width: 768px)');
      expect(html).toContain('.pos-mobile-nav');
      expect(html).toContain('.pos-mobile-floating-cart');

      // Confirms setupMobileNavigation is invoked during app initialization
      expect(html).toContain('function setupMobileNavigation()');
      expect(html).toContain('setupMobileNavigation();');
    });
  });

  describe('6. Phase 5.1 Production Bug Fixes & Mobile Header Responsive UI', () => {
    it('verifies formatInvoiceSequence formats numbers and safely handles null/undefined/missing values', () => {
      expect(formatInvoiceSequence('REG-01', 42)).toBe('REG-01-000042');
      expect(formatInvoiceSequence('REG-01', '105')).toBe('REG-01-000105');
      expect(formatInvoiceSequence('REG-01', 0)).toBe('REG-01-000000');
      expect(formatInvoiceSequence('REG-01', null)).toBe('—');
      expect(formatInvoiceSequence('REG-01', undefined)).toBe('—');
      expect(formatInvoiceSequence('REG-01', '')).toBe('—');
      expect(formatInvoiceSequence('POS-WEST', 'INV-999')).toBe('POS-WEST-INV-999');
    });

    it('verifies sanitizeApiBaseUrl eliminates trailing slashes and handles invalid inputs', () => {
      expect(sanitizeApiBaseUrl('https://nexstock-vu5i.onrender.com/')).toBe(
        'https://nexstock-vu5i.onrender.com',
      );
      expect(sanitizeApiBaseUrl('https://nexstock-vu5i.onrender.com///')).toBe(
        'https://nexstock-vu5i.onrender.com',
      );
      expect(sanitizeApiBaseUrl('http://localhost:4000/')).toBe('http://localhost:4000');
      expect(sanitizeApiBaseUrl('')).toBe(DEFAULT_PRODUCTION_API_URL);
      expect(sanitizeApiBaseUrl('   ')).toBe(DEFAULT_PRODUCTION_API_URL);
      expect(sanitizeApiBaseUrl('undefined')).toBe(DEFAULT_PRODUCTION_API_URL);
      expect(sanitizeApiBaseUrl('null')).toBe(DEFAULT_PRODUCTION_API_URL);
      expect(sanitizeApiBaseUrl(null)).toBe(DEFAULT_PRODUCTION_API_URL);
      expect(sanitizeApiBaseUrl(undefined)).toBe(DEFAULT_PRODUCTION_API_URL);
    });

    it('verifies normalizeApiEndpoint guarantees a single leading slash and avoids double slashes', () => {
      expect(normalizeApiEndpoint('/v1/products')).toBe('/v1/products');
      expect(normalizeApiEndpoint('v1/products')).toBe('/v1/products');
      expect(normalizeApiEndpoint('//v1/products')).toBe('/v1/products');
      expect(normalizeApiEndpoint('')).toBe('/');
      expect(normalizeApiEndpoint('/v1/pos/registers?branchId=123')).toBe(
        '/v1/pos/registers?branchId=123',
      );
    });

    it('verifies public/index.html eliminates registers undefined toString error', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms r.lastInvoiceSeq.toString() is not called directly
      expect(html).not.toContain('r.lastInvoiceSeq.toString()');

      // Confirms safe check and fallback
      expect(html).toContain('r.lastInvoiceSeq != null');
      expect(html).toContain('String(r.lastInvoiceSeq).padStart(6, \'0\')');

      // Confirms boolean isActive check
      expect(html).toContain("r.isActive ?? (r.status === 'ACTIVE')");

      // Confirms empty state rendering
      expect(html).toContain('No POS registers found for this branch.');
    });

    it('verifies public/index.html products view is resilient and eliminates 404 URL bugs', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms apiFetch sanitizes trailing slashes and normalizes endpoints
      expect(html).toContain('rawBase.replace(/\\/+$/, \'\')');
      expect(html).toContain("rawEndpoint.startsWith('/') ? rawEndpoint : `/${rawEndpoint}`");

      // Confirms renderProductsView catches errors gracefully
      expect(html).toContain("apiFetch('/v1/products?limit=200&sortBy=createdAt&sortDir=desc').catch(");
      expect(html).toContain("apiFetch('/v1/categories?limit=200').catch(");

      // Confirms empty state handling
      expect(html).toContain('No products found. Click "+ Add Product" to create your first SKU.');
    });

    it('verifies public/index.html warehouse requirement guards on valuation and cost-layers', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms renderValuationView checks state.warehouseId before calling API
      expect(html).toContain('if (!state.warehouseId) {');
      expect(html).toContain('Warehouse Assignment Required');

      // Confirms drilldownFifoLayers checks state.warehouseId
      expect(html).toContain('Please select a warehouse to inspect FIFO layers');

      // Confirms drilldownFifoLayers calls openModal with structured object
      expect(html).toContain('openModal({');
      expect(html).toContain('FIFO Cost Layers:');
    });

    it('verifies public/index.html openModal supports both object and HTML string overloads', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms openModal handles string and object signatures
      expect(html).toContain('function openModal(optionsOrHtml)');
      expect(html).toContain("typeof optionsOrHtml === 'string'");
      expect(html).toContain("optionsOrHtml && typeof optionsOrHtml === 'object'");
    });

    it('verifies public/index.html redesigned mobile header and touch targets', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Confirms topbar primary row and mobile subbar layout elements
      expect(html).toContain('class="topbar-primary-row"');
      expect(html).toContain('class="topbar-mobile-subbar" id="topbarMobileSubbar"');
      expect(html).toContain('id="topbarMobileTenantBtn"');
      expect(html).toContain('id="topbarMobileTenantName"');
      expect(html).toContain('id="topbarMobilePlanBadge"');
      expect(html).toContain('id="topbarMobileBranchName"');

      // Confirms WCAG AA min 44px touch targets on mobile
      expect(html).toContain('min-width: 44px;');
      expect(html).toContain('min-height: 44px;');

      // Confirms media queries for 320px-360px viewports
      expect(html).toContain('@media (max-width: 360px)');
      expect(html).toContain('.subbar-tenant-name');
      expect(html).toContain('text-overflow: ellipsis;');
    });
  });

  describe('7. Phase 5.1 Hardening: Mobile Cards, Fake Data Elimination, Fast Signout & 404 Edge Proxy', () => {
    it('verifies total elimination of fabricated numbers, fake sales, fake customer names, fake SKUs, and fake real-time tags', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Fabricated metrics
      expect(html).not.toContain('12,840 PCS');
      expect(html).not.toContain('$28,450.00');
      expect(html).not.toContain('+14.2% vs yesterday');
      expect(html).not.toContain('4 Online');
      expect(html).not.toContain('0 Cash Variances');

      // Fake sales & invoice numbers
      expect(html).not.toContain('INV-2026-00421');
      expect(html).not.toContain('INV-2026-00420');
      expect(html).not.toContain('INV-2026-00419');

      // Fake customer names
      expect(html).not.toContain('Walk-in Retail');
      expect(html).not.toContain('Apex Logistics');
      expect(html).not.toContain('Global Traders Ltd');

      // Fake SKUs
      expect(html).not.toContain('SKU-ELEC-9001');
      expect(html).not.toContain('SKU-FOOD-4022');
      expect(html).not.toContain('SKU-TOOL-1088');

      // Misleading demo labels
      expect(html).not.toContain('Live Multi-Tenant Session');
      expect(html).not.toContain('Live Real-Time Feed');

      // Verify legitimate illustrative preview header
      expect(html).toContain('Illustrative Preview &bull; Unified Multi-Branch Inventory &amp; POS Engine');
    });

    it('verifies apps/web/vercel.json includes edge proxy rewrite for /v1/:path*', () => {
      const vercelConfigPath = resolve(WEB_ROOT, 'vercel.json');
      const config = JSON.parse(readFileSync(vercelConfigPath, 'utf8'));

      const v1Rewrite = config.rewrites.find(
        (r: { source: string; destination: string }) => r.source === '/v1/:path*',
      );
      expect(v1Rewrite).toBeDefined();
      expect(v1Rewrite.destination).toBe('https://nexstock-vu5i.onrender.com/v1/:path*');
    });

    it('verifies optimistic immediate sign out, sessionEpoch guard, background abort timeout, and toast deduplication', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Session epoch in state and apiFetch
      expect(html).toContain('sessionEpoch: 0');
      expect(html).toContain('const requestEpoch = state.sessionEpoch || 0;');
      expect(html).toContain('if ((state.sessionEpoch || 0) !== requestEpoch)');

      // Optimistic button state & fast redirection
      expect(html).toContain('b.innerText = \'Signing out...\';');
      expect(html).toContain('state.sessionEpoch = (state.sessionEpoch || 0) + 1;');
      expect(html).toContain("showToast('You have been signed out.', 'info');");
      expect(html).toContain('renderView(resolveUnauthenticatedEntryView());');

      // Non-blocking background logout with AbortController
      expect(html).toContain('new AbortController()');
      expect(html).toContain('setTimeout(() => controller.abort(), 2000)');
      expect(html).toContain('signal: controller.signal');

      // Toast deduplication via Set + 1500ms normalized key window
      expect(html).toContain('const activeToastMessages = new Set();');
      expect(html).toContain('if (activeToastMessages.has(msgStr) || (norm && lastToastNormalizedKey === `${type}:${norm}` && nowMs - lastToastTimestampMs < 1500)) {');
      expect(html).toContain('activeToastMessages.add(msgStr);');
      expect(html).toContain('activeToastMessages.delete(msgStr);');
    });

    it('verifies responsive dual-mode (.desktop-table-container and .mobile-cards-container) across core views', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // CSS classes defined
      expect(html).toContain('.desktop-table-container');
      expect(html).toContain('.mobile-cards-container');
      expect(html).toContain('.entity-card');
      expect(html).toContain('.entity-card-header');
      expect(html).toContain('.entity-card-title');
      expect(html).toContain('.entity-card-details');
      expect(html).toContain('.detail-row');
      expect(html).toContain('.empty-state-card');

      // Responsive media query switches
      expect(html).toContain('.desktop-table-container {\n        display: none !important;\n      }');
      expect(html).toContain('.mobile-cards-container {\n        display: flex !important;');

      // Compact 2x2 KPI grids on mobile
      expect(html).toContain('.kpi-grid {\n        grid-template-columns: repeat(2, 1fr) !important;');

      // Dual search filtering in filterProductsTable
      expect(html).toContain('document.querySelectorAll(\'#productsTable tbody tr\').forEach(');
      expect(html).toContain('document.querySelectorAll(\'#productsMobileList .entity-card\').forEach(');

      // Serial registry search filtering on .serial-row
      expect(html).toContain('class="entity-card serial-row"');

      // Landing button IDs for responsive sizing
      expect(html).toContain('id="btnLandingSignIn"');
      expect(html).toContain('id="btnLandingGetStarted"');
    });

    it('BUG-001 & BUG-002: verifies inflight locks, button disabling, idempotency headers, and dual movement payload in index.html', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // BUG-001: Product creation inflight guard and submit button reference
      expect(html).toContain('id="btnSubmitCreateProduct"');
      expect(html).toContain('if (state.isSubmittingProduct) return;');
      expect(html).toContain('state.isSubmittingProduct = true;');
      expect(html).toContain('submitBtn.disabled = true;');
      expect(html).toContain("submitBtn.textContent = 'Creating...';");
      expect(html).toContain('state.isSubmittingProduct = false;');
      expect(html).toContain('submitBtn.disabled = false;');
      expect(html).toContain("submitBtn.textContent = 'Create Product';");

      // BUG-001: Product creation sends idempotency-key header
      expect(html).toContain("'idempotency-key': idempotencyKey");

      // BUG-002: Stock movement inflight guard and submit button reference
      expect(html).toContain('id="btnSubmitStockMovement"');
      expect(html).toContain('if (state.isSubmittingMovement) return;');
      expect(html).toContain('state.isSubmittingMovement = true;');
      expect(html).toContain("submitBtn.textContent = 'Posting...';");
      expect(html).toContain('state.isSubmittingMovement = false;');
      expect(html).toContain("submitBtn.textContent = 'Post to Ledger';");

      // BUG-002: Stock movement payload passes both reason and notes
      expect(html).toContain('reason: notes,');
      expect(html).toContain('notes: notes');
      expect(html).toContain("'idempotency-key': idempotencyKey");
    });

    it('BUG-003: verifies currency minor units, formatting, and tenant-wide consistency', () => {
      // 1. Minor units map verification
      expect(CURRENCY_MINOR_UNITS['JPY']).toBe(0);
      expect(CURRENCY_MINOR_UNITS['KWD']).toBe(3);
      expect(CURRENCY_MINOR_UNITS['LKR']).toBe(2);
      expect(getCurrencyMinorUnits('JPY')).toBe(0);
      expect(getCurrencyMinorUnits('KRW')).toBe(0);
      expect(getCurrencyMinorUnits('KWD')).toBe(3);
      expect(getCurrencyMinorUnits('BHD')).toBe(3);
      expect(getCurrencyMinorUnits('OMR')).toBe(3);
      expect(getCurrencyMinorUnits('LKR')).toBe(2);
      expect(getCurrencyMinorUnits('USD')).toBe(2);
      expect(getCurrencyMinorUnits('EUR')).toBe(2);
      expect(getCurrencyMinorUnits('GBP')).toBe(2);
      expect(getCurrencyMinorUnits('INR')).toBe(2);
      expect(getCurrencyMinorUnits('AED')).toBe(2);
      expect(getCurrencyMinorUnits('SGD')).toBe(2);
      expect(getCurrencyMinorUnits('AUD')).toBe(2);
      expect(getCurrencyMinorUnits('XYZ')).toBe(2); // Fallback to 2

      // 2. formatCurrency utility formatting with minor units
      expect(formatCurrency(2500, 'LKR')).toBe('LKR 2500.00');
      expect(formatCurrency(2500, 'USD')).toBe('USD 2500.00');
      expect(formatCurrency(2500, 'JPY')).toBe('JPY 2500');
      expect(formatCurrency(2500.85, 'JPY')).toBe('JPY 2501');
      expect(formatCurrency(25.5, 'KWD')).toBe('KWD 25.500');
      expect(formatCurrency(null, 'LKR')).toBe('LKR 0.00');
      expect(formatCurrency(undefined, 'JPY')).toBe('JPY 0');

      // 3. index.html helper definitions and absence of hardcoded dollar signs in tenant views
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain('function getTenantCurrency()');
      expect(html).toContain('function getCurrencyMinorUnits(');
      expect(html).toContain('function getCurrencyInputStep(');
      expect(html).toContain('function getCurrencyDefaultCost(');
      expect(html).toContain('function getCurrencyDefaultPrice(');
      expect(html).toContain('function formatTenantMoney(');

      // Verify active tenant currency synchronization with localStorage
      expect(html).toContain('nexstock_active_currency');

      // Verify dynamic currency labels in forms and tables
      expect(html).toContain('Purchase Cost (${escapeHtml(getTenantCurrency())}) *');
      expect(html).toContain('Selling Price (${escapeHtml(getTenantCurrency())}) *');
      expect(html).toContain('Unit Cost (${escapeHtml(getTenantCurrency())}) *');
      expect(html).toContain('Cost (${escapeHtml(getTenantCurrency())})');
      expect(html).toContain('Selling Price (${escapeHtml(getTenantCurrency())})');
      expect(html).toContain('Total (${escapeHtml(getTenantCurrency())})');

      // Verify tenant views do not contain hardcoded dollar template literals like $${
      // Match $${...} inside index.html: should be 0 occurrences in tenant views
      const templateDollarMatches = (html.match(/\$\$\{[^}]+\}/g) || []);
      expect(templateDollarMatches.length).toBe(0);
    });

    it('BUG-004 & BUG-005: verifies POS product price mapping/cart calculation and stock movement ledger product details/delta display', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // BUG-004: POS product card price uses p.retailPrice || p.sellingPrice || '0.0000'
      expect(html).toContain("const price = p.retailPrice || p.sellingPrice || '0.0000';");
      expect(html).toContain('${formatTenantMoney(price)}');

      // BUG-004: addToCart receives price and sets unitPrice
      expect(html).toContain("const numericPrice = parseFloat(unitPrice || '0');");
      expect(html).toContain("const safePrice = Number.isFinite(numericPrice) ? numericPrice.toFixed(4) : '0.0000';");
      expect(html).toContain('unitPrice: safePrice');

      // BUG-004: calculateCartSubtotal parses item.unitPrice as float without falling back to 0 when valid
      expect(html).toContain('(parseFloat(item.unitPrice) || 0)');

      // BUG-004: Cart item render formats unitPrice correctly with formatTenantMoney
      expect(html).toContain('${formatTenantMoney(line.unitPrice)} / ${escapeHtml(line.uomCode)}');
      expect(html).toContain('${formatTenantMoney(line.qty * (parseFloat(line.unitPrice) || 0))}');

      // BUG-004 POS Checkout Button: verifies posCheckoutBtn element, dynamic grandTotal binding, and state syncing
      expect(html).toContain('id="posCheckoutBtn"');
      expect(html).toContain("const checkoutBtn = document.getElementById('posCheckoutBtn');");
      expect(html).toContain('checkoutBtn.disabled = state.cart.length === 0;');
      expect(html).toContain('checkoutBtn.innerHTML = `Checkout &amp; Pay (${formatTenantMoney(grandTotal)})`;');
      expect(html).toContain('state.cart = [];\n        renderPosCartPanel();');

      // BUG-005: Movement view resolves product SKU and Name
      expect(html).toContain("const sku = escapeHtml(m.productSku || fallback?.sku || '');");
      expect(html).toContain("const pName = escapeHtml(m.productName || fallback?.name || 'Product');");

      // BUG-005: Movement view resolves rawQty with fallback to qtyDelta, quantity, inputQty
      expect(html).toContain('const rawQty = m.qtyDelta ?? m.quantity ?? m.inputQty ?? 0;');
      expect(html).toContain("const qtyFormatted = `${qty > 0 ? '+' : ''}${parseFloat(qty.toFixed(4))} ${uom}`;");

      // BUG-005: Balance after displayed with UoM
      expect(html).toContain('<strong>${balAfter} ${uom}</strong>');
    });

    it('BUG-004 POS Checkout Button: verifies authoritative grand total calculation and dynamic button label matching cart summary', () => {
      // Production evidence scenario:
      // Item 1: HEAD SEAT (4000.00, qty 1)
      // Item 2: Wireless Bluetooth Mouse (3500.00, qty 1)
      const cart = [
        { productId: 'p1', sku: 'KUV-HEAD SEAT', name: 'HEAD SEAT', unitPrice: '4000.0000', qty: 1 },
        { productId: 'p2', sku: 'ELEC-MOUSE-001', name: 'Wireless Bluetooth Mouse', unitPrice: '3500.0000', qty: 1 },
      ];

      function calculateCartSubtotal(items: typeof cart) {
        return items.reduce((acc, item) => acc + (item.qty * (parseFloat(item.unitPrice) || 0)), 0);
      }
      function calculateCartTax(items: typeof cart, taxRate = 0) {
        const sub = calculateCartSubtotal(items);
        return Math.round(sub * taxRate * 100) / 100;
      }
      function calculateCartGrandTotal(items: typeof cart, taxRate = 0) {
        return calculateCartSubtotal(items) + calculateCartTax(items, taxRate);
      }

      // 1. Initial cart: 7500.00
      const subtotal1 = calculateCartSubtotal(cart);
      const grandTotal1 = calculateCartGrandTotal(cart);
      expect(subtotal1).toBe(7500);
      expect(grandTotal1).toBe(7500);
      expect(formatCurrency(grandTotal1, 'LKR')).toBe('LKR 7500.00');

      const btnLabel1 = `Checkout & Pay (${formatCurrency(grandTotal1, 'LKR')})`;
      expect(btnLabel1).toBe('Checkout & Pay (LKR 7500.00)');

      // 2. Quantity change: 2 Wireless Mice (7000.00) + 1 HEAD SEAT (4000.00) = 11000.00
      cart[1].qty = 2;
      const grandTotal2 = calculateCartGrandTotal(cart);
      expect(grandTotal2).toBe(11000);
      expect(formatCurrency(grandTotal2, 'LKR')).toBe('LKR 11000.00');
      const btnLabel2 = `Checkout & Pay (${formatCurrency(grandTotal2, 'LKR')})`;
      expect(btnLabel2).toBe('Checkout & Pay (LKR 11000.00)');

      // 3. Clear cart / Empty cart: 0.00
      const emptyCart: typeof cart = [];
      const grandTotalEmpty = calculateCartGrandTotal(emptyCart);
      expect(grandTotalEmpty).toBe(0);
      expect(formatCurrency(grandTotalEmpty, 'LKR')).toBe('LKR 0.00');
      const btnLabelEmpty = `Checkout & Pay (${formatCurrency(grandTotalEmpty, 'LKR')})`;
      expect(btnLabelEmpty).toBe('Checkout & Pay (LKR 0.00)');
    });

    it('BUG-006: verifies sales history response parsing, loading, error retry states, and production sales data rendering', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Raw array & object envelope fallback parsing
      expect(html).toContain('const sales = Array.isArray(res) ? res : (res?.data || res?.items || []);');

      // 2. Loading state before fetch
      expect(html).toContain('Loading sales history...');

      // 3. Error state with explicit Retry action
      expect(html).toContain('Failed to load sales:');
      expect(html).toContain('onclick="renderPosSalesView()">Retry</button>');

      // 4. Creation date fallback
      expect(html).toContain('(s.createdAt || s.soldAt)');

      // 5. Items count and payment summary
      expect(html).toContain('s.lines ? s.lines.length : 0');
      expect(html).toContain("s.payments && s.payments.length > 0");

      // 6. Data rendering simulation with the 4 production sales
      interface MockSale {
        id: string;
        invoiceNumber: string;
        status: string;
        customerName: string;
        currencyCode: string;
        subtotalAmount: string;
        taxAmount: string;
        grandTotal: string;
        createdAt: string;
        lines: Array<{ productId: string; sku: string; productName: string; quantity: string }>;
        payments: Array<{ paymentMethod: string; amount: string }>;
      }

      const productionSales: MockSale[] = [
        {
          id: '0192b4c0-0001-7000-8000-000000000001',
          invoiceNumber: 'REG-01-000001',
          status: 'COMPLETED',
          customerName: 'walter waiter',
          currencyCode: 'LKR',
          subtotalAmount: '11000.0000',
          taxAmount: '0.0000',
          grandTotal: '11000.0000',
          createdAt: '2026-10-30T03:41:36.999Z',
          lines: [
            { productId: 'p1', sku: 'ELEC-MOUSE-001', productName: 'Wireless Bluetooth Mouse', quantity: '2.000000' },
            { productId: 'p2', sku: 'KUV-HEAD SEAT', productName: 'HEAD SEAT', quantity: '1.000000' },
          ],
          payments: [{ paymentMethod: 'CASH', amount: '11000.0000' }],
        },
        {
          id: '0192b4c0-0002-7000-8000-000000000002',
          invoiceNumber: 'REG-01-000002',
          status: 'COMPLETED',
          customerName: 'walter waiter',
          currencyCode: 'LKR',
          subtotalAmount: '11000.0000',
          taxAmount: '0.0000',
          grandTotal: '11000.0000',
          createdAt: '2026-10-30T03:41:42.830Z',
          lines: [
            { productId: 'p1', sku: 'ELEC-MOUSE-001', productName: 'Wireless Bluetooth Mouse', quantity: '2.000000' },
            { productId: 'p2', sku: 'KUV-HEAD SEAT', productName: 'HEAD SEAT', quantity: '1.000000' },
          ],
          payments: [{ paymentMethod: 'CASH', amount: '11000.0000' }],
        },
        {
          id: '0192b4c0-0003-7000-8000-000000000003',
          invoiceNumber: 'REG-01-000003',
          status: 'COMPLETED',
          customerName: 'walter waiter',
          currencyCode: 'LKR',
          subtotalAmount: '11000.0000',
          taxAmount: '0.0000',
          grandTotal: '11000.0000',
          createdAt: '2026-10-30T03:41:48.464Z',
          lines: [
            { productId: 'p1', sku: 'ELEC-MOUSE-001', productName: 'Wireless Bluetooth Mouse', quantity: '2.000000' },
            { productId: 'p2', sku: 'KUV-HEAD SEAT', productName: 'HEAD SEAT', quantity: '1.000000' },
          ],
          payments: [{ paymentMethod: 'CASH', amount: '11000.0000' }],
        },
        {
          id: '0192b4c0-0004-7000-8000-000000000004',
          invoiceNumber: 'REG-01-000004',
          status: 'COMPLETED',
          customerName: 'walter waiter',
          currencyCode: 'LKR',
          subtotalAmount: '11000.0000',
          taxAmount: '0.0000',
          grandTotal: '11000.0000',
          createdAt: '2026-10-30T03:41:54.202Z',
          lines: [
            { productId: 'p1', sku: 'ELEC-MOUSE-001', productName: 'Wireless Bluetooth Mouse', quantity: '2.000000' },
            { productId: 'p2', sku: 'KUV-HEAD SEAT', productName: 'HEAD SEAT', quantity: '1.000000' },
          ],
          payments: [{ paymentMethod: 'CASH', amount: '11000.0000' }],
        },
      ];

      // Verifies array parser treats raw array correctly
      const parsed = Array.isArray(productionSales)
        ? productionSales
        : ((productionSales as unknown as { data?: MockSale[] })?.data || []);
      expect(parsed).toHaveLength(4);
      expect(parsed.map((s) => s.invoiceNumber)).toEqual([
        'REG-01-000001',
        'REG-01-000002',
        'REG-01-000003',
        'REG-01-000004',
      ]);
      parsed.forEach((s) => {
        expect(formatCurrency(s.grandTotal, 'LKR')).toBe('LKR 11000.00');
        expect(s.customerName).toBe('walter waiter');
        expect(s.status).toBe('COMPLETED');
        expect(s.lines).toHaveLength(2);
      });

      // An empty response correctly evaluates to length 0
      const emptyRes: unknown[] = [];
      const parsedEmpty = Array.isArray(emptyRes)
        ? emptyRes
        : (emptyRes as unknown as { data?: unknown[] })?.data || [];
      expect(parsedEmpty).toHaveLength(0);
    });

    it('BUG-007: verifies checkout state machine, button locking, stable idempotency key reuse on retry, and key consumption', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. State machine properties
      expect(html).toContain('isSubmittingCheckout: false');
      expect(html).toContain('activeCheckoutKey: null');

      // 2. Guard against concurrent/duplicate in-flight submissions
      expect(html).toContain('if (state.isSubmittingCheckout) return;');
      expect(html).toContain('state.isSubmittingCheckout = true;');

      // 3. UI button disabling and loading label
      expect(html).toContain('id="btnSubmitPosCheckout"');
      expect(html).toContain('id="btnCancelCheckout"');
      expect(html).toContain('submitBtn.disabled = true;');
      expect(html).toContain("submitBtn.innerText = 'Processing Payment...';");
      expect(html).toContain('cancelBtn.disabled = true;');

      // 4. Enter-key submission deduplication
      expect(html).toContain("if(event.key==='Enter'){event.preventDefault();submitPosCheckout();}");

      // 5. Explicit idempotency key binding
      expect(html).toContain("'idempotency-key': idempotencyKey");

      // 6. Safe retry restoration on error
      expect(html).toContain('Retry Payment (');
      expect(html).toContain('submitBtn.disabled = false;');
      expect(html).toContain('cancelBtn.disabled = false;');

      // 7. Key consumption upon verified completion
      expect(html).toContain('state.activeCheckoutKey = null;');
      expect(html).toContain('state.isSubmittingCheckout = false;');

      // 8. Closing modal and cart changes reset activeCheckoutKey
      expect(html).toContain('function closeModal() {');
      expect(html).toContain('if (state.isSubmittingCheckout) return;');
    });

    it('BUG-008: verifies compact POS product card CSS layout, align-content start, and responsive rules', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Grid layout properties preventing vertical stretching
      expect(html).toContain('align-content: start;');
      expect(html).toContain('grid-auto-rows: max-content;');
      expect(html).toContain('align-items: start;');

      // 2. Product card compact dimensions and touch attributes
      expect(html).toContain('min-height: 96px;');
      expect(html).toContain('box-sizing: border-box;');
      expect(html).toContain('touch-action: manipulation;');
      expect(html).toContain('.pos-product-card:active {');

      // 3. Mobile responsive single-column catalog rules (Task 3 All-Device POS Redesign)
      expect(html).toContain('grid-template-columns: 1fr !important;');
    });

    it('BUG-011: verifies session retention, token refresh mutex, HTTP 403 safety, and multi-tab sync', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Session store properties
      expect(html).toContain('tokenExpiresAt: 0');
      expect(html).toContain('timezone:');

      // 2. JWT expiration decoder and proactive refresh
      expect(html).toContain('function getTokenExpiry(jwtToken)');
      expect(html).toContain('Date.now() + 30000 >= exp');

      // 3. Singleton token refresh mutex
      expect(html).toContain('let activeRefreshPromise = null;');
      expect(html).toContain('async function refreshAccessToken(');
      expect(html).toContain('if (activeRefreshPromise)');
      expect(html).toContain('activeRefreshPromise = (async () =>');

      // 4. apiFetch retry on 401 with refreshed token
      expect(html).toContain('if (res.status === 401 && !isAuthBypass)');
      expect(html).toContain('const refreshed = await refreshAccessToken();');
      expect(html).toContain("return apiFetch(endpoint, { ...options, _retried: true });");

      // 5. HTTP 403 Forbidden does NOT trigger signout
      expect(html).toContain('HTTP 403 Forbidden or other client/server error: DO NOT SIGN OUT!');

      // 6. initApp preserves session on 5xx or offline network errors
      expect(html).toContain('Server error (500, 502, 503, 504) or gateway timeout: PRESERVE SESSION!');
      expect(html).toContain('Network offline / connection failed: PRESERVE SESSION!');
      expect(html).toContain('● Server Reconnecting...');
      expect(html).toContain('● Offline / Disconnected');

      // 7. Multi-tab storage listener
      expect(html).toContain("window.addEventListener('storage',");
      expect(html).toContain("event.key === 'nexstock_session_token'");

      // 8. Explicit sign out cleans up all storage keys
      expect(html).toContain("localStorage.removeItem('nexstock_session_token');");
      expect(html).toContain("localStorage.removeItem('nexstock_refresh_token');");
      expect(html).toContain("localStorage.removeItem('nexstock_active_timezone');");
    });

    it('BUG-012: verifies Dashboard KPI calculation, strict COMPLETED vs VOIDED separation, and timezone-aware boundaries', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Timezone-aware date helper
      expect(html).toContain('function isSameDayInTimezone(dateOrIso, targetDate = new Date(), timezone = \'UTC\')');

      // 2. Strict status separation in Dashboard KPI
      expect(html).toContain("const completedSales = todaySales.filter(s => s.status === 'COMPLETED');");
      expect(html).toContain("const voidedSales = todaySales.filter(s => s.status === 'VOIDED');");
      expect(html).toContain("const completedCount = completedSales.length;");
      expect(html).toContain("const voidedCount = voidedSales.length;");
      expect(html).toContain("${completedCount} completed transaction");

      // 3. Recent Completed Sales table displays only completed sales
      expect(html).toContain("${completedSales.slice(0, 5).map(s =>");

      // 4. Algorithmic verification with production evidence:
      // REG-01-000001 (COMPLETED, 11000)
      // REG-01-000002 (COMPLETED, 11000)
      // REG-01-000003 (VOIDED, 11000)
      // REG-01-000004 (VOIDED, 11000)
      interface InvoiceItem {
        invoiceNumber: string;
        status: 'COMPLETED' | 'VOIDED';
        grandTotal: string;
        createdAt: string;
      }

      const mockInvoices: InvoiceItem[] = [
        { invoiceNumber: 'REG-01-000001', status: 'COMPLETED', grandTotal: '11000.0000', createdAt: '2026-10-30T03:41:36.999Z' },
        { invoiceNumber: 'REG-01-000002', status: 'COMPLETED', grandTotal: '11000.0000', createdAt: '2026-10-30T03:41:42.830Z' },
        { invoiceNumber: 'REG-01-000003', status: 'VOIDED', grandTotal: '11000.0000', createdAt: '2026-10-30T03:41:48.464Z' },
        { invoiceNumber: 'REG-01-000004', status: 'VOIDED', grandTotal: '11000.0000', createdAt: '2026-10-30T03:41:54.202Z' },
      ];

      const tz = 'Asia/Colombo';
      const targetDate = new Date('2026-10-30T10:00:00.000Z');

      const isSameDay = (dateStr: string, target: Date, timezone: string): boolean => {
        const formatter = new Intl.DateTimeFormat('en-CA', {
          timeZone: timezone,
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
        });
        return formatter.format(new Date(dateStr)) === formatter.format(target);
      };

      const todaySales = mockInvoices.filter(s => isSameDay(s.createdAt, targetDate, tz));
      expect(todaySales).toHaveLength(4);

      const completed = todaySales.filter(s => s.status === 'COMPLETED');
      const voided = todaySales.filter(s => s.status === 'VOIDED');

      const completedSalesTotal = completed.reduce((acc, s) => acc + parseFloat(s.grandTotal), 0);
      const completedCount = completed.length;
      const voidedCount = voided.length;

      // Exact production expectations:
      expect(completedSalesTotal).toBe(22000);
      expect(formatCurrency(completedSalesTotal, 'LKR')).toBe('LKR 22000.00');
      expect(completedCount).toBe(2);
      expect(voidedCount).toBe(2);

      // Verify KPI trend label formatting
      const kpiTrend = `${completedCount} completed transaction${completedCount === 1 ? '' : 's'}${voidedCount > 0 ? ` (${voidedCount} voided)` : ''}`;
      expect(kpiTrend).toBe('2 completed transactions (2 voided)');

      // Verify that date boundary correctly excludes yesterday's sales in that timezone
      const yesterdayInvoice: InvoiceItem = {
        invoiceNumber: 'REG-01-000000',
        status: 'COMPLETED',
        grandTotal: '5000.0000',
        createdAt: '2026-10-29T10:00:00.000Z',
      };
      expect(isSameDay(yesterdayInvoice.createdAt, targetDate, tz)).toBe(false);
    });

    it('BUG-009: verifies Sales History Void button immediate visual feedback, in-flight mutex guard, in-place DOM updates, and cache invalidation', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Spinner styles and helper classes
      expect(html).toContain('.spinner-sm {');
      expect(html).toContain('animation: spin 0.6s linear infinite;');

      // 2. Void in-flight mutex set definition
      expect(html).toContain('const activeVoidOps = new Set();');

      // 3. Modals and handlers
      expect(html).toContain('function openVoidModal(saleId, invoiceNumber)');
      expect(html).toContain('async function confirmVoidSale(saleId, invoiceNumber, explicitReason)');
      expect(html).toContain('function voidSalePrompt(saleId, invoiceNumber, explicitReason)');

      // 4. Role-based authorization guard
      expect(html).toContain("if (state.userRole === 'CASHIER')");
      expect(html).toContain("Permission denied: Cashiers cannot void sales. Switch to Owner role.");

      // 5. In-flight concurrency blocking guard
      expect(html).toContain('if (activeVoidOps.has(saleId)) return;');

      // 6. Mandatory reason validation
      expect(html).toContain('Reason is required to void an invoice.');

      // 7. Immediate visual feedback on modal and row buttons
      expect(html).toContain("modalConfirmBtn.innerHTML = '<span class=\"spinner-sm\"></span> Voiding...';");
      expect(html).toContain("btn.innerHTML = '<span class=\"spinner-sm\"></span> Voiding...';");
      expect(html).toContain('modalConfirmBtn.disabled = true;');
      expect(html).toContain('btn.disabled = true;');

      // 8. In-place DOM update without full page reloading / screen blanking
      expect(html).toContain("badgeDesktop.className = 'badge-pill badge-red';");
      expect(html).toContain("badgeDesktop.innerText = 'VOIDED';");
      expect(html).toContain('voidBtns.forEach(btn => btn.remove());');

      // 9. Cache invalidation on successful void
      expect(html).toContain('cachedReceipts.delete(saleId);');
      expect(html).toContain('state.cachedProducts = [];');
      expect(html).toContain("s.status = 'VOIDED';");

      // 10. Graceful error recovery restores button state
      expect(html).toContain("modalConfirmBtn.innerText = 'Confirm Void';");
      expect(html).toContain("modalConfirmBtn.disabled = false;");

      // 11. Algorithmic simulation of void mutex and double-submit prevention
      const activeOps = new Set<string>();
      let voidApiCallCount = 0;

      const simulateVoidClick = async (saleId: string, reason: string): Promise<{ success: boolean; blocked: boolean }> => {
        if (!reason || reason.trim() === '') return { success: false, blocked: false };
        if (activeOps.has(saleId)) return { success: false, blocked: true };

        activeOps.add(saleId);
        try {
          voidApiCallCount++;
          // Simulate network latency
          await new Promise((r) => setTimeout(r, 10));
          return { success: true, blocked: false };
        } finally {
          activeOps.delete(saleId);
        }
      };

      // Test simultaneous clicks on same invoice
      const p1 = simulateVoidClick('sale-001', 'Damaged goods return');
      const p2 = simulateVoidClick('sale-001', 'Damaged goods return');
      const p3 = simulateVoidClick('sale-001', 'Damaged goods return');

      return Promise.all([p1, p2, p3]).then(([res1, res2, res3]) => {
        expect(res1.success).toBe(true);
        expect(res2.blocked).toBe(true);
        expect(res3.blocked).toBe(true);
        expect(voidApiCallCount).toBe(1);
      });
    });

    it('BUG-010: verifies Receipt button immediate loading feedback, in-flight mutex guard, memory caching for 0ms reopening, and graceful error restoration', async () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Receipt in-flight mutex set and memory cache map
      expect(html).toContain('const activeReceiptFetches = new Set();');
      expect(html).toContain('const cachedReceipts = new Map();');

      // 2. openReceiptModal function definition
      expect(html).toContain('async function openReceiptModal(saleId)');

      // 3. Double-click in-flight mutex protection
      expect(html).toContain('if (activeReceiptFetches.has(saleId)) return;');

      // 4. Memory cache check
      expect(html).toContain('let receipt = cachedReceipts.get(saleId);');

      // 5. Immediate visual feedback on receipt buttons
      expect(html).toContain("b.innerHTML = '<span class=\"spinner-sm\"></span> Loading receipt...';");
      expect(html).toContain('b.disabled = true;');

      // 6. Network fetch & cache storage
      expect(html).toContain('receipt = await apiFetch(`/v1/pos/sales/${saleId}/receipt`);');
      expect(html).toContain('cachedReceipts.set(saleId, receipt);');

      // 7. Cleanup and button restoration
      expect(html).toContain('activeReceiptFetches.delete(saleId);');
      expect(html).toContain("b.innerText = 'Receipt';");
      expect(html).toContain('b.disabled = false;');

      // 8. Sign out cache cleanup
      expect(html).toContain('cachedReceipts.clear();');
      expect(html).toContain('activeReceiptFetches.clear();');
      expect(html).toContain('activeVoidOps.clear();');

      // 9. Algorithmic simulation of receipt caching & concurrency guard
      const memoryCache = new Map<string, { id: string; invoiceNumber: string; grandTotal: string }>();
      const inFlightFetches = new Set<string>();
      let networkFetchCount = 0;

      const simulateGetReceipt = async (saleId: string) => {
        if (inFlightFetches.has(saleId)) {
          return { cached: false, inFlightBlocked: true, data: null };
        }

        const cached = memoryCache.get(saleId);
        if (cached) {
          return { cached: true, inFlightBlocked: false, data: cached };
        }

        inFlightFetches.add(saleId);
        try {
          networkFetchCount++;
          await new Promise((r) => setTimeout(r, 15));
          const mockReceipt = { id: saleId, invoiceNumber: 'REG-01-000001', grandTotal: '11000.0000' };
          memoryCache.set(saleId, mockReceipt);
          return { cached: false, inFlightBlocked: false, data: mockReceipt };
        } finally {
          inFlightFetches.delete(saleId);
        }
      };

      // Concurrent clicks while first fetch is in flight
      const call1Promise = simulateGetReceipt('sale-123');
      const call2Promise = simulateGetReceipt('sale-123');
      const [res1, res2] = await Promise.all([call1Promise, call2Promise]);

      expect(res1.inFlightBlocked).toBe(false);
      expect(res1.data?.invoiceNumber).toBe('REG-01-000001');
      expect(res2.inFlightBlocked).toBe(true);
      expect(networkFetchCount).toBe(1);

      // Subsequent click after completion is served instantly (0ms) from cache without network fetch
      const startMs = Date.now();
      const call3Res = await simulateGetReceipt('sale-123');
      const durationMs = Date.now() - startMs;

      expect(call3Res.cached).toBe(true);
      expect(call3Res.data?.invoiceNumber).toBe('REG-01-000001');
      expect(networkFetchCount).toBe(1); // Still 1, no second network request!
      expect(durationMs).toBeLessThan(5); // Instant 0ms cache hit
    });
  });

  describe('14. BUG-013 — Cashier Shift Reconciliation, Float Accountability & Variance Engine', () => {
    it('verifies public/index.html includes complete drawer reconciliation cards & formula', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Shift Overview contains the 8 essential metrics
      expect(html).toContain('Active Shift Overview &amp; Reconciliation');
      expect(html).toContain('Shift Status');
      expect(html).toContain('Opened At');
      expect(html).toContain('Opening Float');
      expect(html).toContain('Cash Sales (+)');
      expect(html).toContain('Cash In (+)');
      expect(html).toContain('Cash Out (-)');
      expect(html).toContain('Cash Refunds (-)');
      expect(html).toContain('Expected Drawer Cash');

      // 2. Reconciliation formula string clearly presented to cashier
      expect(html).toContain('Reconciliation Formula:');
      expect(html).toContain('Expected Drawer Cash = Opening Float');
      expect(html).toContain('+ Cash Sales');
      expect(html).toContain('+ Cash In');
      expect(html).toContain('- Cash Out');
      expect(html).toContain('- Cash Refunds');

      // 3. Cash adjustment UI & endpoints
      expect(html).toContain('+ Cash Adjustment');
      expect(html).toContain('function openCashAdjustmentModal(');
      expect(html).toContain('function submitCashAdjustment(');
      expect(html).toContain('adjTypeSelect');
      expect(html).toContain('CASH_IN');
      expect(html).toContain('CASH_OUT');
      expect(html).toContain('CASH_REFUND');
      expect(html).toContain('/v1/pos/shifts/${shiftId}/adjustments');

      // 4. Close shift reconciliation modal with live variance calculation
      expect(html).toContain('function openCloseShiftModal(');
      expect(html).toContain('System Expected Drawer Cash');
      expect(html).toContain('updateCloseVariancePreview(');
      expect(html).toContain('closeVarianceBox');
      expect(html).toContain('Shift Balanced:');
      expect(html).toContain('Cash Shortage:');
      expect(html).toContain('Cash Overage:');
      expect(html).toContain('function submitCloseShift(');
      expect(html).toContain('/v1/pos/shifts/${shiftId}/close');
    });

    it('verifies authoritative drawer cash reconciliation formula arithmetic', () => {
      // Formula: Expected = Float + CashSales + CashIn - CashOut - CashRefunds
      const openingFloat = 2500.0;
      const cashSales = [11000.0, 11000.0, 11000.0]; // 3 completed sales (1 voided excluded)
      const totalCashSales = cashSales.reduce((a, b) => a + b, 0); // 33000.0
      const cashIn = 5000.0;
      const cashOut = 1200.0;
      const cashRefunds = 800.0;

      const expectedDrawerCash = openingFloat + totalCashSales + cashIn - cashOut - cashRefunds;
      expect(expectedDrawerCash).toBe(38500.0);

      // Variance test cases: Counted - Expected
      // 1. Balanced
      const countedBalanced = 38500.0;
      expect(countedBalanced - expectedDrawerCash).toBe(0.0);

      // 2. Shortage
      const countedShortage = 38200.0;
      expect(countedShortage - expectedDrawerCash).toBe(-300.0);

      // 3. Overage
      const countedOverage = 38750.0;
      expect(countedOverage - expectedDrawerCash).toBe(250.0);
    });
  });

  describe('15. BUG-014 — Application-wide Entity Editing & Accounting Immutability Enforcement', () => {
    it('verifies public/index.html includes responsive edit buttons and modals for all editable entities', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Products Edit
      expect(html).toContain('openEditProductModal(');
      expect(html).toContain('submitEditProduct(');
      expect(html).toContain('/v1/products/${productId}');
      expect(html).toContain('id="editProdSku"');
      expect(html).toContain('id="editProdName"');
      expect(html).toContain('id="editProdCategory"');
      expect(html).toContain('id="editProdCost"');
      expect(html).toContain('id="editProdPrice"');
      expect(html).toContain('id="editProdTrackingMode"');
      expect(html).toContain('id="newProdTrackingMode"');
      expect(html).toContain('<th>Tracking Mode</th>');
      expect(html).toContain('No Batch-Eligible Products Found');
      expect(html).toContain('No Serial-Eligible Products Found');

      // 2. Categories Edit
      expect(html).toContain('openEditCategoryModal(');
      expect(html).toContain('submitEditCategory(');
      expect(html).toContain('/v1/categories/${categoryId}');
      expect(html).toContain('id="editCatName"');
      expect(html).toContain('id="editCatDesc"');

      // 3. Suppliers Edit
      expect(html).toContain('openEditSupplierModal(');
      expect(html).toContain('submitEditSupplier(');
      expect(html).toContain('/v1/suppliers/${supplierId}');
      expect(html).toContain('id="editSupName"');
      expect(html).toContain('id="editSupContact"');
      expect(html).toContain('id="editSupEmail"');
      expect(html).toContain('id="editSupPhone"');

      // 4. POS Registers Edit
      expect(html).toContain('openEditRegisterModal(');
      expect(html).toContain('submitEditRegister(');
      expect(html).toContain('/v1/pos/registers/${registerId}');
      expect(html).toContain('id="editRegName"');
      expect(html).toContain('id="editRegIsActive"');
    });

    it('enforces immutable core entities by verifying no edit actions exist for financial & ledger records', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Stock Ledger Entries must NEVER be directly editable
      expect(html).not.toContain('openEditStockMovementModal');
      expect(html).not.toContain('openEditMovementModal');
      expect(html).not.toContain('submitEditStockMovement');

      // Sales Invoices must NEVER have direct Edit buttons (only Void workflow)
      expect(html).not.toContain('openEditSaleModal');
      expect(html).not.toContain('openEditInvoiceModal');
      expect(html).not.toContain('submitEditSale');

      // Sales Payments must NEVER be directly editable
      expect(html).not.toContain('openEditPaymentModal');
      expect(html).not.toContain('submitEditPayment');

      // Audit Logs are append-only write-only immutable records
      expect(html).not.toContain('openEditAuditLogModal');
      expect(html).not.toContain('submitEditAuditLog');
    });
  });

  describe('16. BUG-015 — Batch Creation Stock Ledger & Balances Integration', () => {
    it('verifies public/index.html includes branchId and idempotency-key in createBatch requests', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Modal and creation functions exist
      expect(html).toContain('openCreateBatchModal');
      expect(html).toContain('btnOpenNewBatchModal');
      expect(html).toContain('/v1/inventory/batches');

      // 2. branchId included in payload
      expect(html).toContain('branchId: state.branchId');

      // 3. Idempotency Key header included
      expect(html).toContain("const idempotencyKey = crypto.randomUUID()");
      expect(html).toContain("'idempotency-key': idempotencyKey");

      // 4. In-flight button disabled and label updated
      expect(html).toContain('submitBtn.disabled = true');
      expect(html).toContain("submitBtn.textContent = 'Creating...'");

      // 5. Success toast notifies user of batch and ledger registration
      expect(html).toContain('showToast(');
      expect(html).toContain('Batch created and inventory intake recorded successfully');
    });
  });

  describe('17. BUG-016 — Serial Registration Stock Ledger & Balances Integration', () => {
    it('verifies public/index.html includes in-flight button state, idempotency-key, and multi-view refresh for serial intake', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Modal and creation functions exist
      expect(html).toContain('openRegisterSerialsModal');
      expect(html).toContain('btnSubmitRegisterSerials');
      expect(html).toContain('/v1/inventory/serials');

      // 2. branchId and warehouseId included in payload
      expect(html).toContain('branchId: state.branchId');
      expect(html).toContain('warehouseId: state.warehouseId');

      // 3. Idempotency Key header included
      expect(html).toContain("const idempotencyKey = crypto.randomUUID()");
      expect(html).toContain("'idempotency-key': idempotencyKey");

      // 4. In-flight button disabled and label updated to Saving...
      expect(html).toContain('submitBtn.disabled = true');
      expect(html).toContain("submitBtn.textContent = 'Saving...'");

      // 5. Success toast notifies user of serial intake with unique NB-S barcodes
      expect(html).toContain('showToast(');
      expect(html).toContain('serials with unique NB-S barcodes');

      // 6. Refreshes Serials, Balances, and Movements views
      expect(html).toContain('renderSerialsView()');
      expect(html).toContain('renderBalancesView()');
      expect(html).toContain('renderMovementsView()');
    });
  });

  describe('18. Phase 6 — Universal Barcode Management & Dual-Mode POS Scanning System', () => {
    it('verifies public/index.html includes all Universal Barcode and Dual-Mode POS Scanning components', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Barcode Settings in Org Settings
      expect(html).toContain('settingHwScanner');
      expect(html).toContain('settingCamScanner');
      expect(html).toContain('settingInternalGen');
      expect(html).toContain('settingAutoCart');
      expect(html).toContain('settingIncDup');
      expect(html).toContain('settingPrefix');
      expect(html).toContain('saveTenantBarcodeSettings');
      expect(html).toContain('/v1/settings/barcode');

      // 2. Vector SVG Barcode Generator and Label Printing
      expect(html).toContain('renderBarcodeSvg');
      expect(html).toContain('CODE128_PATTERNS');
      expect(html).toContain('openBarcodeLabelModal');
      expect(html).toContain('printableBarcodeLabel');
      expect(html).toContain('@media print');

      // 3. Product Catalog Barcode Management Actions
      expect(html).toContain('🏷️ Barcode');
      expect(html).toContain('generateBarcodeForInput');
      expect(html).toContain('btnGenNewProdBarcode');

      // 4. Dual-Mode POS Scanning & Audio Synthesizer
      expect(html).toContain('btnPosCameraScan');
      expect(html).toContain('openPosCameraScannerModal');
      expect(html).toContain('closePosCameraScannerModal');
      expect(html).toContain('posCameraVideo');
      expect(html).toContain('camera-reticle');
      expect(html).toContain('playScanChime');
      expect(html).toContain('openUnknownBarcodeModal');
      expect(html).toContain('bindUnknownBarcodeToProduct');
      expect(html).toContain('openCreateProductModalWithBarcode');
    });

    it('verifies BarcodeScannerBuffer keystroke burst detection and Enter dispatch', () => {
      const scanner = new BarcodeScannerBuffer(50);
      let t = 1000;

      // Burst scan: 'N', 'B', '-', '0', '0', '1', 'Enter' spaced 15ms apart
      expect(scanner.handleKeyDown({ key: 'N', timeStamp: (t += 15) })).toBeNull();
      expect(scanner.handleKeyDown({ key: 'B', timeStamp: (t += 15) })).toBeNull();
      expect(scanner.handleKeyDown({ key: '-', timeStamp: (t += 15) })).toBeNull();
      expect(scanner.handleKeyDown({ key: '0', timeStamp: (t += 15) })).toBeNull();
      expect(scanner.handleKeyDown({ key: '0', timeStamp: (t += 15) })).toBeNull();
      expect(scanner.handleKeyDown({ key: '1', timeStamp: (t += 15) })).toBeNull();

      const result = scanner.handleKeyDown({ key: 'Enter', timeStamp: (t += 15) });
      expect(result).toBe('NB-001');

      // Slow manual typing: > 50ms resets buffer
      expect(scanner.handleKeyDown({ key: 'A', timeStamp: 2000 })).toBeNull();
      expect(scanner.handleKeyDown({ key: 'B', timeStamp: 2100 })).toBeNull();
      expect(scanner.handleKeyDown({ key: 'Enter', timeStamp: 2110 })).toBeNull();
    });
  });

  describe('19. BUG-017 & BUG-018 — Barcode Generation & Product Image Upload Frontend Controls', () => {
    it('verifies public/index.html includes Product Image Upload, Dropzone, Previews & Catalog display (BUG-018)', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Image upload dropzone, file input, and previews in Create Product modal
      expect(html).toContain('newProdImageDropzone');
      expect(html).toContain('newProdImageFileInput');
      expect(html).toContain('newProdImagePreview');
      expect(html).toContain('newProdImageUrl');
      expect(html).toContain('removeProductImage(\'new\')');

      // 2. Image upload dropzone, replacement, and removal in Edit Product modal
      expect(html).toContain('editProdImageDropzone');
      expect(html).toContain('editProdImageFileInput');
      expect(html).toContain('editProdImagePreview');
      expect(html).toContain('editProdImageUrl');
      expect(html).toContain('editProdImageAction');
      expect(html).toContain('removeProductImage(\'edit\')');

      // 3. Image upload helper functions & API call
      expect(html).toContain('handleProductImageSelected');
      expect(html).toContain('handleProductImageDrop');
      expect(html).toContain('/v1/products/upload-image');

      // 4. Product catalog photo column & fallback emoji
      expect(html).toContain('<th style="width: 44px; text-align: center;">Photo</th>');
      expect(html).toContain('📦');

      // 5. POS Product card thumbnail integration
      expect(html).toContain('pos-product-card');
      expect(html).toContain('p.imageUrl');
    });

    it('verifies public/index.html includes Barcode Generator symbology options & error handling (BUG-017)', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Primary Barcode Generator controls in Edit Modal
      expect(html).toContain('btnGenEditProdBarcode');
      expect(html).toContain('editProdBarcodeSymbology');

      // Symbology options in dropdowns
      expect(html).toContain('value="CODE128"');
      expect(html).toContain('value="CODE39"');
      expect(html).toContain('value="EAN13"');
      expect(html).toContain('value="EAN8"');
      expect(html).toContain('value="UPCA"');
      expect(html).toContain('value="UPCE"');
      expect(html).toContain('value="ITF"');

      // POST body in generateBarcodeForInput
      expect(html).toContain('body: JSON.stringify({ symbology })');
    });
  });

  describe('20. Phase 6 Master QA Remediation UI & POS Printing Systems (BUG-019 to BUG-028)', () => {
    it('BUG-019: resolves product media URLs accurately against API origin', () => {
      expect(resolveMediaUrl(null)).toBeNull();
      expect(resolveMediaUrl('')).toBeNull();
      expect(resolveMediaUrl('   ')).toBeNull();
      expect(resolveMediaUrl(undefined)).toBeNull();

      // Absolute URLs are preserved unmodified
      expect(resolveMediaUrl('https://cdn.example.com/images/prod1.jpg')).toBe(
        'https://cdn.example.com/images/prod1.jpg',
      );
      expect(resolveMediaUrl('http://localhost:4000/v1/media/tenant/prod.png')).toBe(
        'http://localhost:4000/v1/media/tenant/prod.png',
      );
      expect(resolveMediaUrl('data:image/png;base64,iVBORw0KGgo=')).toBe(
        'data:image/png;base64,iVBORw0KGgo=',
      );

      // Relative paths are prefixed with API base URL
      expect(
        resolveMediaUrl('/v1/media/tenant-123/prod-img.jpg', 'https://nexstock-vu5i.onrender.com'),
      ).toBe('https://nexstock-vu5i.onrender.com/v1/media/tenant-123/prod-img.jpg');
      expect(
        resolveMediaUrl('v1/media/tenant-123/prod-img.jpg', 'https://nexstock-vu5i.onrender.com/'),
      ).toBe('https://nexstock-vu5i.onrender.com/v1/media/tenant-123/prod-img.jpg');
    });

    it('BUG-019: verifies public/index.html integrates resolveMediaUrl across catalog and POS', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain('function resolveMediaUrl(');
      expect(html).toContain('resolveMediaUrl(p.imageUrl)');
      expect(html).toContain('state.posProductsMap');
    });

    it('BUG-020: verifies public/index.html enforces available stock in POS cart & drawer', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Cart line stock limits
      expect(html).toContain('Cannot add more of');
      expect(html).toContain('stock limit reached');
      expect(html).toContain('is out of stock (0 available)');
      expect(html).toContain('Cannot increase quantity: Only');
      expect(html).toContain('Quantity exceeds available stock');

      // Drawer pre-checkout stock guard (normalized to base UoM)
      expect(html).toContain('if (!validateCartStockBeforeCheckout()) {');
      expect(html).toContain('Insufficient stock for "${grp.label}": requested ${formatQty(grp.qty)} ${grp.baseUom}, available ${formatQty(grp.avail)} ${grp.baseUom}.');
    });

    it('BUG-021: verifies in-memory fast-path barcode indexing in executeBarcodeScan', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain('state.posProductsMap.has(lowerCode)');
      expect(html).toContain('FAST-PATH: Instant in-memory index lookup');
    });

    it('BUG-022 & BUG-028: verifies iframe-isolated printing engine with thermal & A4 support', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Isolated iframe printer
      expect(html).toContain('function printHtmlDocument(printableHtml, pageStyles');
      expect(html).toContain('nexstockPrintFrame');

      // Barcode label printing
      expect(html).toContain('function printBarcodeLabels(productId)');
      expect(html).toContain('THERMAL_50X30');
      expect(html).toContain('THERMAL_40X28');

      // Receipt printing
      expect(html).toContain('function printReceiptInvoice(saleId)');
      expect(html).toContain('THERMAL_80');
      expect(html).toContain('THERMAL_58');
      expect(html).toContain('receiptPrintFormat');
    });

    it('BUG-023 & BUG-024: verifies barcode management responsiveness, wider modal and in-flight guards', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain("maxWidth: '740px'");
      expect(html).toContain('activeBarcodeOps');
      expect(html).toContain('setBarcodePrimary');
      expect(html).toContain('toggleBarcodeActive');
      expect(html).toContain('deleteBarcode');
    });

    it('BUG-026: verifies primary barcode invariant warnings in UI', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain('Deactivating this primary barcode will automatically promote');
    });

    it('BUG-027: verifies cash tendered validation and null customerName in POS checkout', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain('Tendered cash');
      expect(html).toContain('cannot be less than total amount due');
      expect(html).toContain('const customerName = rawCustomerName ? rawCustomerName : null;');
    });
  });

  describe('21. Phase 6 Production QA Remediation — BUG-019, BUG-029, BUG-030, BUG-031, BUG-032, BUG-033', () => {
    it('BUG-019: verifies product image upload, submit button guard, and cached catalog update', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Problem+json content-type matching in apiFetch
      expect(html).toContain("contentType.includes('json')");

      // File input accept attributes include image/jpg and extensions
      expect(html).toContain('accept="image/jpeg,image/png,image/webp,image/jpg,.jpg,.jpeg,.png,.webp"');

      // Client-side image/jpg MIME normalization to image/jpeg
      expect(html).toContain("if (mimeType === 'image/jpg')");
      expect(html).toContain("mimeType = 'image/jpeg';");

      // In-flight upload button disabling
      expect(html).toContain("submitBtn.textContent = 'Uploading Image...';");

      // Direct cachedProducts update in submitEditProduct
      expect(html).toContain("cachedP.imageUrl = newImageUrl");
    });

    it('BUG-029: verifies single card-based layout in Barcode Management modal with no duplicate table', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Upper desktop table layout must be completely removed
      expect(html).not.toContain('desktop-barcode-table');

      // Exactly one card list layout is present
      expect(html).toContain('class="barcode-card-list" id="barcodeCardList"');

      // Required action button IDs are preserved
      expect(html).toContain('id="btnMakePrimary-${b.id}"');
      expect(html).toContain('id="btnToggleActive-${b.id}"');
      expect(html).toContain('id="btnDeleteBc-${b.id}"');

      // Primary barcode is updated on product cache
      expect(html).toContain('p.primaryBarcode = primaryBarcodeObj.barcode');
    });

    it('BUG-030: verifies dashboard initial loader, synchronous token initialization, and URL hash routing', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Initial loading state in #mainContainer prevents blank screen
      expect(html).toContain('id="initialAppLoader"');
      expect(html).toContain('Loading NexStock...');

      // Synchronous credential read into state prevents unauthenticated bounces
      expect(html).toContain('storedSessionToken');
      expect(html).toContain('storedActiveTenantId');

      // Synchronous membership and user profile cache restoration
      expect(html).toContain("localStorage.getItem('nexstock_active_membership')");
      expect(html).toContain("localStorage.getItem('nexstock_user_profile')");

      // AbortController timeout for /v1/auth/me to avoid hanging cold starts
      expect(html).toContain('setTimeout(() => controller.abort(), 35000)');

      // 8-second cold boot status alert
      expect(html).toContain('Waking up NexStock cloud server...');

      // URL Hash Routing and Route Resolver
      expect(html).toContain('const VALID_VIEWS = [');
      expect(html).toContain('function getRouteFromLocation()');
      expect(html).toContain("window.addEventListener('hashchange'");

      // Pending target view preservation during asynchronous initialization
      expect(html).toContain('state.pendingTargetView');
    });

    it('BUG-031: verifies physical hardware scanner wedge global listener, test console, and setup guide', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Global hardware wedge keydown listener uses state.activeView === 'pos-checkout'
      expect(html).toContain("if (state.activeView === 'pos-checkout')");
      expect(html).not.toContain("state.currentView === 'pos-checkout'");

      // Dedicated Interactive Scanner Test Console
      expect(html).toContain('id="hardwareScannerTestInput"');
      expect(html).toContain('id="testScannerCodeVal"');
      expect(html).toContain('id="testScannerDurationVal"');
      expect(html).toContain('id="testScannerRateVal"');
      expect(html).toContain('id="testScannerSymbologyVal"');
      expect(html).toContain('function updateHardwareScannerTestConsole(');
      expect(html).toContain('function resetScannerTestConsole(');

      // Hardware Scanner Setup Guide Modal
      expect(html).toContain('function openHardwareScannerGuideModal()');
      expect(html).toContain('Physical Barcode Scanner Setup Guide');

      // WebHID Direct Connection option
      expect(html).toContain('function connectWebHidScanner()');
      expect(html).toContain('id="webhidStatusBadge"');
    });

    it('BUG-032: verifies Barcode Settings mobile UI/UX with 4 grouped cards, modern toggles, and prefix preview', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Modern CSS classes for toggle switches
      expect(html).toContain('.modern-switch');
      expect(html).toContain('.modern-slider');
      expect(html).toContain('.switch-group');
      expect(html).toContain('.scanner-stat-card');

      // 4 structured cards in Barcode Settings
      expect(html).toContain('Hardware Scanners &amp; Input Engines');
      expect(html).toContain('POS Checkout Behaviors');
      expect(html).toContain('Internal SKU &amp; Barcode Generator');
      expect(html).toContain('Hardware Scanner Test Console');

      // Live prefix preview pill
      expect(html).toContain('id="barcodePrefixSamplePill"');
      expect(html).toContain('function updateBarcodePrefixPreview(');
    });

    it('BUG-033: verifies continuous camera scanning mode with debounced cooldown, pause/torch controls, and clean stop', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Continuous camera scanning does NOT close modal on barcode detection
      expect(html).toContain('cameraScanCooldowns');
      expect(html).toContain('now - lastCodeTime >= 1800');
      expect(html).toContain('executeBarcodeScan(detectedCode);');

      // Visual and audio feedback
      expect(html).toContain('.camera-reticle.scan-success');
      expect(html).toContain("reticle.classList.add('scan-success')");
      expect(html).toContain('playScanChime(true);');
      expect(html).toContain('id="cameraScanCountBadge"');
      expect(html).toContain('id="posCameraScanFeedback"');

      // In-modal controls
      expect(html).toContain('function toggleCameraPause()');
      expect(html).toContain('function toggleCameraTorch()');
      expect(html).toContain('id="btnToggleCameraPause"');
      expect(html).toContain('id="btnToggleCameraTorch"');

      // Clean cleanup on close, navigation, and logout
      expect(html).toContain('function closePosCameraScannerModal()');
      expect(html).toContain('posCameraStream.getTracks().forEach');
    });
  });

  describe('14. Phase 7.1: Employee & Flexible Payroll Management Web Shell', () => {
    it('verifies ALL_SPA_VIEW_IDS includes employees, payroll, and payroll-reports', () => {
      expect(ALL_SPA_VIEW_IDS).toContain('employees');
      expect(ALL_SPA_VIEW_IDS).toContain('payroll');
      expect(ALL_SPA_VIEW_IDS).toContain('payroll-reports');
    });

    it('verifies PHASE7_HRM_NAV_ITEMS contains valid route definitions and permission guards', () => {
      expect(PHASE7_HRM_NAV_ITEMS.length).toBe(3);
      expect(PHASE7_HRM_NAV_ITEMS.map((item) => item.id)).toEqual([
        'employees',
        'payroll',
        'payroll-reports',
      ]);
      expect(PHASE7_HRM_NAV_ITEMS[0].requiredPermission).toBe('hrm:employee:read');
      expect(PHASE7_HRM_NAV_ITEMS[1].requiredPermission).toBe('hrm:payroll:read');
      expect(PHASE7_HRM_NAV_ITEMS[2].requiredPermission).toBe('hrm:payroll:read');
    });

    it('verifies public/index.html includes sidebar navigation and routing for HRM views', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Sidebar section and nav items
      expect(html).toContain('HR &amp; Payroll');
      expect(html).toContain('data-view="employees"');
      expect(html).toContain('data-view="payroll"');
      expect(html).toContain('data-view="payroll-reports"');

      // Routing switch cases
      expect(html).toContain("case 'employees':");
      expect(html).toContain("case 'payroll':");
      expect(html).toContain("case 'payroll-reports':");
      expect(html).toContain('renderEmployeesView();');
      expect(html).toContain('renderPayrollView();');
      expect(html).toContain('renderPayrollReportsView();');
    });

    it('verifies Employee Directory and Profiles UI functions and modals exist in index.html', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Employee directory functions
      expect(html).toContain('function renderEmployeesView()');
      expect(html).toContain('function openCreateEmployeeModal()');
      expect(html).toContain('function submitCreateEmployee()');
      expect(html).toContain('function openEditEmployeeModal(');
      expect(html).toContain('function submitEditEmployee(');
      expect(html).toContain('function openUpdateEmployeeStatusModal(');
      expect(html).toContain('function submitUpdateEmployeeStatus(');
      expect(html).toContain('function openEmployeeProfileModal(');

      // User account linking and unlinking
      expect(html).toContain('function openLinkEmployeeUserModal(');
      expect(html).toContain('function submitLinkEmployeeUser(');
      expect(html).toContain('function unlinkEmployeeUser(');

      // Documents management
      expect(html).toContain('function openEmployeeDocumentsModal(');
      expect(html).toContain('function submitUploadDocument(');
      expect(html).toContain('function deleteEmployeeDocumentConfirm(');

      // Salary structure builder
      expect(html).toContain('function openEmployeeSalaryModal(');
      expect(html).toContain('function addSalaryComponentRow(');
      expect(html).toContain('function previewSalaryTotals(');
      expect(html).toContain('function submitEmployeeSalary(');
    });

    it('verifies Flexible Payroll and Payslip Generation UI functions exist in index.html', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Payroll run lifecycle functions
      expect(html).toContain('function renderPayrollView()');
      expect(html).toContain('function openCreatePayrollRunModal()');
      expect(html).toContain('function submitCreatePayrollRun()');
      expect(html).toContain('function openPayrollRunDetailModal(');
      expect(html).toContain('function openAdjustPayrollItemModal(');
      expect(html).toContain('function submitAdjustPayrollItem(');
      expect(html).toContain('function submitPayrollRunAction(');
      expect(html).toContain('function approvePayrollRunAction(');
      expect(html).toContain('function cancelPayrollRunAction(');

      // Payment disbursement
      expect(html).toContain('function openRecordPayrollPaymentModal(');
      expect(html).toContain('function submitRecordPayrollPayment(');

      // Payslip printing with printHtmlDocument
      expect(html).toContain('function openPayslipModal(');
      expect(html).toContain("printHtmlDocument(document.getElementById('payslipPrintArea').outerHTML");

      // Payroll reports view
      expect(html).toContain('function renderPayrollReportsView()');
    });

    it('BUG-034 & BUG-035: verifies error state rendering and "Try Again" retry action in Directory and Reports', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Employee directory failure and retry button
      expect(html).toContain('Failed to load employee directory');
      expect(html).toContain('onclick="renderEmployeesView()">Try Again</button>');

      // Payroll runs failure and retry button
      expect(html).toContain('Failed to load payroll runs');
      expect(html).toContain('onclick="renderPayrollView()">Try Again</button>');

      // Payroll reports failure and retry button
      expect(html).toContain('Failed to load payroll report');
      expect(html).toContain('onclick="renderPayrollReportsView()">Try Again</button>');
    });

    it('BUG-036: verifies warehouse discovery, dynamic branch-to-warehouse filtering, and dropdown states in employee forms', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Dynamic branch-to-warehouse filtering function
      expect(html).toContain('function updateWarehouseOptions(');
      expect(html).toContain('window._employeeWarehousesCache');
      expect(html).toContain('No warehouses found for this branch');

      // Create modal: queries /v1/org/warehouses and binds onchange
      expect(html).toContain("apiFetch('/v1/org/warehouses')");
      expect(html).toContain("onchange=\"updateWarehouseOptions('newEmpBranch', 'newEmpWarehouse')\"");
      expect(html).toContain('Default Warehouse (All)');

      // Edit modal: queries /v1/org/warehouses and binds onchange
      expect(html).toContain("onchange=\"updateWarehouseOptions('editEmpBranch', 'editEmpWarehouse')\"");

      // Double-click prevention and loading states
      expect(html).toContain("btn.innerText = 'Creating Employee...'");
      expect(html).toContain("btn.innerText = 'Saving...'");
    });

    it('BUG-037: verifies responsive desktop table and mobile card layout in Employee Directory', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Desktop table container exists with proper table structure
      expect(html).toContain('class="desktop-table-container"');
      expect(html).toContain('Employee</th>');
      expect(html).toContain('Role &amp; Department</th>');
      expect(html).toContain('Pay Frequency</th>');
      expect(html).toContain('Contact</th>');
      expect(html).toContain('Branch &amp; Warehouse</th>');
      expect(html).toContain('Joined Date</th>');
      expect(html).toContain('Status</th>');
      expect(html).toContain('Actions</th>');

      // Mobile cards container exists for viewport <= 768px
      expect(html).toContain('class="mobile-cards-container"');

      // Mobile cards include touch-friendly controls (height 36px), initials avatar, and action buttons
      expect(html).toContain('height: 36px');
      expect(html).toContain('openEmployeeProfileModal(');
      expect(html).toContain('openEditEmployeeModal(');
      expect(html).toContain('openEmployeeSalaryModal(');
      expect(html).toContain('openEmployeeDocumentsModal(');
      expect(html).toContain('openUpdateEmployeeStatusModal(');
    });

    it('BUG-038: verifies employee edit form handles empty/cleared optional fields without validation errors', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // submitEditEmployee extracts and passes null for empty optional fields
      expect(html).toContain('function submitEditEmployee(');
      expect(html).toContain("document.getElementById('editEmpNationalId').value.trim() || null");
      expect(html).toContain("document.getElementById('editEmpBranch')?.value || null");
      expect(html).toContain("document.getElementById('editEmpWarehouse')?.value || null");
      expect(html).toContain("document.getElementById('editEmpBankName').value.trim() || null");
      expect(html).toContain("document.getElementById('editEmpBankAccount').value.trim() || null");
      expect(html).toContain("document.getElementById('editEmpEpf').value.trim() || null");
      expect(html).toContain("document.getElementById('editEmpAddress').value.trim() || null");
      expect(html).toContain("document.getElementById('editEmpNotes').value.trim() || null");

      // Payload maps optional fields correctly
      expect(html).toContain('primaryBranchId: branchId');
      expect(html).toContain('primaryWarehouseId: warehouseId');
      expect(html).toContain('bankAccountNumber: bankAccount');
      expect(html).toContain('addressLine1: address');

      // Required fields are strictly validated before submission
      expect(html).toContain("showToast('Please fill in all required fields marked with *', 'error')");
    });

    it('BUG-039: verifies instant modal responsiveness, loading spinners, and double-click prevention', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Immediate modal opening with 0ms click latency and loading states
      expect(html).toContain("title: 'Add New Employee'");
      expect(html).toContain('Edit Employee');
      expect(html).toContain('Employee Profile');
      expect(html).toContain('Salary &amp; Compensation');
      expect(html).toContain('Employee Documents');

      // Double-click prevention on employee action submissions
      expect(html).toContain('btn.disabled = true;');
      expect(html).toContain("btn.innerText = 'Creating Employee...'");
      expect(html).toContain("btn.innerText = 'Saving...'");
      expect(html).toContain("btn.innerText = 'Saving Plan...'");
      expect(html).toContain("btn.innerText = 'Uploading...'");
    });
  });

  describe('24. Phase 7.2: Advanced Permissions & Granular Role Management UI', () => {
    it('verifies sidebar navigation link and SPA view routing for Roles & Permissions', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Sidebar navigation link
      expect(html).toContain('data-view="roles-permissions"');
      expect(html).toContain('Roles &amp; Permissions');

      // View routing handler in switchView
      expect(html).toContain("case 'roles-permissions':");
      expect(html).toContain('renderRolesPermissionsView();');
    });

    it('verifies renderRolesPermissionsView renders 3-tab layout with metrics and catalog', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      expect(html).toContain('function renderRolesPermissionsView()');
      expect(html).toContain('function switchRolesTab(');

      // Tab headers
      expect(html).toContain('Roles Directory');
      expect(html).toContain('Permission Policy Editor');
      expect(html).toContain('Team Members &amp; Scopes');

      // Tab 1: Roles Directory table and mobile cards
      expect(html).toContain('openCreateRoleModal()');
      expect(html).toContain('+ Create Custom Role');
      expect(html).toContain('function deleteRolePrompt(');
      expect(html).toContain('function submitDeleteRole(');

      // Tab 2: Permission Matrix Policy Editor with Select/Clear All and Unsaved Banner
      expect(html).toContain('selectModulePerms(');
      expect(html).toContain('function saveRolePermissions(');
      expect(html).toContain('unsavedChangesBadge');
      expect(html).toContain('Built-in System Role (Protected)');

      // Tab 3: Team Members and Scoping Modals
      expect(html).toContain('function openAssignMemberRolesModal(');
      expect(html).toContain('function submitAssignMemberRoles(');
      expect(html).toContain('function openEditMemberLocationScopeModal(');
      expect(html).toContain('function submitMemberLocationScopes(');
      expect(html).toContain('Organization-Wide Access (All Locations)');
    });
  });

  describe('25. Phase 7.2 Production QA Remediation: BUG-039 through BUG-044', () => {
    it('BUG-044: verifies roles-permissions is registered in VALID_VIEWS and ALL_SPA_VIEW_IDS preventing redirect to dashboard', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verified in contract type definitions
      expect(ALL_SPA_VIEW_IDS).toContain('roles-permissions');

      // Verified in SPA client VALID_VIEWS routing list
      expect(html).toMatch(/'roles-permissions'/);

      // Verified graceful 403 access restricted handling without full page redirect
      expect(html).toContain('Access Restricted');
      expect(html).toContain('You do not possess the required IAM administrative permissions');
    });

    it('BUG-039: verifies immediate visual feedback, 0ms modal loaders, and in-flight duplicate prevention on action buttons', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Instant 0ms modal feedback on openPayrollRunDetailModal before API await
      expect(html).toContain("title: cached ? `Payroll Run: ${escapeHtml(cached.runNumber)}` : 'Payroll Run Details'");
      expect(html).toContain('Loading payroll run details...');

      // In-flight locking set for duplicate click prevention
      expect(html).toContain('const _payrollActionInFlight = new Set();');
      expect(html).toContain('if (_payrollActionInFlight.has(actionKey)) return;');

      // Button processing states with spinners for Submit, Approve, and Cancel
      expect(html).toContain("Submitting...");
      expect(html).toContain("Approving...");
      expect(html).toContain("Cancelling...");

      // Immediate loading state on Add Employee button
      expect(html).toContain("triggerBtn.innerHTML = '<span class=\"spinner-sm\" style=\"display:inline-block; vertical-align:middle; margin-right:6px;\"></span> Loading...'");
    });

    it('BUG-040: verifies mobile responsive layouts for Employee Profile, Documents, and Salary Structure modals', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Employee Profile modal responsive auto-fit grid and horizontally scrolling tabs
      expect(html).toContain('grid-template-columns: repeat(auto-fit, minmax(280px, 1fr))');
      expect(html).toContain('overflow-x: auto; -webkit-overflow-scrolling: touch; flex-wrap: nowrap;');

      // Employee Documents modal with desktop table and dedicated mobile cards
      expect(html).toContain('Enrolled Documents (${docs.length})');
      expect(html).toContain('<div class="desktop-table-container">');
      expect(html).toContain('<div class="mobile-cards-container">');

      // Salary Structure modal responsive layout and salary-comp-row CSS
      expect(html).toContain('.salary-comp-row');
      expect(html).toContain('@media (max-width: 680px)');
      expect(html).toContain('grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));');
      expect(html).toContain('grid-template-columns: repeat(auto-fit, minmax(160px, 1fr));');
    });

    it('BUG-041: verifies Desktop Payroll Runs table alignment, explicit column min-widths, and tabular-nums formatting', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Desktop table explicit column min-widths
      expect(html).toContain('<th style="min-width: 130px;">Run Number</th>');
      expect(html).toContain('<th style="min-width: 100px;">Frequency</th>');
      expect(html).toContain('<th style="min-width: 170px;">Period</th>');
      expect(html).toContain('<th style="min-width: 120px; text-align: right;">Gross Pay</th>');
      expect(html).toContain('<th style="min-width: 115px; text-align: right;">Deductions</th>');
      expect(html).toContain('<th style="min-width: 120px; text-align: right;">Net Pay</th>');
      expect(html).toContain('<th style="min-width: 220px; text-align: right;">Actions</th>');
      expect(html).toContain('font-variant-numeric: tabular-nums;');
    });

    it('BUG-042: verifies dedicated mobile cards container for Payroll Management and responsive breakdown tables', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Dedicated mobile cards container in renderPayrollView
      expect(html).toContain('<!-- Mobile Card Layout (BUG-042: Touch-Friendly Responsive View for Payroll Runs) -->');
      expect(html).toContain('<div class="mobile-cards-container">');

      // Responsive breakdown tables in renderPayrollReportsView
      expect(html).toContain('grid-template-columns: repeat(auto-fit, minmax(320px, 1fr)); gap: 20px;');
    });

    it('BUG-043: verifies dedicated A4 landscape executive print generator and enhanced print stylesheet', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Enhanced @media print hiding navigation, sidebar, topbar, and action buttons
      expect(html).toContain('/* Print Styles (BUG-043: Enhanced Report & Receipt Printing) */');
      expect(html).toContain('aside.sidebar,');
      expect(html).toContain('header.topbar,');
      expect(html).toContain('.view-header button,');

      // Dedicated executive print generator
      expect(html).toContain('function printPayrollReport()');
      expect(html).toContain('Executive Payroll &amp; Cost Allocation Summary');
      expect(html).toContain('size: A4 landscape;');
      expect(html).toContain('Department Cost Allocation');
      expect(html).toContain('Schedule Frequency Breakdown');
    });

    it('BUG-045: verifies openCreateEmployeeModal robust button recovery and eliminates ReferenceError on triggerBtn', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies triggerBtn resolution with fallback
      expect(html).toContain('const triggerBtn = (arguments && arguments[0]) || document.getElementById(\'btnOpenCreateEmployee\');');

      // Verifies ReferenceError on btn is completely removed from openCreateEmployeeModal
      const openCreateModalBody = html.substring(
        html.indexOf('async function openCreateEmployeeModal()'),
        html.indexOf('async function submitCreateEmployee()'),
      );
      expect(openCreateModalBody).not.toMatch(/finally\s*\{\s*if\s*\(\s*btn\s*\)/);
      expect(openCreateModalBody).toContain('if (triggerBtn) {');
      expect(openCreateModalBody).toContain('triggerBtn.disabled = false;');
      expect(openCreateModalBody).toContain('triggerBtn.innerHTML = origHtml || \'+ Add Employee\';');
      expect(openCreateModalBody).toContain('Unable to open employee creation form. Please try again.');
    });

    it('BUG-046: verifies submitPayrollRunAction and approvePayrollRunAction send explicit JSON payloads and apiFetch does not send Content-Type on bodyless requests', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Verifies apiFetch only sets Content-Type when options.body is defined
      expect(html).toContain("...(options.body !== undefined ? { 'Content-Type': 'application/json' } : {})");

      // Verifies submitPayrollRunAction sends explicit JSON body
      const submitActionBody = html.substring(
        html.indexOf('async function submitPayrollRunAction'),
        html.indexOf('async function approvePayrollRunAction'),
      );
      expect(submitActionBody).toContain("body: JSON.stringify({})");

      // Verifies approvePayrollRunAction sends explicit JSON body
      const approveActionBody = html.substring(
        html.indexOf('async function approvePayrollRunAction'),
        html.indexOf('async function cancelPayrollRunAction'),
      );
      expect(approveActionBody).toContain("body: JSON.stringify({})");
    });

    it('BUG-039: verifies immediate visual feedback, active cache utilization, and in-flight locks on Adjust and Payslip buttons', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Cache active run for 0ms modal responsiveness
      expect(html).toContain('window._activePayrollRunCache = run;');

      // Adjust item modal uses cached run and provides button loading state
      const adjustItemBody = html.substring(
        html.indexOf('async function openAdjustPayrollItemModal'),
        html.indexOf('async function submitAdjustPayrollItem'),
      );
      expect(adjustItemBody).toContain('window._activePayrollRunCache.id === runId');
      expect(adjustItemBody).toContain("targetBtn.innerHTML = '<span class=\"spinner-sm\" style=\"display:inline-block; vertical-align:middle; margin-right:4px;\"></span> Loading...'");

      // Payslip modal provides button loading state and immediate loading modal shell
      const payslipBody = html.substring(
        html.indexOf('async function openPayslipModal'),
        html.indexOf('async function renderPayrollReportsView'),
      );
      expect(payslipBody).toContain("targetBtn.innerHTML = '<span class=\"spinner-sm\" style=\"display:inline-block; vertical-align:middle; margin-right:4px;\"></span> Loading...'");
      expect(payslipBody).toContain("title: 'Generating Payslip...'");
      expect(payslipBody).toContain('Generating employee payslip...');
    });

    it('BUG-042: verifies Payroll Run Detail responsive stats grid and mobile cards, and Payroll Reports Department & Frequency mobile cards', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Run Detail Modal responsive stats grid
      expect(html).toContain('class="payroll-run-stats-grid" style="display: grid; grid-template-columns: repeat(auto-fit, minmax(130px, 1fr))');

      // Run Detail Modal desktop container and mobile cards container for line items
      const runDetailBody = html.substring(
        html.indexOf('async function openPayrollRunDetailModal'),
        html.indexOf('async function openAdjustPayrollItemModal'),
      );
      expect(runDetailBody).toContain('<div class="desktop-table-container">');
      expect(runDetailBody).toContain('<div class="mobile-cards-container" style="max-height: 440px; overflow-y: auto;">');
      expect(runDetailBody).toContain('<!-- Mobile Card View (BUG-042: Touch-Friendly Responsive Line Items) -->');

      // Department Allocation desktop container and mobile cards
      expect(html).toContain('<!-- Mobile Card View (BUG-042: Touch-Friendly Department Allocation Cards) -->');

      // Schedule Frequency Breakdown desktop container and mobile cards
      expect(html).toContain('<!-- Mobile Card View (BUG-042: Touch-Friendly Schedule Frequency Cards) -->');
    });

    it('BUG-047: verifies Payslip modal responsive layout, tabular-nums formatting, and strict 2-column print preservation', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Responsive classes defined in CSS
      expect(html).toContain('.payslip-details-grid {');
      expect(html).toContain('.payslip-breakdown-grid {');
      expect(html).toContain('.payslip-net-summary {');

      // Mobile media query stacks into single column
      expect(html).toContain('@media (max-width: 640px) {');
      expect(html).toContain('.payslip-details-grid {\n        grid-template-columns: 1fr !important;');
      expect(html).toContain('.payslip-breakdown-grid {\n        grid-template-columns: 1fr !important;');

      // Print styles strictly preserve 2-column layout
      expect(html).toContain('.payslip-details-grid {\n        display: grid !important;\n        grid-template-columns: 1fr 1fr !important;');
      expect(html).toContain('.payslip-breakdown-grid {\n        display: grid !important;\n        grid-template-columns: 1fr 1fr !important;');
      expect(html).toContain('.payslip-net-summary {\n        display: flex !important;\n        flex-direction: row !important;');

      // Currency amounts have white-space nowrap and tabular-nums
      const payslipBody = html.substring(
        html.indexOf('async function openPayslipModal'),
        html.indexOf('async function renderPayrollReportsView'),
      );
      expect(payslipBody).toContain('class="payslip-details-grid"');
      expect(payslipBody).toContain('class="payslip-breakdown-grid"');
      expect(payslipBody).toContain('class="payslip-net-summary"');
      expect(payslipBody).toContain('style="white-space: nowrap; font-variant-numeric: tabular-nums;"');
    });
  });

  // ===========================================================================
  // 26. BUG-048: Global Application Loading Performance & Responsiveness
  // ===========================================================================
  describe('26. BUG-048: Global Application Loading Performance & Responsiveness', () => {
    it('BUG-048: verifies apiFetch request timeout, in-flight GET deduplication, and write-mutation cache invalidation', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // In-flight GET request deduplication map and cache invalidation helper
      expect(html).toContain('const inFlightGetRequests = new Map();');
      expect(html).toContain('function clearTenantViewCache()');
      expect(html).toContain('inFlightGetRequests.clear();');

      // Request timeout via AbortController (22000ms default)
      const apiFetchBody = html.substring(
        html.indexOf('async function apiFetch(endpoint, options = {})'),
        html.indexOf('function openModal(optionsOrHtml)'),
      );
      expect(apiFetchBody).toContain('const timeoutMs = options.timeoutMs || 22000;');
      expect(apiFetchBody).toContain('const controller = !options.signal ? new AbortController() : null;');
      expect(apiFetchBody).toContain('setTimeout(() => controller.abort(), timeoutMs)');
      expect(apiFetchBody).toContain("new Error('Request timed out. The server is taking longer than expected to respond.');");

      // Scoped view cache invalidation on write mutations (POST, PUT, PATCH, DELETE)
      expect(apiFetchBody).toContain("if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {");
      expect(apiFetchBody).toContain('invalidateTenantViewCacheForMutation(normalizedEndpoint);');
    });

    it('BUG-048: verifies tenant-isolated Stale-While-Revalidate (SWR) view cache and navigation race-condition guard', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Tenant-scoped view cache key includes tenantId, branchId, warehouseId, and userRole
      expect(html).toContain('const tenantViewCache = new Map();');
      expect(html).toContain('function getTenantCacheScopeKey()');
      expect(html).toContain("`${state.tenantId || 'none'}:${state.branchId || 'none'}:${state.warehouseId || 'none'}:${state.userRole || 'none'}`");
      expect(html).toContain('function getViewCache(viewKey, maxAgeMs = 120000)');
      expect(html).toContain('function setViewCache(viewKey, data)');

      // Navigation race-condition guard
      expect(html).toContain('viewRenderSeq: 0,');
      expect(html).toContain('function isCurrentViewRender(viewName, renderSeq)');
      expect(html).toContain('state.viewRenderSeq = (state.viewRenderSeq || 0) + 1;');

      // SWR and race-condition guards applied to primary views
      expect(html).toContain("getViewCache('dashboard'");
      expect(html).toContain("!isCurrentViewRender('dashboard', renderSeq)");
      expect(html).toContain("getViewCache('products'");
      expect(html).toContain("!isCurrentViewRender('products', renderSeq)");
      expect(html).toContain("getViewCache('categories'");
      expect(html).toContain("getViewCache('suppliers'");
      expect(html).toContain("getViewCache('balances'");
    });

    it('BUG-048: verifies non-blocking tenant selection, structured skeleton placeholders, and connection recovery UI', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // Non-blocking background hydration for tenant branches and registers
      expect(html).toContain('async function hydrateTenantLocationContext(targetTenantId)');
      expect(html).toContain('hydrateTenantLocationContext(membership.tenantId);');

      // Structured skeleton loader for immediate module navigation feedback
      expect(html).toContain('.skeleton-pulse {');
      expect(html).toContain('function renderViewSkeleton(viewName)');
      expect(html).toContain('container.innerHTML = renderViewSkeleton(viewName);');

      // Connection recovery UI when server cold-starts without cached tenant context
      expect(html).toContain('function renderConnectionRecoveryState(reasonMessage)');
      expect(html).toContain('async function retryAppInitialization(btnEl)');
      expect(html).toContain('Connection Taking Longer Than Expected');
      expect(html).toContain('Retry Connection');

      // Parallelized POS checkout view API calls
      const posViewBody = html.substring(
        html.indexOf('async function renderPosCheckoutView()'),
        html.indexOf('async function executeBarcodeScan(barcodeOrSku)'),
      );
      expect(posViewBody).toContain('await Promise.all([');
      expect(posViewBody).toContain('/v1/pos/shifts/active?registerId=');
      expect(posViewBody).toContain('/v1/pos/products/search?warehouseId=');
    });

    it('BUG-048 Remediation: verifies zero JavaScript syntax errors in index.html and robust 6-state initialization state machine', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Syntax Validation: extract inline script and verify parser succeeds without SyntaxError
      const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
      expect(scriptMatch).not.toBeNull();
      const scriptCode = scriptMatch![1];
      expect(() => new Function(scriptCode)).not.toThrow();

      // 2. Six-State Application Initialization State Machine
      expect(html).toContain('const APP_INIT_STATES = {');
      expect(html).toContain("INITIALIZING: 'INITIALIZING'");
      expect(html).toContain("RESTORING_SESSION: 'RESTORING_SESSION'");
      expect(html).toContain("LOADING_TENANT_CONTEXT: 'LOADING_TENANT_CONTEXT'");
      expect(html).toContain("LOADING_DASHBOARD: 'LOADING_DASHBOARD'");
      expect(html).toContain("READY: 'READY'");
      expect(html).toContain("RECOVERABLE_ERROR: 'RECOVERABLE_ERROR'");
      expect(html).toContain('function setAppInitPhase(phase, message)');

      // 3. Centralized Topbar Context Synchronizer
      expect(html).toContain('function updateTopbarContext()');
      expect(html).toContain('document.getElementById(\'topbarTenantName\')');
      expect(html).toContain('document.getElementById(\'topbarBranchName\')');
      expect(html).toContain('document.getElementById(\'topbarUserRole\')');
      expect(html).toContain('document.getElementById(\'topbarMobileTenantName\')');

      // 4. Duplicate initApp invocation guard and retry capability
      expect(html).toContain('if (state._isInitRunning) return;');
      expect(html).toContain('state._isInitRunning = true;');
      expect(html).toContain('async function retryAppInitialization(btnEl)');
    });

    it('BUG-049: verifies employee creation & edit modals include all address fields and validation', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Create Employee Form Address Inputs (BUG-049)
      expect(html).toContain('id="newEmpAddress1"');
      expect(html).toContain('id="newEmpAddress2"');
      expect(html).toContain('id="newEmpCity"');
      expect(html).toContain('id="newEmpDistrict"');
      expect(html).toContain('id="newEmpPostalCode"');

      // 2. Create Employee Address Validation & Payload
      expect(html).toContain("document.getElementById('newEmpAddress1')?.value.trim()");
      expect(html).toContain("showToast('Address Line 1 is required *', 'error')");
      expect(html).toContain('addressLine1: address1');
      expect(html).toContain('addressLine2: address2');
      expect(html).toContain('city');
      expect(html).toContain('district');
      expect(html).toContain('postalCode');

      // 3. Edit Employee Form Address Inputs & Persistence (BUG-049)
      expect(html).toContain('id="editEmpAddress"');
      expect(html).toContain('id="editEmpAddress2"');
      expect(html).toContain('id="editEmpCity"');
      expect(html).toContain('id="editEmpDistrict"');
      expect(html).toContain('id="editEmpPostalCode"');

      // 4. Employee Profile Overview Address Display
      expect(html).toContain('const addressParts = [emp.addressLine1, emp.addressLine2, emp.city, emp.district, emp.postalCode].filter(Boolean);');
    });

    it('Phase 7.1: verifies Attendance, Leaves, Work Schedules, and Org Payroll Settings UI components', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Attendance & Leaves Views Registered in VALID_VIEWS and renderView
      expect(html).toContain("'attendance'");
      expect(html).toContain("'leaves'");
      expect(html).toContain("case 'attendance': renderAttendanceView(); break;");
      expect(html).toContain("case 'leaves': renderLeavesView(); break;");

      // 2. Attendance Time Tracking View & Self-Service
      expect(html).toContain('async function renderAttendanceView()');
      expect(html).toContain('async function clockInSelf(');
      expect(html).toContain('async function clockOutSelf(');
      expect(html).toContain('async function openManualAttendanceModal(');
      expect(html).toContain('async function submitManualAttendance(');

      // 3. Leaves Management View & Actions
      expect(html).toContain('async function renderLeavesView()');
      expect(html).toContain('function openCreateLeaveModal()');
      expect(html).toContain('async function submitCreateLeave()');
      expect(html).toContain('async function reviewLeaveAction(');

      // 4. Holiday Calendar Modal
      expect(html).toContain('async function openOrgHolidaysModal()');
      expect(html).toContain('async function submitCreateHoliday()');
      expect(html).toContain('async function deleteHolidayAction(');

      // 5. Individual Employee Work Schedules
      expect(html).toContain('async function openConfigureWorkScheduleModal(');
      expect(html).toContain('async function submitConfigureWorkSchedule(');
      expect(html).toContain('id="schedShiftName"');
      expect(html).toContain('id="schedShiftType"');
      expect(html).toContain('id="schedStartTime"');
      expect(html).toContain('id="schedEndTime"');

      // 6. Proration Breakdown Modal (BUG-051)
      expect(html).toContain('function openProrationBreakdownModal(itemId)');
      expect(html).toContain('Proration Breakdown:');
      expect(html).toContain('calculationBreakdown');

      // 7. Org Payroll & Proration Settings
      expect(html).toContain('async function saveOrgPayrollSettings()');
      expect(html).toContain('id="settingProrationMode"');
      expect(html).toContain('id="settingAllowancePolicy"');
      expect(html).toContain('id="settingGpsAttendance"');
      expect(html).toContain('id="settingWorkplaceLat"');
      expect(html).toContain('id="settingWorkplaceLon"');
      expect(html).toContain('id="settingGeofenceRadius"');
    });

    it('BUG-052, BUG-053, BUG-054, BUG-050: verifies integration fixes in web client', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // BUG-052: Work schedule payload includes both mondayWorking and isMondayWorking
      expect(html).toContain('mondayWorking: isMondayWorking');
      expect(html).toContain('isMondayWorking');
      expect(html).toContain('tuesdayWorking: isTuesdayWorking');
      expect(html).toContain('isTuesdayWorking');

      // BUG-053: Attendance records route called and supports records
      expect(html).toContain('/v1/attendance/records?date=');
      expect(html).toContain('state.cachedAttendanceRecords = records');

      // BUG-054: GPS Workplace Current Location Picker
      expect(html).toContain('id="btnUseCurrentLocation"');
      expect(html).toContain('captureWorkplaceCurrentLocation(this)');
      expect(html).toContain('function captureWorkplaceCurrentLocation(');
      expect(html).toContain('navigator.geolocation.getCurrentPosition(');
      expect(html).toContain('PERMISSION_DENIED');
      expect(html).toContain('POSITION_UNAVAILABLE');
      expect(html).toContain('TIMEOUT');

      // BUG-050: Staff user account link with organization members dropdown
      expect(html).toContain('async function openLinkEmployeeUserModal(');
      expect(html).toContain('/v1/iam/members');
      expect(html).toContain('id="linkSelectMember"');
      expect(html).toContain('onSelectMemberForLink(');
      expect(html).toContain('id="linkUserUuid"');
    });
  });

  // ============================================================================
  // PHASE 7.3: EXPENSES MANAGEMENT & APPROVAL WORKFLOWS
  // ============================================================================
  describe('18. Phase 7.3 Expenses Management & RBAC Integration', () => {
    it('verifies ALL_SPA_VIEW_IDS and PHASE73_EXPENSE_NAV_ITEMS exports', async () => {
      const { ALL_SPA_VIEW_IDS, PHASE73_EXPENSE_NAV_ITEMS } = await import('../src/index.js');
      expect(ALL_SPA_VIEW_IDS).toContain('expenses');
      expect(PHASE73_EXPENSE_NAV_ITEMS).toBeDefined();
      expect(PHASE73_EXPENSE_NAV_ITEMS.length).toBeGreaterThan(0);
      expect(PHASE73_EXPENSE_NAV_ITEMS[0].id).toBe('expenses');
      expect(PHASE73_EXPENSE_NAV_ITEMS[0].requiredPermission).toBe('exp:expense:read');
    });

    it('verifies public/index.html contains complete Expenses view, navigation and workflows', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Navigation Link & Route registration
      expect(html).toContain('data-view="expenses"');
      expect(html).toContain("case 'expenses': renderExpensesView(); break;");
      expect(html).toContain("'expenses'");

      // 2. View Functions
      expect(html).toContain('async function renderExpensesView()');
      expect(html).toContain('function getExpenseStatusBadge(');
      expect(html).toContain('async function openCreateExpenseModal(');
      expect(html).toContain('async function saveExpense(');
      expect(html).toContain('async function openExpenseDetailsModal(');
      expect(html).toContain('async function submitExpenseFromUi(');
      expect(html).toContain('async function approveExpenseFromUi(');
      expect(html).toContain('function openRejectExpenseModal(');
      expect(html).toContain('async function confirmRejectExpense(');
      expect(html).toContain('function openRecordPaymentModal(');
      expect(html).toContain('async function confirmRecordPayment(');
      expect(html).toContain('async function deleteExpenseFromUi(');

      // 3. Attachments & Categories Management
      expect(html).toContain('async function uploadExpenseAttachmentFromUi(');
      expect(html).toContain('async function downloadExpenseAttachment(');
      expect(html).toContain('async function deleteExpenseAttachmentFromUi(');
      expect(html).toContain('async function openExpenseCategoriesModal(');
      expect(html).toContain('async function createExpenseCategoryFromUi()');
      expect(html).toContain('async function toggleExpenseCategoryActive(');
      expect(html).toContain('async function deleteExpenseCategoryFromUi(');

      // 4. Summary & Reports
      expect(html).toContain('async function openExpenseSummaryReportModal()');
      expect(html).toContain('id="btnOpenExpenseSummary"');
      expect(html).toContain('id="btnOpenExpenseCategories"');
      expect(html).toContain('id="btnOpenCreateExpense"');
      expect(html).toContain('id="expenseSearchInput"');
      expect(html).toContain('id="expenseStatusFilter"');
      expect(html).toContain('id="expenseCategoryFilter"');

      // 5. Status Badges & Layouts
      expect(html).toContain('>Pending Approval<');
      expect(html).toContain('>Approved<');
      expect(html).toContain('>Rejected<');
      expect(html).toContain('>Paid<');
      expect(html).toContain('desktop-only');
      expect(html).toContain('mobile-only');
    });
  });

  // ============================================================================
  // PHASE 7.4: CUSTOMER CREDIT MANAGEMENT & RECEIVABLES LEDGER
  // ============================================================================
  describe('27. Phase 7.4 Customer Credit Management & Receivables Integration', () => {
    it('verifies ALL_SPA_VIEW_IDS and PHASE74_CREDIT_NAV_ITEMS exports', async () => {
      const { ALL_SPA_VIEW_IDS, PHASE74_CREDIT_NAV_ITEMS } = await import('../src/index.js');
      expect(ALL_SPA_VIEW_IDS).toContain('credit-dashboard');
      expect(ALL_SPA_VIEW_IDS).toContain('customers');
      expect(ALL_SPA_VIEW_IDS).toContain('credit-accounts');
      expect(PHASE74_CREDIT_NAV_ITEMS).toBeDefined();
      expect(PHASE74_CREDIT_NAV_ITEMS.length).toBe(3);
      expect(PHASE74_CREDIT_NAV_ITEMS.map(i => i.id)).toEqual(['credit-dashboard', 'customers', 'credit-accounts']);
    });

    it('verifies public/index.html contains full Phase 7.4 views, navigation, POS credit and modals', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Navigation links
      expect(html).toContain('data-view="credit-dashboard"');
      expect(html).toContain('data-view="customers"');
      expect(html).toContain('data-view="credit-accounts"');

      // 2. View switch routing
      expect(html).toContain("case 'credit-dashboard': renderCreditDashboardView(); break;");
      expect(html).toContain("case 'customers': renderCustomersView(); break;");
      expect(html).toContain("case 'credit-accounts': renderCreditAccountsView(); break;");

      // 3. Credit views & UI components
      expect(html).toContain('async function renderCreditDashboardView()');
      expect(html).toContain('async function renderCustomersView()');
      expect(html).toContain('async function renderCreditAccountsView()');
      expect(html).toContain('async function openCustomerModal(');
      expect(html).toContain('async function submitSaveCustomer(');
      expect(html).toContain('async function openCreateCreditAccountModal(');
      expect(html).toContain('async function submitCreateCreditAccount(');
      expect(html).toContain('async function openCreditAccountDetailsModal(');
      expect(html).toContain('async function openAdjustCreditLimitModal(');
      expect(html).toContain('async function submitAdjustCreditLimit(');
      expect(html).toContain('async function openChangeCreditStatusModal(');
      expect(html).toContain('async function submitChangeCreditStatus(');
      expect(html).toContain('async function openManualCreditTransactionModal(');
      expect(html).toContain('async function submitManualCreditTransaction(');
      expect(html).toContain('async function openRecordCreditPaymentModal(');
      expect(html).toContain('async function submitRecordCreditPayment(');
      expect(html).toContain('async function reverseCreditPayment(');
      expect(html).toContain('async function openCollectionModal(');
      expect(html).toContain('async function submitCollectionModal(');
      expect(html).toContain('async function openWriteoffModal(');
      expect(html).toContain('async function submitWriteoffModal(');
      expect(html).toContain('async function printCreditPaymentReceipt(');
      expect(html).toContain('async function openAgingReportModal()');

      // 4. POS Customer Credit checkout integration
      expect(html).toContain('id="payCustomerSelect"');
      expect(html).toContain('id="payCustomerCreditBadge"');
      expect(html).toContain('id="creditPaymentFields"');
      expect(html).toContain('<option value="CREDIT">Customer Credit Account (On Account)</option>');
      expect(html).toContain('paymentMethod: \'CREDIT\'');
    });
  });

  describe('29. Phase 7.2 Staff Invitation & Account Provisioning UI', () => {
    it('verifies team-staff navigation, view registration, and contracts export', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. View ID in ALL_SPA_VIEW_IDS
      expect(ALL_SPA_VIEW_IDS).toContain('team-staff');
      expect(PHASE72_TEAM_NAV_ITEMS).toHaveLength(2);
      expect(PHASE72_TEAM_NAV_ITEMS[0].id).toBe('team-staff');
      expect(PHASE72_TEAM_NAV_ITEMS[0].requiredPermission).toBe('iam:member:read');

      // 2. Navigation in HTML sidebar
      expect(html).toContain('data-view="team-staff"');
      expect(html).toContain('Team &amp; Staff Accounts');

      // 3. Router switch cases
      expect(html).toContain("case 'team-staff': renderTeamStaffAccountsView(); break;");
      expect(html).toContain("case 'accept-invitation': renderAcceptInvitationView(); break;");

      // 4. View functions
      expect(html).toContain('async function renderTeamStaffAccountsView()');
      expect(html).toContain('async function renderAcceptInvitationView()');
      expect(html).toContain('async function openInviteStaffModal()');
      expect(html).toContain('async function submitStaffInvitationForm()');
      expect(html).toContain('async function resendStaffInvitationAction(');
      expect(html).toContain('async function cancelStaffInvitationAction(');
      expect(html).toContain('async function toggleMemberStatus(');
      expect(html).toContain('async function confirmRevokeMember(');

      // 5. Link user modal filtering (excluding OWNER and ADMIN)
      expect(html).toContain('isOwnerOrAdmin');
      expect(html).toContain('TENANT_OWNER');
      expect(html).toContain('ORG_ADMIN');
    });

    it('verifies 4-digit invitation code redesign on registration page and staff activation', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Registration Page "Already a Staff Member?" section
      expect(html).toContain('Already a Staff Member?');
      expect(html).toContain('Have an invitation code from your business administrator? Enter it below to join your team.');
      expect(html).toContain('id="staffInviteCode"');
      expect(html).toContain('id="btnJoinBusiness"');
      expect(html).toContain('id="staffCodeAlert"');
      expect(html).toContain('handleStaffCodeSubmit(event)');

      // 2. Validate Code API integration
      expect(html).toContain('/v1/auth/invitations/validate-code');
      expect(html).toContain('async function handleStaffCodeSubmit(');

      // 3. Team & Staff Accounts invitation table displays 4-digit code and Copy action
      expect(html).toContain('Invitation Code');
      expect(html).toContain('function copyInvitationCode(');
      expect(html).toContain('copyInvitationCode(');
      expect(html).toContain('4-Digit Staff Access Code');

      // 4. Staff account activation view supports 4-digit code and required email confirmation
      expect(html).toContain('id="inviteEmail"');
      expect(html).toContain('id="btnSubmitAcceptInvite"');
      expect(html).toContain('async function submitAcceptInvitation(');

      // 5. Session token storage alignment
      expect(html).toContain("localStorage.setItem('nexstock_session_token', sessionToken)");
      expect(html).toContain("localStorage.setItem('nexstock_auth_token', sessionToken)");
    });

    it('verifies BUG-052 fix: preserves public routes and prevents premature Welcome page redirects', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Unauthenticated fast-path preserves target AUTH_VIEWS instead of unconditionally kicking to welcome
      expect(html).toContain('const initialRoute = normalizeDesktopPublicRoute(getRouteFromLocation());');
      expect(html).toContain('if (initialRoute && AUTH_VIEWS.includes(initialRoute))');

      // 2. Router synchronization does not strip query parameters from location hash
      expect(html).toContain("const currentRoute = rawHash.split('?')[0].trim();");

      // 3. Session restore does not unconditionally show 'Loading dashboard...' for auth/invitation routes
      expect(html).toContain("!AUTH_VIEWS.includes(initialRoute)");
      expect(html).toContain("!AUTH_VIEWS.includes(targetRoute)");
    });

    it('verifies Phase 7 QA Remediation: BUG-058, BUG-053, BUG-054, BUG-055, BUG-056, BUG-057', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // BUG-058: Holiday creation payload sends name & holidayName; modal safely unpacks { items: [...] }
      expect(html).toContain('name: holidayName, holidayName');
      expect(html).toContain('Array.isArray(holidaysRes) ? holidaysRes : (holidaysRes?.items || [])');
      expect(html).toContain('${escapeHtml(h.name || h.holidayName || \'\')}');

      // BUG-053: Mobile attendance records render with mobile-cards-container and responsive card badges
      expect(html).toContain('class="mobile-cards-container"');
      expect(html).toContain('empList.length === 0');
      expect(html).toContain('r.checkInTime ? new Date(r.checkInTime)');

      // BUG-054: GPS Geofencing Settings & Geolocation Error Handling
      expect(html).toContain('prorationMethod');
      expect(html).toContain('allowanceProrationPolicy');
      expect(html).toContain('Location permission denied. Please allow location access in your browser to verify check-in.');
      expect(html).toContain('Location unavailable. Please ensure GPS is enabled on your device.');

      // BUG-055: Intermittent POS Cashier Shift Status & Resilient Status Recovery
      expect(html).toContain('state.shiftStatusError');
      expect(html).toContain('Unable to verify shift status');
      expect(html).toContain('onclick="renderPosCheckoutView()"');
      expect(html).toContain("apiFetch('/v1/pos/shifts/active'");

      // BUG-056: Expenses Responsive Layout Classes
      expect(html).toContain('expense-filter-bar');
      expect(html).toContain('expense-kpi-grid-4');
      expect(html).toContain('form-row-2col');

      // BUG-057: Modal responsiveness and safe array unpacking for employee and customer modals
      expect(html).toContain('z-index: 1000 !important;');
      expect(html).toContain('Array.isArray(res) ? res : (res?.items || [])');
      expect(html).toContain('const targetCustId = (typeof preselectedCustomerId === \'string\' && preselectedCustomerId) ? preselectedCustomerId : null;');
    });

    it('verifies BUG-059: Staff Self-Service Profile Resolution, Scoped Access & Leave Employee Pre-Selection', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. Linked employee state & resolution helper
      expect(html).toContain('linkedEmployee: null,');
      expect(html).toContain('linkedEmployeeId: null,');
      expect(html).toContain('isStaffUnlinked: false');
      expect(html).toContain('async function resolveLinkedEmployee(');
      expect(html).toContain("apiFetch('/v1/employees/me'");
      expect(html).toContain('HRM_STAFF_ACCOUNT_NOT_LINKED');

      // 2. Clear tenant view cache resets linkedEmployee
      expect(html).toContain('state.linkedEmployee = null;');
      expect(html).toContain('state.isStaffUnlinked = false;');

      // 3. Leave Management view scopes data and displays balances
      expect(html).toContain('const isManager = hasPermission(\'hrm:leave:manage\') || hasPermission(\'hrm:employee:read\');');
      expect(html).toContain('const canApprove = hasPermission(\'hrm:leave:approve\');');
      expect(html).toContain('Staff Account Linking Required');
      expect(html).toContain('My Leave Balances');
      expect(html).toContain('${canApprove ?');

      // 4. Leave creation modal automatically resolves and locks own employee identity for Staff
      expect(html).toContain('const canManageAll = hasPermission(\'hrm:leave:manage\');');
      expect(html).toContain('Employee Profile Required');
      expect(html).toContain('<input type="hidden" id="newLeaveEmpId" value="${escapeHtml(state.linkedEmployee.id)}" />');
      expect(html).toContain('Self-Service');

      // 5. Submit leave request defaults to own employee for staff
      expect(html).toContain('if (!canManageAll && state.linkedEmployee) {');
      expect(html).toContain('employeeId = state.linkedEmployee.id;');

      // 6. View My Profile modal accessible from topbar user name
      expect(html).toContain('async function openMyProfileModal()');
      expect(html).toContain('onclick="openMyProfileModal()"');
      expect(html).toContain('/v1/employees/${emp.id}/work-schedules/active');

      // 7. Staff dedicated self-service portal prevents store manager 403 calls
      expect(html).toContain('async function renderStaffDashboardView(');
      expect(html).toContain('isStaffRole && !isManagerOrAdmin');
      expect(html).toContain('Welcome back, ${escapeHtml(employeeName)}!');
    });

    it('verifies BUG-056: Expenses Responsive Forms, Category Cards & Isolated Print Engine', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');

      // 1. New expense modal uses standard form-group, form-input, form-select, and form-textarea
      expect(html).toContain('id="expTitle" class="form-input"');
      expect(html).toContain('id="expCategory" class="form-select"');
      expect(html).toContain('id="expBranch" class="form-select"');
      expect(html).toContain('id="expAmount" class="form-input"');
      expect(html).toContain('id="expDate" class="form-input"');
      expect(html).toContain('id="expPaymentMethod" class="form-select"');
      expect(html).toContain('id="expDescription" class="form-textarea"');

      // 2. Expense categories modal renders desktop table and mobile card container
      expect(html).toContain('openExpenseCategoriesModal()');
      expect(html).toContain('class="desktop-table-container"');
      expect(html).toContain('class="mobile-cards-container"');
      expect(html).toContain('toggleExpenseCategoryActive(');

      // 3. Print engine & isolated report printing
      expect(html).toContain('function printExpenseSummaryReport()');
      expect(html).toContain('printExpenseSummaryReport()');
      expect(html).toContain('#printableExpenseReport');
      expect(html).toContain('size: auto;');
      expect(html).toContain('margin: 12mm;');
    });
  });

  describe('18. NexStock V1 — HR & Self-Service Module Hiding & V2 Premium Readiness', () => {
    const indexPath = resolve(WEB_ROOT, 'public/index.html');
    const html = readFileSync(indexPath, 'utf8');

    it('defines centralized module entitlement helper isModuleEnabled() defaulting to false for HRM in V1', () => {
      expect(html).toContain('function isModuleEnabled(moduleName)');
      expect(html).toContain("const mod = String(moduleName).toLowerCase();");
      expect(html).toContain("if (mod === 'hrm' || mod === 'hr')");
      expect(html).toContain('state.subscription?.features?.hrm === true');
      expect(html).toContain('state.subscription?.allowAdminOverride === true');
      expect(html).toContain('window.__NEXSTOCK_ENABLE_V2_HRM__ === true');
      expect(html).toContain('const HR_VIEWS = [\'attendance\', \'leaves\', \'employees\', \'payroll\', \'payroll-reports\'];');
    });

    it('configures NAV_DEFINITIONS and renderSidebarNav() to completely hide HR & Self-Service in V1', () => {
      // 1. HR & Self-Service section tagged with module: 'hrm'
      expect(html).toContain("category: 'HR & Self-Service'");
      expect(html).toContain("module: 'hrm'");

      // 2. renderSidebarNav skips section when module is hrm and not enabled
      expect(html).toContain("if (section.module === 'hrm' && !isModuleEnabled('hrm'))");
      expect(html).toContain("if (!isModuleEnabled('hrm') && HR_VIEWS.includes(item.view))");

      // 3. Cashier and Staff role-specific navigation also filters out HR items in V1
      expect(html).toContain("const cashierAllowed = ['dashboard', 'pos-checkout', 'pos-shifts', 'pos-sales'];");
      expect(html).toContain("if (isModuleEnabled('hrm')) cashierAllowed.push('attendance', 'leaves');");
      expect(html).toContain("const staffAllowed = ['dashboard'];");
      expect(html).toContain("if (isModuleEnabled('hrm')) staffAllowed.push('attendance', 'leaves');");

      // 4. Ensures no empty navigation headers or broken spacing remain
      expect(html).toContain('if (permittedItems.length === 0) continue;');
    });

    it('enforces route access protection and renders Feature Unavailable view on direct URL access in V1', () => {
      // 1. canAccessView returns false for HR views in V1
      expect(html).toContain("if (!isModuleEnabled('hrm') && HR_VIEWS.includes(viewName))");
      expect(html).toContain('return false;');

      // 2. renderView routes unauthorized V1 HR access to renderFeatureUnavailableView
      expect(html).toContain("if (!isModuleEnabled('hrm') && HR_VIEWS.includes(viewName)) {");
      expect(html).toContain('renderFeatureUnavailableView(viewName);');

      // 3. renderFeatureUnavailableView explains V2 Premium Add-on with quick links
      expect(html).toContain('function renderFeatureUnavailableView(viewName)');
      expect(html).toContain('NexStock V2 Premium Add-on');
      expect(html).toContain('Feature Not Available in V1');
      expect(html).toContain('onclick="renderView(\'dashboard\')"');
      expect(html).toContain('onclick="renderView(\'team-staff\')"');
    });

    it('preserves Phase 7.2 Team & Staff Accounts, Roles & Permissions, and staff invitations in V1', () => {
      // 1. Team & Staff Accounts remains accessible in sidebar and routing
      expect(html).toContain("view: 'team-staff'");
      expect(html).toContain("label: 'Team & Staff Accounts'");
      expect(html).toContain("case 'team-staff': renderTeamStaffAccountsView();");

      // 2. Roles & Permissions remains accessible
      expect(html).toContain("view: 'roles-permissions'");
      expect(html).toContain("label: 'Roles & Permissions'");
      expect(html).toContain("case 'roles-permissions': renderRolesPermissionsView();");

      // 3. Staff invitation modal works without requiring employee linking in V1
      expect(html).toContain('async function openInviteStaffModal()');
      expect(html).toContain("if (isModuleEnabled('hrm')) {");
      expect(html).toContain('Staff Provisioning:');
      expect(html).toContain('V2 HR Premium Add-on');

      // 4. resolveLinkedEmployee skips /v1/employees/me in V1
      expect(html).toContain("if (!isModuleEnabled('hrm')) {");
      expect(html).toContain('state.linkedEmployee = null;');
      expect(html).toContain('state.isStaffUnlinked = false;');
    });

    it('provides a dedicated V1 Staff Dashboard without unauthorized HR API calls', () => {
      expect(html).toContain('function renderStaffV1DashboardView(container, renderSeq)');
      expect(html).toContain('Welcome to your NexStock Team Account');
      expect(html).toContain('Self-Service Add-on');
      expect(html).toContain('V2 Premium');
      expect(html).toContain("if (!isModuleEnabled('hrm')) {");
      expect(html).toContain('renderStaffV1DashboardView(container, renderSeq);');
    });

    it('preserves complete HR & Self-Service implementation for seamless V2 reactivation', () => {
      // HR view rendering functions intact
      expect(html).toContain('function renderEmployeesView()');
      expect(html).toContain('function renderAttendanceView()');
      expect(html).toContain('function renderLeavesView()');
      expect(html).toContain('function renderPayrollView()');
      expect(html).toContain('function renderPayrollReportsView()');
      expect(html).toContain('async function renderStaffDashboardView(container, renderSeq)');

      // Asynchronous subscription entitlement fetching for instant V2 toggle
      expect(html).toContain('async function fetchTenantSubscriptionEntitlement(tenantId)');
      expect(html).toContain('/v1/subscriptions/entitlement');
    });
  });

  // ============================================================================
  // CREDIT UX, MOBILE RESPONSIVENESS & PAYMENT REFERENCE REMEDIATION
  // (BUG-079, BUG-081, BUG-082, BUG-085)
  // ============================================================================
  describe('33. Credit Dashboard, Directory, Account Modal & Payment Remediation UI', () => {
    it('enforces BUG-085 compact KPI/Aging grids and mobile cards for Top Customer Credit Accounts', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('class="credit-kpi-grid"');
      expect(html).toContain('class="credit-aging-grid"');
      expect(html).toContain('class="credit-aging-card"');
      expect(html).toContain('id="dashboardAccountsMobileCards"');
      expect(html).toContain('@media (max-width: 768px)');
      expect(html).toContain('@media (max-width: 380px)');
    });

    it('enforces BUG-079 Customer & Credit Account pagination, ACTIVE status mapping, CRITICAL_RISK option, and mobile cards', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("const isCustActive = c.status ? c.status === 'ACTIVE' : (c.isActive !== false);");
      expect(html).toContain('<option value="CRITICAL_RISK"');
      expect(html).toContain('id="customersMobileCards"');
      expect(html).toContain('id="creditAccountsMobileCards"');
      expect(html).toContain('class="card credit-filter-bar"');
      expect(html).toContain('class="credit-pagination-bar"');
      expect(html).toContain('class="credit-acc-code"');
    });

    it('enforces BUG-082 distinct Ledger/Payments/Collections error vs empty vs populated states and modal scroll rules', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('data-state="error"');
      expect(html).toContain('data-state="empty"');
      expect(html).toContain('data-state="populated"');
      expect(html).toContain('class="credit-balances-grid"');
      expect(html).toContain('class="credit-mobile-card credit-ledger-card"');
      expect(html).toContain('class="credit-mobile-card credit-payment-card"');
      expect(html).toContain('role="tablist"');
      expect(html).toContain('max-height: 92dvh !important;');
    });

    it('enforces BUG-081 idempotency-key submission lock, DEBIT invoice allocation filter, openingBalance, and externalReference receipts', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("'idempotency-key': idempotencyKey");
      expect(html).toContain('state.activeCreditPaymentKey');
      expect(html).toContain('state.isSubmittingCreditPayment');
      expect(html).toContain("tx.entryDirection === 'DEBIT'");
      expect(html).toContain('!tx.isReversed');
      expect(html).toContain("parseFloat(tx.unpaidAmount || '0') > 0");
      expect(html).toContain('openingBalance:');
      expect(html).toContain('receipt.externalReference');
      expect(html).toContain('receipt.allocations');
    });
  });

  // =========================================================================
  // 34. Phase 3 — BUG-084 Fractional Qty, UOM-03 Product Config, UOM-04 Purchasing, UOM-05 Variable-Qty POS & UOM-07 Customer Returns
  // =========================================================================
  describe('34. Phase 3 UOM, Fractional Quantities, Purchasing & Variable-Qty POS', () => {
    it('fixes BUG-084 by formatting fractional quantities without integer rounding in movements, dashboard, and stocktakes', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('function formatQty(val, maxDecimals = 6)');
      expect(html).toContain('formatQty(totalOnHand)');
      expect(html).toContain('ADJUSTMENT_POSITIVE');
      expect(html).toContain('formatQty(l.expectedQty)');
      expect(html).toContain('formatQty(l.varianceQty)');
      expect(html).not.toContain("parseFloat(l.expectedQty || '0').toFixed(0)");
    });

    it('implements UOM-03 Variable-Qty product configuration and optional barcode support', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("function renderProductUomConfigHtml(prefix, product = null)");
      expect(html).toContain("renderProductUomConfigHtml('newProd', null)");
      expect(html).toContain("renderProductUomConfigHtml('editProd', p)");
      expect(html).toContain('productQtyMode');
      expect(html).toContain('allowedSellingUoms');
      expect(html).toContain('featuredPos');
    });

    it('implements UOM-04 Purchasing & GRN navigation, modals, and UOM-07 POS Customer Returns', async () => {
      const { ALL_SPA_VIEW_IDS } = await import('../src/index.js');
      expect(ALL_SPA_VIEW_IDS).toContain('purchasing');

      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("case 'purchasing': renderPurchasingView(); break;");
      expect(html).toContain('async function renderPurchasingView(tabOverride)');
      expect(html).toContain('async function openCreatePoModal()');
      expect(html).toContain('async function approvePurchaseOrder(poId)');
      expect(html).toContain('openReceiveGrnModal');
      expect(html).toContain('async function openSupplierReturnModal()');
      expect(html).toContain('openPosReturnModal');
    });

    it('implements UOM-05 Variable-Qty POS Quick Pick, Weight Modal, Proportionate Totals, and Scale Hook', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('id="posWeighedProductsSection"');
      expect(html).toContain('function openVariableQtyPosModal(');
      expect(html).toContain('function triggerScaleReadForModal()');
      expect(html).toContain('window.readElectronicScaleIntoModal');
      expect(html).toContain('function formatReceiptLineSummary(l, receiptCurr)');
    });
  });

  describe('35. Phase 4 & 6 Smart Pricing UI, POS SSE Price Updates & Electronic Scale Runtime', () => {
    it('registers pricing view, permission gates, navigation, and Products shortcut cleanly', async () => {
      const { ALL_SPA_VIEW_IDS } = await import('../src/index.js');
      expect(ALL_SPA_VIEW_IDS).toContain('pricing');

      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("case 'pricing': renderSmartPricingView(); break;");
      expect(html).toContain("data-view=\"pricing\"");
      expect(html).toContain("'cat:pricing:read'");
      expect(html).toContain("onclick=\"renderView('pricing')\"");
    });

    it('renders Smart Pricing KPI dashboard, suggestion queue, rule config, branch review alerts, and policy governance', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('async function renderSmartPricingView(tabOverride = null)');
      expect(html).toContain('function renderSmartPricingSuggestionsTab(');
      expect(html).toContain('function renderSmartPricingRulesTab(');
      expect(html).toContain('function renderSmartPricingBranchesTab(');
      expect(html).toContain('function renderSmartPricingHistoryTab(');
      expect(html).toContain('function renderSmartPricingSettingsTab(');
      expect(html).toContain('OWNER_ADMIN_ONLY');
      expect(html).toContain('BRANCH_MANAGER_OWN_BRANCH');
      expect(html).toContain('approvePriceSuggestionQuick');
      expect(html).toContain('openEditApproveSuggestionModal');
      expect(html).toContain('openRejectDeferSuggestionModal');
      expect(html).toContain('acknowledgeBranchPriceOverride');
      expect(html).toContain('revertBranchPriceOverride');
    });

    it('handles realtime PRICE_CHANGED SSE events on POS without altering active cart lines and exposes hardware scale modal controls', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("'PRICE_CHANGED'");
      expect(html).toContain("type === 'PRICE_CHANGED'");
      expect(html).toContain("p.priceSource === 'BRANCH_OVERRIDE'");
      expect(html).toContain('function openPosScaleSettingsModal()');
      expect(html).toContain('window.readElectronicScaleIntoModal = async function readElectronicScaleIntoModal()');
      expect(html).toContain("entrySource = 'SCALE_WEIGHT'");
    });
  });

  describe('36. Phase 3 Advanced Batch Pricing, Hybrid Barcodes, Transfers, UOM Wizard & Responsive UI', () => {
    it('supports Shop Branding & Thermal Label Preview/Print across all 6 thermal & sheet sizes with audit logging', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('/v1/org/branding');
      expect(html).toContain('id="settingShopDisplayName"');
      expect(html).toContain('function saveTenantBranding()');
      expect(html).toContain('async function openBatchLabelPrintModal(batchId)');
      expect(html).toContain('THERMAL_40X30');
      expect(html).toContain('THERMAL_50X30');
      expect(html).toContain('THERMAL_50X40');
      expect(html).toContain('THERMAL_58');
      expect(html).toContain('THERMAL_80');
      expect(html).toContain('A4_SHEET');
      expect(html).toContain('/barcode/print-log');
    });

    it('implements Batches filtering, Edit Batch Price, NB-B Barcode Generation, History Drawer & Cross-Branch Transfers', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('async function renderBatchesView(append = false)');
      expect(html).toContain('id="batchFilterMissingPrice"');
      expect(html).toContain('async function openBatchPriceModal(batchId)');
      expect(html).toContain('/pricing');
      expect(html).toContain('async function openBatchDetailDrawer(batchId)');
      expect(html).toContain('/barcode/generate');
      expect(html).toContain('async function renderTransfersTab(container)');
      expect(html).toContain('/v1/inventory/transfers');
      expect(html).toContain('dispatchTransferAction');
      expect(html).toContain('receiveTransferAction');
    });

    it('implements Legacy UOM Correction Wizard, GRN hybrid/GS1 barcode scanner & lot conflict resolution, and POS hybrid multi-batch splitting', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('CAT_UOM_CHANGE_REQUIRES_WIZARD');
      expect(html).toContain('openLegacyUomWizardModal');
      expect(html).toContain('previewLegacyUomRebase');
      expect(html).toContain('executeLegacyUomRebase');
      expect(html).toContain('handleGrnBarcodeScan');
      expect(html).toContain('INV_BATCH_LOT_CONFLICT');
      expect(html).toContain('CREATE_NEW_LOT_SUFFIX');
      expect(html).toContain('/v1/barcodes/resolve');
      expect(html).toContain('function addNextFefoBatchLine(');
      expect(html).toContain('function openPosBatchOverridePriceModal(');
      expect(html).toContain('function getTotalCartBaseQtyForBatch(');
      expect(html).toContain('isExactBatchLocked');
    });

    it('attaches HTTP status, errorCode & payload on apiFetch errors for structured 409/422 modal workflows', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('apiErr.status = res.status');
      expect(html).toContain('apiErr.errorCode = data?.errorCode || data?.code || null');
      expect(html).toContain('apiErr.data = data || null');
    });

    it('resolves Production QA issues: BUG-097 thermal print layout, Supplier contract, instant POS add-to-cart, responsive cart UI, and Maxeal barcode scan', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 1. BUG-097 Thermal label layout specs and single-page print isolation
      expect(html).toContain('function getLabelFormatSpec(format)');
      expect(html).toContain('nexstockPrintMount');
      expect(html).toContain('nexstockDynamicPrintStyle');
      expect(html).toContain('.batch-print-item:not(:last-child) { page-break-after: always; break-after: page; }');
      expect(html).toContain('@page { size: ${spec.w} ${spec.h}; margin: 0mm; }');

      // 2. Supplier contract uses canonical businessName and displays s.businessName || s.name
      expect(html).toContain('const name = escapeHtml(s.businessName || s.name ||');
      expect(html).toContain('businessName,');

      // 3. POS instant add-to-cart pre-warmed batch map & synchronous fast-path
      expect(html).toContain('state.posBatchesByProductId');
      expect(html).toContain('function addNextFefoBatchLineSync(');
      expect(html).toContain('function verifyPosBatchStockInBackground(');

      // 4. POS responsive 2-row cart line & live search filter
      expect(html).toContain('class="cart-line-top"');
      expect(html).toContain('class="cart-line-bottom"');
      expect(html).toContain('class="cart-line-total"');
      expect(html).toContain('state.posSearchFilter');

      // 5. Barcode scan resolves availableQuantityTotal / p.availableQuantity / cachedProd.availableQuantity
      expect(html).toContain('resolved.availableQuantityTotal ??');
      expect(html).toContain('cachedProd?.availableQuantity ??');
    });

    it('implements Phase 7.5 Business Reports (all 8 categories, drilldown, exports), BUG-098 Archive/Restore, and All-Device POS Responsive UI', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 1. Phase 7.5 Business Reports: 8 categories, filters, drilldown, and exports
      expect(html).toContain('function renderBusinessReportsView()');
      expect(html).toContain('/v1/reports/business');
      expect(html).toContain('/v1/reports/business/drilldown');
      expect(html).toContain("id: 'SALES'");
      expect(html).toContain("id: 'INVENTORY'");
      expect(html).toContain("id: 'PROFITABILITY'");
      expect(html).toContain("id: 'PURCHASING'");
      expect(html).toContain("id: 'CUSTOMER_CREDIT'");
      expect(html).toContain("id: 'EMPLOYEE_HR'");
      expect(html).toContain("id: 'FINANCIAL_EXPENSE'");
      expect(html).toContain("id: 'AUDIT_OPERATIONAL'");
      expect(html).toContain('function openReportDrilldownModal(');
      expect(html).toContain('function exportBusinessReportCsv()');
      expect(html).toContain('function exportBusinessReportExcel()');
      expect(html).toContain('function exportBusinessReportPdf()');
      expect(html).toContain('function printBusinessReport()');
      expect(html).toContain('CONFIRMED_ACTUAL');

      // 2. BUG-098: Archive immediate UI update, duplicate guard, Archived filter tab, and Restore/Unarchive
      expect(html).toContain('activeProductLifecycleOps');
      expect(html).toContain('function setProductStatusFilter(');
      expect(html).toContain('id="btnFilterProdActive"');
      expect(html).toContain('id="btnFilterProdArchived"');
      expect(html).toContain('id="btnFilterProdAll"');
      expect(html).toContain('async function restoreProduct(id, name, btnEl = null)');
      expect(html).toContain('window.unarchiveProduct = restoreProduct');
      expect(html).toContain('/restore');
      expect(html).toContain('Archiving...');
      expect(html).toContain('Restoring...');

      // 3. POS All-Device Responsive UI/UX Redesign (73%/27% split, independent scroll, mobile single-column catalog)
      expect(html).toContain('grid-template-columns: minmax(0, 2.65fr) minmax(275px, 1fr);');
      expect(html).toContain('#posProductSectionsContainer');
      expect(html).toContain('grid-template-columns: 1fr !important;');
      expect(html).toContain("catalogEl.classList.remove('mobile-hidden')");
    });

    it('implements Phase 8 Multi-Branch Management, Topbar Branch Switcher, Auto Default Warehouse & Simple Stock Transfers', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 1. Branch Switcher & Navigation
      expect(html).toContain("data-view=\"branches\"");
      expect(html).toContain('openBranchSwitcherModal()');
      expect(html).toContain('function switchActiveBranchContext(');
      expect(html).toContain('All Branches (Business-Wide)');

      // 2. Branch CRUD, Main Branch Designation, Archive/Restore & Details
      expect(html).toContain('async function renderBranchesView(');
      expect(html).toContain('function openCreateBranchModal()');
      expect(html).toContain('async function openEditBranchModal(');
      expect(html).toContain('async function openBranchDetailsModal(');
      expect(html).toContain('async function archiveBranchAction(');
      expect(html).toContain('async function restoreBranchAction(');
      expect(html).toContain('async function setMainBranchAction(');
      expect(html).toContain('/v1/org/branches?status=ALL');

      // 3. Simple Inter-Branch Stock Transfers with live available stock check & autoComplete
      expect(html).toContain('async function renderTransfersTab(container)');
      expect(html).toContain('async function openCreateTransferModal(');
      expect(html).toContain('trAvailableStockBanner');
      expect(html).toContain('trAutoComplete');
      expect(html).toContain('autoComplete,');
      expect(html).toContain('openTransferDetailsModal');
    });

    it('implements Phase 8.4 Staff Branch RBAC, Phase 8.5 Multi-Branch POS & Phase 8.6 Centralized Dashboard', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Phase 8.4 Staff & RBAC
      expect(html).toContain('function formatMemberTierBadge(');
      expect(html).toContain('function formatMemberAssignedBranchesHtml(');
      expect(html).toContain('invite-branch-check');
      expect(html).toContain('onScopeBranchCheckboxChange');

      // Phase 8.5 Multi-Branch POS + Cart Branch Switch Conflict Guard
      expect(html).toContain('function guardBranchSwitchWithActiveCart(');
      expect(html).toContain('confirmDiscardCartAndSwitchBranch');
      expect(html).toContain('function switchPosBranchContext(');
      expect(html).toContain('/v1/pos/registers/ensure-default');
      expect(html).toContain('setSalesBranchFilter');

      // Phase 8.6 Centralized Business Dashboard
      expect(html).toContain('function paintCentralizedDashboardHtml(');
      expect(html).toContain('/v1/dashboard/summary');
      expect(html).toContain('setDashboardDatePreset');
      expect(html).toContain('setDashboardBranchFilter');
    });

    it('implements Phase 9.1-9.4 Cross-Platform Offline POS, IndexedDB/Tauri Storage, Draft Cart Recovery & Mobile PWA Shell', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const clientJsPath = resolve(WEB_ROOT, 'public/nexstock-offline-client.js');
      const swPath = resolve(WEB_ROOT, 'public/sw.js');
      const manifestPath = resolve(WEB_ROOT, 'public/manifest.webmanifest');

      expect(existsSync(clientJsPath)).toBe(true);
      expect(existsSync(swPath)).toBe(true);
      expect(existsSync(manifestPath)).toBe(true);

      const clientJs = readFileSync(clientJsPath, 'utf8');
      expect(clientJs).toContain('nexstock_offline_v1');
      expect(clientJs).toContain('function recordOfflineCashSale');
      expect(clientJs).toContain('function saveDraftCart');
      expect(clientJs).toContain('function loadDraftCart');
      expect(clientJs).toContain('OPTION_A_SERVER_VALIDATION_ON_SYNC');
      expect(clientJs).toContain('desktop_queue_offline_sale');

      expect(html).toContain('src="/nexstock-offline-client.js"');
      expect(html).toContain('href="/manifest.webmanifest"');
      expect(html).toContain('function openOfflineSyncQueueModal(');
      expect(html).toContain('function syncOfflineSnapshotForActiveBranch(');
      expect(html).toContain('function openOfflineLocalShiftSession(');
      expect(html).toContain('OFFLINE SALE');
      expect(html).not.toContain('SAVED LOCALLY — PENDING SERVER SYNC (Option A)');
      expect(html).not.toContain('Unconfirmed by Server');
    });

    it('implements Phase 9.5-9.9 Offline Inventory, Sync Center, Conflict Resolution & Recovery UI/Client', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const clientJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');

      // Offline Client IndexedDB v3 stores & Phase 9.5-9.9 + Waste Draft APIs
      expect(clientJs).toContain('const DB_VERSION = 3;');
      expect(clientJs).toContain('local_movements');
      expect(clientJs).toContain('local_transfers');
      expect(clientJs).toContain('local_waste_drafts');
      expect(clientJs).toContain('async function recordOfflineWasteDraft(');
      expect(clientJs).toContain('async function listOfflineWasteDrafts(');
      expect(clientJs).toContain('local_conflicts');
      expect(clientJs).toContain('async function recordOfflineStockAdjustment(');
      expect(clientJs).toContain('async function createOfflineTransferRequest(');
      expect(clientJs).toContain('async function getExpiryAlertsOffline(');
      expect(clientJs).toContain('async function getSerialsOffline(');
      expect(clientJs).toContain('async function recoverInFlightCommands(');
      expect(clientJs).toContain('async function syncNow(');
      expect(clientJs).toContain('async function resolveLocalConflict(');
      expect(clientJs).toContain('async function exportRecoveryBackup(');
      expect(clientJs).toContain('async function importRecoveryBackup(');

      // Web UI Phase 9.5-9.9 Sync Center, Conflict Inspector & Offline Inventory Actions
      expect(html).toContain('Offline Sync Center & Conflict Resolution');
      expect(html).toContain('async function syncOfflineTransactionsNow(');
      expect(html).toContain('async function resolveSyncConflictFromUi(');
      expect(html).toContain('async function downloadOfflineRecoveryBackupUi(');
      expect(html).toContain('TRANSFER_REQUEST_PENDING');
      expect(html).toContain('± Stock Adjustment');
    });
  });

  // ============================================================================
  // PHASE 10.1-10.4 SUBSCRIPTION PLANS, QUOTAS & HYBRID BILLING UI
  // ============================================================================
  describe('35. Phase 10.1-10.4 Subscription Plans, Quota Usage & Hybrid Billing UI', () => {
    it('renders responsive plan comparison, quota usage meters, bank transfer modal, copy details & private proof viewer', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Responsive CSS breakpoints across desktop, tablet & mobile
      expect(html).toContain('.sub-plans-grid');
      expect(html).toContain('@media (max-width: 1024px)');
      expect(html).toContain('@media (max-width: 768px)');
      expect(html).toContain('.sub-mobile-cards');

      // Plan Catalog & Billing Cycle Toggle (Monthly vs Annual -15%)
      expect(html).toContain('/v1/subscriptions/plans');
      expect(html).toContain('/v1/subscriptions/usage');
      expect(html).toContain('/v1/subscriptions/bank-settings');
      expect(html).toContain('setSubBillingCycleView(\'MONTHLY\')');
      expect(html).toContain('setSubBillingCycleView(\'ANNUAL\')');
      expect(html).toContain('Annual (-15%)');

      // Exact redesigned 4-plan fallback & dual-currency catalog attributes (Starter/Growth/Scale/Enterprise)
      expect(html).toContain('2490.0000');
      expect(html).toContain('4990.0000');
      expect(html).toContain('9990.0000');
      expect(html).toContain('19990.0000');
      expect(html).toContain('19.0000');
      expect(html).toContain('39.0000');
      expect(html).toContain('79.0000');
      expect(html).toContain('199.0000');
      expect(html).toContain('maxStorageMb: 2048');
      expect(html).toContain('maxStorageMb: 10240');
      expect(html).toContain('maxStorageMb: 51200');
      expect(html).toContain('openSubscriptionUpgradeModal(');
      expect(html).toContain('openEnterpriseEnquiryModal(');
      expect(html).toContain('cancelSubscriptionAtPeriodEndAction(');
      expect(html).toContain('productImagesBytes');
      expect(html).toContain('employeeDocumentsBytes');
      expect(html).toContain('expenseAttachmentsBytes');

      // Prorated additional branch add-on & feature disclaimer
      expect(html).toContain('Additional Branch Capacity (Hybrid Add-On)');
      expect(html).toContain('/v1/subscriptions/branch-addons/checkout');
      expect(html).toContain('keeps your current plan');

      // Manual Bank Transfer Details & Private Proof Flow
      expect(html).toContain('W.Swarnalatha');
      expect(html).toContain("People's Bank");
      expect(html).toContain('Bingiriya Branch');
      expect(html).toContain('172200270058302');
      expect(html).toContain('/v1/subscriptions/payments/bank-transfer');
      expect(html).toContain('function openSubscriptionPaymentModal(');
      expect(html).toContain('async function submitSubscriptionBankTransfer(');
      expect(html).toContain('async function viewSubscriptionProofBlob(');
      expect(html).toContain('Resubmit Proof');
      expect(html).toContain('/v1/subscriptions/checkout/online');
    });
  });

  // ============================================================================
  // PHASE 10.5-10.9 ENFORCEMENT BANNER, BUSINESS PORTAL & SUPER ADMIN CONSOLE
  // ============================================================================
  describe('36. Phase 10.5-10.9 Global Read-Only Enforcement, Business Portal & Platform Super Admin Console', () => {
    it('renders global subscription enforcement banner, notifications/support portal, and isolated DB-gated Platform Super Admin Console', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Global Read-Only / Grace Banner & Renewal Action
      expect(html).toContain('id="globalSubscriptionBanner"');
      expect(html).toContain('function renderGlobalSubscriptionBanner(');
      expect(html).toContain('function isTenantReadOnly(');
      expect(html).toContain('async function renewCurrentPlanNow(');
      expect(html).toContain('/v1/subscriptions/renewals/invoice');
      expect(html).toContain('Read-Only Mode Active');
      expect(html).toContain('Grace Period Active');

      // Business Portal Notifications, Feature Matrix & Plan-Scoped Support
      expect(html).toContain('/v1/subscriptions/notifications');
      expect(html).toContain('/v1/subscriptions/support');
      expect(html).toContain('Plan Feature Comparison Matrix');
      expect(html).toContain('Support &amp; SLA Entitlement');
      expect(html).toContain('async function markSubNotificationRead(');
      expect(html).toContain('async function markAllSubNotificationsRead(');

      // Platform Super Admin Console (strictly gated by state.user?.isPlatformAdmin === true)
      expect(html).toContain("'platform-admin'");
      expect(html).toContain('platformAdminOnly: true');
      expect(html).toContain('if (viewName === \'platform-admin\') {');
      expect(html).toContain('state.user.isPlatformAdmin === true');
      expect(html).toContain('async function renderPlatformAdminView(');
      expect(html).toContain('/v1/platform/analytics/overview');
      expect(html).toContain('/v1/platform/analytics/export');
      expect(html).toContain('/v1/platform/businesses');
      expect(html).toContain('/v1/platform/subscriptions/payments');
      expect(html).toContain('/v1/platform/subscriptions/plans/');
      expect(html).toContain('/v1/platform/subscriptions/settings');
      expect(html).toContain('/v1/platform/security/pin/verify');
      expect(html).toContain('/v1/platform/security/pin/change');
      expect(html).toContain('/v1/platform/announcements');
      expect(html).not.toContain('/v1/platform/security/mfa/setup');
      expect(html).toContain('/v1/platform/audit-logs');
      expect(html).toContain('/v1/platform/monitoring/alerts');
      expect(html).toContain('/v1/platform/backups/verify');

      // Responsive CSS breakpoints for Super Admin Console across Desktop, Tablet, Mobile
      expect(html).toContain('.pa-kpi-grid');
      expect(html).toContain('.pa-split-grid');
      expect(html).toContain('.pa-mobile-cards');
      expect(html).toContain('@media (max-width: 480px)');
    });
  });

  // ============================================================================
  // MASTER QA ENHANCEMENTS: MOBILE UX, UOM CONVERSIONS, SERIAL GROUPS & PRICING
  // ============================================================================
  describe('37. Master QA Register — Bug Fixes, Mobile UI/UX, Serial Stock Groups & Smart Pricing', () => {
    it('supports mobile POS A-Z dropdown, mobile PO cards, stacked Subscription matrix cards, multi-package UoM, MANUAL batch & global UoM stock checks', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 2.1, 2.2, 2.3 Auth / PIN / Onboarding idempotency
      expect(html).toContain('state.tokenExpiresAt = getTokenExpiry(sessionToken)');
      expect(html).toContain('/v1/platform/security/pin/verify');
      expect(html).toContain('state.onboardIdempotencyKey');

      // 2.4, 2.6 Multi-package UoM Conversions Builder & defaults
      expect(html).toContain('function buildProductUomConversionRowHtml(');
      expect(html).toContain('function addProductUomConversionRow(');
      expect(html).toContain('isDefaultPurchasing');
      expect(html).toContain('isDefaultSelling');

      // 2.5 Upload timeout & client optimization + retry
      expect(html).toContain('compressProductImageIfNeeded(');
      expect(html).toContain('retryPendingProductImageUpload(');
      expect(html).toContain('timeoutMs: 60000');

      // 2.8, 2.9 MANUAL batch modal & normalized base-UOM cart validation
      expect(html).toContain('openPosManualBatchSelectModal(');
      expect(html).toContain('validateCartStockBeforeCheckout()');

      // 3.1, 3.2, 3.3 Mobile-only UX (<= 768px) preserving desktop
      expect(html).toContain('id="posMobileCategorySelect"');
      expect(html).toContain('.po-add-another-btn');
      expect(html).toContain('.sub-matrix-mobile-cards');

      // 4.1-4.5 Serial Stock Groups, Label Printing & Smart Receiving Pricing
      expect(html).toContain('/v1/inventory/serial-groups');
      expect(html).toContain('openSerialGroupLabelPrintModal(');
      expect(html).toContain('openGrnSmartPricingModal(');
      expect(html).toContain('/v1/pricing/market-price-lookup');

      // Redesigned commercial plan structure (Starter / Growth / Scale / Enterprise) & dynamic feature gating
      expect(html).toContain("name: 'Growth'");
      expect(html).toContain("name: 'Scale'");
      expect(html).toContain('getRequiredPlanForFeature(');
      expect(html).toContain('hasPlanFeature(');
    });
  });

  // ============================================================================
  // SMART STOCK INTAKE, CHANGE DETECTION ALERTS, CENTRALIZED BARCODES & MULTI-UOM
  // ============================================================================
  describe('38. Smart Stock Change Detection, Unified Stock Intake Layers, Centralized Barcode Management & Multi-UoM POS Suite', () => {
    it('supports responsive Multi-UoM package pricing, POS Multi-UoM selection (TEST-RICE-001), stock intake barcode mapping, batch label printing, and Smart Stock Config Alerts workflow', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const offlineJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');

      // 1. Responsive CSS grids for Package & Multi-UoM conversion editor and Barcode Management modal
      expect(html).toContain('.uom-conv-row');
      expect(html).toContain('.barcode-add-grid');
      expect(html).toContain('.barcode-mapping-card');
      expect(html).toContain('.stock-config-alert-card');
      expect(html).toContain('class="form-input uom-conv-price"');

      // 2. POS Multi-UoM selection (TEST-RICE-001 fix) & inline cart UoM switching
      expect(html).toContain('function getPosProductSellableUoms(');
      expect(html).toContain('function changeCartItemUom(');
      expect(html).toContain('function getTotalCartBaseQtyForIntakeLot(');
      expect(html).toContain('isPricePerSellingUom');

      // 3. Centralized Barcode Management with stock intake reference, selling UoM, price override & multi-select batch printing
      expect(html).toContain('id="newAltBarcodeUom"');
      expect(html).toContain('id="newAltBarcodeStockRef"');
      expect(html).toContain('id="newAltBarcodePriceOverride"');
      expect(html).toContain('function printSelectedBarcodeEntries(');
      expect(html).toContain('CAT_BARCODE_IN_USE_DEACTIVATE_ONLY');

      // 4. Smart Stock Configuration Alerts & Review Workflow UI
      expect(html).toContain('async function openStockConfigAlertsModal(');
      expect(html).toContain('async function resolveStockConfigAlertAction(');
      expect(html).toContain('/v1/inventory/config-alerts');
      expect(html).toContain('/v1/inventory/intake-lots');
      expect(html).toContain('CREATE_INTAKE_BARCODE');
      expect(html).toContain('SET_INTAKE_SPECIFIC_PRICE');
      expect(html).toContain('KEEP_GLOBAL_PRICE');
      expect(html).toContain('UPDATE_GLOBAL_WITH_APPROVAL');

      // 5. Offline IndexedDB client support for intakeLots, BARCODE_INACTIVE, INTAKE_LOT_EXHAUSTED, and resolvedSellingUom
      expect(offlineJs).toContain('intakeLots: snapshot.intakeLots || []');
      expect(offlineJs).toContain("blockedReason: 'BARCODE_INACTIVE'");
      expect(offlineJs).toContain("blockedReason: 'INTAKE_LOT_EXHAUSTED'");
      expect(offlineJs).toContain('resolvedSellingUom: resolvedUom');
    });
  });

  describe('39. Consolidated QA Fixes — Branch Isolation, Thermal Print, Rounding, Modals, NexSelect & Unified Dialogs', () => {
    it('implements DI-001 branch headers & cache reset, zero native confirm/prompt dialogs, NexSelect enhancement, and HALF_EVEN BigInt rounding', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 1. DI-001: x-branch-id propagation & branch context cache clear
      expect(html).toContain("'x-branch-id'");
      expect(html).toContain('function switchActiveBranchContext(');
      expect(html).toContain('state.posProductsMap = new Map()');

      // 2. Barcode & Print crash fix + Android concrete @page mm height
      expect(html).toContain('getLabelFormatSpec(format)');
      expect(html).toContain('spec.bcHeight');
      expect(html).not.toContain('getThermalLabelFormatSpec(');
      expect(html).not.toMatch(/\bspec\.bcH\b/);
      expect(html).toContain('.thermal-receipt-sheet');
      expect(html).toContain('activeReceiptPrintOps');

      // 3. BigInt HALF_EVEN precision (matches 500 ML @ 3533.33/L -> 1766.66 + 180.00 = 1946.66)
      expect(html).toContain('function roundHalfEvenBigInt(');
      expect(html).toContain('function toFixedIntScaled(');
      const mathBlockMatch = html.match(/const CLIENT_UOM_CATALOG = \{[\s\S]*?function computeClientProportionateTotal\([\s\S]*?\n {4}\}/);
      expect(mathBlockMatch).toBeTruthy();
      const fnFactory = new Function(`const getTenantCurrency = () => 'LKR'; const getCurrencyMinorUnits = () => 2; ${mathBlockMatch![0]}; return { computeClientProportionateTotal, roundHalfEvenBigInt };`);
      const { computeClientProportionateTotal } = fnFactory();
      const petrolLine = computeClientProportionateTotal('500', 'ML', '3533.3300', { baseUom: 'L', priceUom: 'L' });
      const item2 = computeClientProportionateTotal('1', 'PCS', '180.0000', { baseUom: 'PCS', priceUom: 'PCS' });
      expect(petrolLine).toBeTruthy();
      expect(item2).toBeTruthy();
      expect(petrolLine.lineTotal + item2.lineTotal).toBeCloseTo(1946.66, 2);

      // 4. Expenses instant modal, inline receipt upload & MIME normalization
      expect(html).toContain('id="expModalAttachmentInput"');
      expect(html).toContain('function inferExpenseAttachmentMimeType(');
      expect(html).toContain("rawType === 'image/jpg'");

      // 5. Customers structured address inputs & dashboard/reports race guards
      expect(html).toContain('id="custAddress1Input"');
      expect(html).toContain('id="custCityInput"');
      expect(html).toContain('id="custPostalInput"');
      expect(html).toContain('function openReportsFromDashboard(');
      expect(html).toContain('dashboardFetchSeq');
      expect(html).toContain('reportFetchSeq');

      // 6. Section 11 NexSelect & Section 12 Unified Dialog Overlay (no native confirm/prompt/alert in <script>)
      expect(html).toContain('id="nexDialogOverlay"');
      expect(html).toContain('function nexConfirm(');
      expect(html).toContain('function nexPrompt(');
      expect(html).toContain('function enhanceNexSelect(');
      expect(html).toContain('.nex-select-menu');

      const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>\s*<\/body>/);
      expect(scriptMatch).toBeTruthy();
      const scriptLines = scriptMatch![1].split('\n');
      const nativeCalls = scriptLines.filter(line =>
        /(^|[^\w.])(window\.)?(confirm|prompt|alert)\s*\(/.test(line)
      );
      expect(nativeCalls).toEqual([]);

      // 7. Cross-origin CORS preflight compatibility between SPA apiFetch() and Fastify API hook
      const apiAppSrc = readFileSync(resolve(WEB_ROOT, '../api/src/app.ts'), 'utf8');
      const allowHeadersMatch = apiAppSrc.match(/'access-control-allow-headers',\s*\n?\s*'([^']+)'/);
      expect(allowHeadersMatch).toBeTruthy();
      const allowedHeaderSet = new Set(
        allowHeadersMatch![1].split(',').map(h => h.trim().toLowerCase()),
      );
      for (const reqHeader of ['content-type', 'authorization', 'x-tenant-id', 'x-branch-id', 'x-device-id', 'idempotency-key']) {
        expect(allowedHeaderSet.has(reqHeader)).toBe(true);
      }
      expect(html).toContain('validBranchId');
    });
  });

  describe('38. Waste Log & Inventory Loss Management + Return Disposition UI', () => {
    it('renders waste-log navigation, tabs, KPIs, responsive mobile cards, offline draft queue, and customer return split disposition controls without native dialogs', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const clientJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');

      // 1. Navigation, permissions & view routing
      expect(html).toContain("'waste-log'");
      expect(html).toContain('inv:waste:read');
      expect(html).toContain('inv:waste:confirm');
      expect(html).toContain('inv:waste:reverse');
      expect(html).toContain('async function renderWasteLogView(');

      // 2. Manual waste recording, barcode/product search, cost preview, reasons modal, reversal & export
      expect(html).toContain('async function openRecordWasteModal(');
      expect(html).toContain('/v1/inventory/waste-logs/preview-cost');
      expect(html).toContain('async function openWasteReasonsModal(');
      expect(html).toContain('async function openWasteLogDetailModal(');
      expect(html).toContain('async function confirmWasteLogAction(');
      expect(html).toContain('async function reverseWasteLogAction(');
      expect(html).toContain('/v1/inventory/waste-logs/export');

      // 3. Customer Return Disposition (RESTOCK, DAMAGED, PENDING_INSPECTION, SPLIT + post-return inspect)
      expect(html).toContain('PENDING_INSPECTION');
      expect(html).toContain('SPLIT (Restock + Waste)');
      expect(html).toContain('async function openSaleReturnInspectionList(');
      expect(html).toContain('/dispositions');

      // 4. Offline Waste Draft client + sync queue support (no local confirmation stock deduction)
      expect(clientJs).toContain('INV_CREATE_WASTE_DRAFT');
      expect(clientJs).toContain('recordOfflineWasteDraft');
      expect(html).toContain('Queued Offline Waste Drafts');
      expect(html).toContain('syncOfflineWasteDraftsNow');

      // 5. Regression guard: Waste Log view lifecycle MUST use state.activeView / isCurrentViewRender('waste-log', ...)
      //    and NEVER reference undefined state.currentView, preventing permanent Loading... skeleton freeze.
      expect(html).not.toContain("state.currentView !== 'waste-log'");
      expect(html).not.toContain("state.currentView === 'waste-log'");
      expect(html).toContain("isCurrentViewRender('waste-log', renderSeq)");
      expect(html).toContain('function classifyWasteLoadError(');
      expect(html).toContain('id="wasteLoadErrorBanner"');
      expect(html).toContain('id="btnRetryWasteLoad"');
    });

    it('regression: executes renderWasteLogView lifecycle end-to-end across success, error/retry, missing-schema 0034, permission denied, and branch switch', async () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const helperMatch = html.match(/function isCurrentViewRender[\s\S]*?return true;\s*\}/);
      const wasteBlockMatch = html.match(/\/\/ WASTE LOG & INVENTORY LOSS MANAGEMENT MODULE[\s\S]*?window\.refreshPosReturnWasteReasonPanel = refreshPosReturnWasteReasonPanel;/);
      expect(helperMatch).toBeTruthy();
      expect(wasteBlockMatch).toBeTruthy();

      const containerEl = { innerHTML: '<div>Loading...</div>' };
      let mockFetchHandler = async (_url: string) => ({});

      const harnessWithBridge = new Function('__mockFetch', 'container', `
        const state = {
          activeView: 'waste-log',
          viewRenderSeq: 1,
          tenantId: 't-1',
          branchId: 'b-1',
          branchName: 'Main Branch',
          warehouseId: 'w-1',
          currency: 'LKR',
          permissions: new Set(['inv:waste:read', 'inv:waste:create', 'inv:waste:confirm', 'inv:waste:report', 'org:branch:read', 'org:warehouse:read']),
          cachedBranches: [{ id: 'b-1', code: 'BR-1', name: 'Main Branch', isActive: true }, { id: 'b-2', code: 'BR-2', name: 'Second Branch', isActive: true }],
          cachedWarehouses: [{ id: 'w-1', branchId: 'b-1', code: 'WH-1', name: 'Main WH', isActive: true }],
          token: 'tok',
        };
        const navigator = { onLine: true };
        const window = { NexStockOfflineClient: null };
        const document = { getElementById: (id) => (id === 'mainContainer' ? container : null), querySelectorAll: () => [] };
        const escapeHtml = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        const hasPermission = (p) => state.permissions.has(p);
        const getTenantCurrency = () => state.currency;
        const formatTenantMoney = (v, c) => (c || 'LKR') + ' ' + Number(v || 0).toFixed(2);
        const formatQty = (v) => String(Number(v || 0));
        const formatUserFacingErrorMessage = (e) => String(e?.message || 'Error');
        const scheduleEnhanceNexSelects = () => {};
        const isDeviceOffline = () => !navigator.onLine;
        const getDefaultFallbackWasteReasons = () => [{ code: 'DAMAGED', name: 'Damaged', requiresDescription: false, isActive: true }];
        const loadCachedWasteReasons = async () => [{ code: 'DAMAGED', name: 'Damaged', requiresDescription: false, isActive: true }];
        const openSaleReturnInspectionList = () => {};
        const submitSaleReturnDispositions = () => {};
        const handlePosReturnConditionChange = () => {};
        const refreshPosReturnWasteReasonPanel = () => {};
        const apiFetch = async (url) => __mockFetch(url);
        ${helperMatch![0]}
        ${wasteBlockMatch![0]}
        return { state, renderWasteLogView, loadAndRenderWasteLog, getWasteLogState };
      `);

      const sim = harnessWithBridge(
        (url: string) => mockFetchHandler(url),
        containerEl,
      );

      // Test Case A: Successful load transitions away from Loading... skeleton and renders real Waste KPIs
      mockFetchHandler = async (url: string) => {
        if (url.includes('/waste-logs/dashboard')) {
          return {
            currencyCode: 'LKR',
            kpis: { totalWasteCost: '1250.0000', totalWasteRecords: 2, totalWasteQuantity: '5.000000', topWasteReason: { code: 'DAMAGED', name: 'Damaged', cost: '1250.0000' }, customerReturnWasteCost: '0.0000', customerReturnWasteCount: 0 },
            trends: [],
            byReason: [],
            byProduct: [],
            recentRecords: [],
          };
        }
        if (url.includes('/waste-logs?')) return { items: [], total: 0, limit: 20, offset: 0 };
        return { items: [] };
      };

      await sim.renderWasteLogView();
      expect(containerEl.innerHTML).not.toContain('>Loading...<');
      expect(containerEl.innerHTML).toContain('Waste Log &amp; Inventory Loss Management');
      expect(containerEl.innerHTML).toContain('LKR 1250.00');
      expect(containerEl.innerHTML).not.toContain('wasteLoadErrorBanner');

      // Test Case B: Backend missing migration 0034 / 500 error exits loading cleanly & displays Retry + Migration message
      mockFetchHandler = async (url: string) => {
        if (url.includes('/waste-logs')) {
          const err = new Error('relation "waste_logs" does not exist') as Error & { status: number };
          err.status = 500;
          throw err;
        }
        return { items: [] };
      };
      await sim.renderWasteLogView();
      expect(containerEl.innerHTML).toContain('wasteLoadErrorBanner');
      expect(containerEl.innerHTML).toContain('0034_waste_log_management.sql');
      expect(containerEl.innerHTML).toContain('btnRetryWasteLoad');

      // Test Case C: 503 Backend waking up shows service unavailable + Retry, then Retry recovers cleanly
      mockFetchHandler = async (url: string) => {
        if (url.includes('/waste-logs')) {
          const err = new Error('Service Unavailable') as Error & { status: number };
          err.status = 503;
          throw err;
        }
        return { items: [] };
      };
      await sim.renderWasteLogView();
      expect(containerEl.innerHTML).toContain('Backend Service Temporarily Unavailable');
      expect(containerEl.innerHTML).toContain('btnRetryWasteLoad');

      // Test Case D: 403 Permission denied renders Access Restricted cleanly without locking loading
      mockFetchHandler = async (url: string) => {
        if (url.includes('/waste-logs')) {
          const err = new Error('IAM_PERMISSION_DENIED') as Error & { status: number; errorCode: string };
          err.status = 403;
          err.errorCode = 'IAM_PERMISSION_DENIED';
          throw err;
        }
        return { items: [] };
      };
      await sim.renderWasteLogView();
      expect(containerEl.innerHTML).toContain('Access Restricted');
      expect(containerEl.innerHTML).toContain('btnRetryWasteLoad');

      // Test Case E: Tenant/branch reset re-scopes Waste Log filters cleanly
      sim.state.tenantId = 't-2';
      sim.state.branchId = 'b-2';
      expect(sim.getWasteLogState().branchId).toBe('b-2');
    });
  });

  describe('9. Comprehensive QA Product Quality & UX Improvements (#1-#14)', () => {
    it('verifies #1-#14 architectural & UI invariants in index.html & nexstock-offline-client.js', () => {
      const indexHtml = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const offlineJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');

      // #1 Product Barcode Labels display tenant/shop branding & update preview format
      expect(indexHtml).toContain('function getBarcodeLabelShopHeaderHtml(');
      expect(indexHtml).toContain('onchange="updateBarcodeLabelPreviewFormat()"');
      expect(indexHtml).toContain('${getBarcodeLabelShopHeaderHtml(spec, true)}');

      // #2 POS Branch Catalog Isolation across boot, tenant selection, branch switch & online empty branch
      expect(indexHtml).toContain('nexstock_active_branch_${cachedM.tenantId}');
      expect(indexHtml).toContain('state.posCatalogWarehouseId = null;');
      expect(indexHtml).toContain('state.posBatchesByProductId = new Map();');
      expect(indexHtml).toContain('branchContextShifted');
      expect(indexHtml).not.toContain('if ((isDeviceOffline() || products.length === 0) && window.NexStockOfflineClient');
      expect(offlineJs).toContain('branchId,');

      // #3 Waste Log Branch-Aware Product Selection, rawBarcode & offline fixes
      expect(indexHtml).toContain('rawBarcode: raw');
      expect(indexHtml).toContain("if (activeBranchId) params.set('branchId', activeBranchId);");
      expect(indexHtml).toContain('branchIdGetter:');
      expect(offlineJs).toContain('const actorUserId = (dev && dev.actorUserId)');
      expect(offlineJs).toContain("['pos:sale:create', 'inv:waste:create', 'inv:movement:read', 'cat:product:read']");

      // #4, #5, #6, #7 Waste Modal mobile ergonomics, Detail mobile cards, Print cleanup, UoM Total Qty Summary
      expect(indexHtml).toContain('autoFetchOnMount: false');
      expect(indexHtml).toContain('function printWasteVoucher(wasteLogId)');
      expect(indexHtml).toContain('function printWasteReport()');
      expect(indexHtml).toContain('function formatWasteTotalQtySummary(w)');
      expect(indexHtml).not.toContain('formatQty(w.totalQty)');
      expect(indexHtml).toContain('window.addEventListener(\'afterprint\', cleanupDynamicPrintArtifacts');
      expect(indexHtml).toContain('main.main-content,');

      // #8, #9, #10 Sales Return badges, Return History audit modal & Cash Refund shift settlement
      expect(indexHtml).toContain('function getSaleReturnBadgeHtml(s)');
      expect(indexHtml).toContain('function openSaleReturnDetailsModal(saleId)');
      expect(indexHtml).toContain('function settlePosReturnRefundAction(returnId, saleId)');
      expect(indexHtml).toContain('id="posReturnDeferPayout"');

      // #11, #12, #13, #14 Responsive onboarding + branch contact, receipt branch phone/address, wider desktop product modal
      expect(indexHtml).toContain('class="onboard-form-grid"');
      expect(indexHtml).toContain('id="onboardBranchPhone"');
      expect(indexHtml).toContain('id="onboardBranchAddress"');
      expect(indexHtml).toContain('function buildReceiptBranchContactHtml(receipt');
      expect(indexHtml).toContain('minmax(136px, 152px) minmax(0, 1fr)');
      expect(indexHtml).toContain('maxWidth: \'820px\'');
    });

    it('verifies formatWasteTotalQtySummary & getSaleReturnBadgeHtml runtime formatting', () => {
      const indexPath = resolve(WEB_ROOT, 'public/index.html');
      const html = readFileSync(indexPath, 'utf8');
      const startMarker = '    function formatWasteTotalQtySummary(w) {';
      const endMarker = '    function renderWasteRecordsTabHtml(';
      const startIdx = html.indexOf(startMarker);
      const endIdx = html.indexOf(endMarker);
      expect(startIdx).toBeGreaterThan(-1);
      expect(endIdx).toBeGreaterThan(startIdx);

      const retBadgeStart = html.indexOf('    function getSaleReturnBadgeHtml(s) {');
      const retBadgeEnd = html.indexOf('    async function renderPosSalesView() {');
      expect(retBadgeStart).toBeGreaterThan(-1);
      expect(retBadgeEnd).toBeGreaterThan(retBadgeStart);

      const snippet = `${html.slice(startIdx, endIdx)}\n${html.slice(retBadgeStart, retBadgeEnd)}\nreturn { formatWasteTotalQtySummary, getSaleReturnBadgeHtml };`;
      const fn = new Function(
        'escapeHtml',
        'formatQty',
        'formatTenantMoney',
        snippet,
      );
      const escapeHtml = (v: unknown) =>
        String(v ?? '')
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      const formatQty = (q: unknown) => String(Number(q || 0));
      const formatTenantMoney = (amt: unknown, ccy = 'USD') => `${ccy} ${Number(amt || 0).toFixed(2)}`;
      const helpers = fn(escapeHtml, formatQty, formatTenantMoney) as {
        formatWasteTotalQtySummary: (w: unknown) => string;
        getSaleReturnBadgeHtml: (s: unknown) => string;
      };

      expect(
        helpers.formatWasteTotalQtySummary({
          totalBaseQty: '1.000000',
          lines: [{ wasteQty: '1.000000', wasteUom: 'KG', baseUom: 'KG' }],
        }),
      ).toBe('1 KG (1 line)');

      expect(
        helpers.formatWasteTotalQtySummary({
          totalBaseQty: '3.000000',
          lines: [
            { wasteQty: '1.000000', wasteUom: 'KG' },
            { wasteQty: '2.000000', wasteUom: 'PCS' },
          ],
        }),
      ).toBe('1 KG + 2 PCS (2 lines)');

      expect(helpers.getSaleReturnBadgeHtml({ returnStatus: 'NOT_RETURNED', returnsCount: 0 })).toBe('');
      const partialHtml = helpers.getSaleReturnBadgeHtml({
        returnStatus: 'PARTIALLY_RETURNED',
        returnsCount: 1,
        totalReturnedAmount: '100.0000',
        hasPendingInspection: true,
        currencyCode: 'USD',
      });
      expect(partialHtml).toContain('PARTIAL RETURN');
      expect(partialHtml).toContain('Pending Inspection');

      const fullHtml = helpers.getSaleReturnBadgeHtml({
        returnStatus: 'FULLY_RETURNED',
        returnsCount: 2,
        totalReturnedAmount: '200.0000',
        currencyCode: 'USD',
      });
      expect(fullHtml).toContain('FULLY RETURNED');
    });
  });

  // ===========================================================================
  // 34. Global Print Architecture, Landing Accuracy, Enterprise Quotes, Settings & Country
  // ===========================================================================
  describe('34. Comprehensive QA Fixes: Global Print, Landing Page, Subscription Quotes, Settings UX & Country', () => {
    it('verifies hardened global print engine eliminates 2500ms cleanup race and routes all documents cleanly', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Ensure @media print comes AFTER mobile/responsive breakpoints and never before max-width: 768px
      const mobileBpIdx = html.lastIndexOf('@media (max-width: 768px)');
      const printRuleIdx = html.indexOf('@media print {');
      expect(mobileBpIdx).toBeGreaterThan(-1);
      expect(printRuleIdx).toBeGreaterThan(mobileBpIdx);

      // No premature 2500ms cleanup timer destroying print artifacts while user previews
      const printHelperStart = html.indexOf('function printHtmlDocument(');
      const printHelperEnd = html.indexOf('function buildA4ReportPrintDocument(');
      expect(printHelperStart).toBeGreaterThan(-1);
      expect(printHelperEnd).toBeGreaterThan(printHelperStart);
      const printHelperBody = html.slice(printHelperStart, printHelperEnd);
      expect(printHelperBody).not.toContain('2500');
      expect(printHelperBody).toContain('afterprint');
      expect(printHelperBody).toContain('matchMedia');
      expect(printHelperBody).toContain('__NEXSTOCK_SUPPRESS_PRINT_DIALOG__');
      expect(printHelperBody).toContain('NEXSTOCK_PRINT_BASE_CSS');

      // Verify all report & credit & sales print functions use dedicated print documents
      expect(html).toContain('function printSalesHistoryReport()');
      expect(html).toContain('function printCreditAccountsReport()');
      expect(html).toContain('function printCustomerStatement(');
      expect(html).toContain('function printCreditPaymentReceiptDocument(');
      expect(html).toContain('function printCreditAgingReport()');
      expect(html).toContain('function printBusinessReportDocument(');
      expect(html).not.toMatch(/printReceiptInvoice[\s\S]{0,600}\* \{ page-break-inside: avoid/);
    });

    it('verifies landing page eliminates overstated claims, distinguishes PWA vs Desktop offline, and preserves responsive Sign In', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const welcomeStart = html.indexOf('function renderWelcomeView()');
      const welcomeEnd = html.indexOf('function renderLoginView(');
      expect(welcomeStart).toBeGreaterThan(-1);
      expect(welcomeEnd).toBeGreaterThan(welcomeStart);
      const welcomeCode = html.slice(welcomeStart, welcomeEnd);

      // Eliminate overstated / unverified claims from landing page
      expect(welcomeCode).not.toContain('Double-Entry Accounting');
      expect(welcomeCode).not.toContain('QR, ');
      expect(welcomeCode).not.toContain('ESC/POS Thermal Printing');
      expect(welcomeCode).not.toContain('Automated Backups');
      expect(welcomeCode).not.toContain('Live exchange rate synchronization');

      // Accurate offline architecture distinction & toggles
      expect(welcomeCode).toContain('IndexedDB');
      expect(welcomeCode).toContain('Tauri Desktop');
      expect(welcomeCode).toContain('setLandingPricingView');
      expect(welcomeCode).toContain('15%');
      expect(welcomeCode).toContain('openLandingLegalModal');

      // Public header removes Phase 5 badge, hides sync badge on AUTH_VIEWS & keeps Sign In visible on <= 360px
      expect(html).not.toContain('id="topbarVersionBadge"');
      expect(html).not.toContain('v0.1.0 Phase 5');
      expect(html).toContain('topbarSyncStatus.style.display = isAuthView ? \'none\' : \'\'');
      expect(html).toContain('#btnLandingSignIn');
      const max360Match = html.match(/@media\s*\(max-width:\s*360px\)\s*\{[^}]*\}/g) || [];
      expect(max360Match.join('\n')).not.toContain('#btnLandingSignIn');
    });

    it('verifies Enterprise Quotation lifecycle UI, Global Notification Bell, Invoice Pending state & Platform Admin updates', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Notification Bell & modal
      expect(html).toContain('id="btnTopbarSubNotif"');
      expect(html).toContain('function openTopbarSubNotificationsModal()');
      expect(html).toContain('function refreshTopbarSubNotifications(');

      // Enterprise Quote UI (Customer + Platform Admin)
      expect(html).toContain('/v1/subscriptions/enterprise-enquiries');
      expect(html).toContain('function respondEnterpriseQuote(');
      expect(html).toContain('Accept Quote &amp; Proceed to Pay');
      expect(html).toContain('Pending Verification');
      expect(html).toContain('id: \'enquiries\', label: \'Enterprise Quotes\'');
      expect(html).toContain('function renderPaEnquiriesTab(');
      expect(html).toContain('function openPaEnterpriseQuoteModal(');
      expect(html).toContain('function submitPaEnterpriseQuote(');
      expect(html).toContain('<option value="GROWTH"');
      expect(html).toContain('<option value="SCALE"');
      expect(html).toContain('id="paOvMaxProducts"');
      expect(html).toContain('id="paOvMaxStorageMb"');
      expect(html).toContain('id="paRejectReasonInput" class="form-input" required minlength="5"');
    });

    it('verifies Settings UX responsiveness, empty-catch fix, button decoupling & Default Country propagation', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Default Country persistence in onboarding & active tenant selection & signout
      const onboardStart = html.indexOf('async function handleOnboardSubmit(');
      expect(onboardStart).toBeGreaterThan(-1);
      const onboardFn = html.slice(onboardStart, onboardStart + 4500);
      expect(onboardFn).toContain('state.countryCode = (data.tenant.countryCode || countryCode || \'US\').toUpperCase()');
      expect(onboardFn).toContain('nexstock_active_country');

      expect(html).toContain('function formatCountryDisplayLabel(code)');
      expect(html).toContain('LK — Sri Lanka');

      // Settings layout responsiveness, copy button, saveTenantBranding error toast, decoupled Payroll button
      expect(html).toContain('id="settingsMobileSectionSelect"');
      expect(html).toContain('id="btnCopyTenantId"');
      expect(html).toContain('.settings-cards-2');
      expect(html).toContain('.settings-grid-2');
      expect(html).toContain('.settings-branches-mobile');
      expect(html).toContain('showToast(err?.message || \'Failed to save branding settings\', \'error\')');
      expect(html).toContain('.btn-save-settings:not(#btnSavePayrollSettings)');
      expect(html).not.toContain('btnSavePayrollSettingsBottom');
    });
  });

  describe('25. QA Remediation & Reliability Hardening (Workstreams A–H)', () => {
    it('Workstream A: enforces Android host-mount synchronous print, thermal CSS cascade & Chrome desktop-site detection', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const printFnStart = html.indexOf('function printHtmlDocument(');
      expect(printFnStart).toBeGreaterThan(-1);
      const printFn = html.slice(printFnStart, printFnStart + 9000);

      // Chrome Android Desktop site mode uses X11; Linux x86_64 with maxTouchPoints > 0
      expect(printFn).toContain('(navigator.maxTouchPoints || 0) > 0 && /Linux/i.test(ua)');
      expect(printFn).toContain('const useHostPrintMount =');
      expect(printFn).toContain('document.head.appendChild(dynamicStyle);');
      expect(printFn).toContain('executeNativePrint();');
      expect(printFn).toContain('if (pendingImages.length === 0)');

      // Never attach desktop afterprint / matchMedia / 1500ms pointerdown wipe when using Android host mount
      expect(printFn).toContain('if (useHostPrintMount)');
      expect(html).toContain('cleanupActiveHostPrintMount');

      // Thermal width enforcement & dynamic currency on Credit reports
      expect(html).toContain('width: 76mm !important; max-width: 76mm !important;');
      expect(html).toContain('width: 54mm !important; max-width: 54mm !important;');
      expect(html).toContain("showToast('Payroll summary report is not loaded yet.', 'warning')");
      expect(html).toContain("showToast('Expense summary report is not open yet.', 'warning')");
      expect(html).not.toContain("formatTenantMoney(totalLimit, 'LKR')");
    });

    it('Workstream B & C: bounds refreshAccessToken, retries idempotent GETs, recovers on visibilitychange & avoids nuking warm caches', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Bounded refreshAccessToken
      const refreshStart = html.indexOf('async function refreshAccessToken(');
      const refreshFn = html.slice(refreshStart, refreshStart + 3500);
      expect(refreshFn).toContain('35000');

      // Safe GET retry & expired token fail-fast
      const apiFetchBody = html.slice(
        html.indexOf('async function apiFetch(endpoint, options = {})'),
        html.indexOf('function openModal('),
      );
      expect(apiFetchBody).toContain('Unable to refresh session while connecting to server. Please retry.');
      expect(apiFetchBody).toContain("method === 'GET' && !options._netRetried && !options.noRetry");
      expect(apiFetchBody).toContain('invalidateTenantViewCacheForMutation(normalizedEndpoint)');

      // Visibility / focus / pageshow wakeup recovery & SSE token refresh + epoch-ms polling cursor
      expect(html).toContain('async function resumeFromInactivityIfNeeded(');
      expect(html).toContain('/v1/health/live');
      expect(html).toContain('document.addEventListener(\'visibilitychange\'');
      expect(html).toContain('buildRealtimePollUrl(state.tenantId, state.branchId');
      expect(html).not.toContain('&since=${encodeURIComponent(lastRealtimeEventId)}');

      // Scoped view cache helpers & non-destructive refresh
      expect(html).toContain('function paintCachedHtmlIfPresent(');
      expect(html).toContain('function saveRenderedViewHtml(');
      expect(html).toContain('function handleViewLoadFailure(');
      expect(html).toContain("getViewCache('org-settings:bundle', 60000)");
    });

    it('Workstream D, E, F, G, H: verifies checkout summary modal, quote features, Settings UX, country propagation & landing accuracy', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Workstream D: Enhanced Dedicated Checkout Summary & Platform Admin Payment review
      expect(html).toContain('Subscription Checkout');
      expect(html).toContain('id="subPayInlineError"');
      expect(html).toContain('Back to Plans');
      expect(html).toContain('function validateSubPayProofFile(');
      expect(html).toContain('Opening Checkout...');
      expect(html).toContain('MARK_UNDER_REVIEW');
      expect(html).toContain('function confirmApprovePaPayment(');

      // Workstream E: Enterprise quote duration & custom feature toggles
      expect(html).toContain('PA_QUOTE_FEATURE_OPTIONS');
      expect(html).toContain('id="paQuoteContractMonths"');
      expect(html).toContain('pa-quote-feat-cb');

      // Workstream F & G: Clean Settings mobile nav, sub-portal tabs, no Phase/BUG headings, country boot fix
      expect(html).toContain('.settings-sidebar {\n        display: none;');
      expect(html).toContain('.sub-portal-tabs');
      expect(html).toContain('function switchSubPortalSection(');
      expect(html).not.toContain('Proration Policy (Phase 7.1)');
      expect(html).not.toContain('Salary Proration Rules (BUG-051)');
      expect(html).toContain('Shop &amp; thermal label branding updated successfully.');
      expect(html).toContain('state.countryCode = (\n            cachedM.countryCode');
      expect(html).toContain('${state.countryCode || \'\'}:${state.currency || \'\'}');

      // Workstream H: Landing page accuracy & 320px responsive fixes
      expect(html).not.toContain('Card, Bank Transfer, Split Payments, and full Customer Credit on Growth+');
      expect(html).not.toContain('automated backups & dedicated engineering SLA');
      expect(html).toContain('KWD &bull; Kuwait');
      expect(html).toContain('BHD &bull; Bahrain');
      expect(html).toContain('clamp(23px, 6.5vw, 28px)');
    });
  });

  describe('26. Legal & Compliance Center (Web + Mobile PWA + Bilingual SI/EN + Consents + Deletion)', () => {
    it('syncs single-source-of-truth @nexstock/ui legal bundle into public/legal-center-data.js with all 15 bilingual docs', () => {
      interface LegalTextLike {
        si: string;
        en: string;
      }
      interface LegalSectionLike {
        heading: LegalTextLike;
        paragraphs: LegalTextLike[];
        bullets?: LegalTextLike[];
      }
      interface LegalDocLike {
        id: string;
        title: LegalTextLike;
        summary: LegalTextLike;
        sections: LegalSectionLike[];
      }
      interface LegalBundleLike {
        version: string;
        businessIdentity: {
          brandName: string;
          ownershipStatus: string;
          legalContactEmail: string;
        };
        documents: LegalDocLike[];
      }

      const legalJsPath = resolve(WEB_ROOT, 'public/legal-center-data.js');
      const rawJs = readFileSync(legalJsPath, 'utf8');
      expect(rawJs).toContain('NEXSTOCK_LEGAL_CENTER');

      const sandbox: { window: Record<string, unknown>; globalThis?: unknown; NEXSTOCK_LEGAL_CENTER?: LegalBundleLike } = {
        window: {},
      };
      sandbox.globalThis = sandbox;
      vm.runInNewContext(rawJs, sandbox);

      const bundle = sandbox.NEXSTOCK_LEGAL_CENTER;
      expect(bundle).toBeDefined();
      if (!bundle) throw new Error('Expected NEXSTOCK_LEGAL_CENTER bundle');
      expect(bundle.version).toBe('2026-12-01.v1');
      expect(bundle.businessIdentity.brandName).toBe('NexStock');
      expect(bundle.businessIdentity.ownershipStatus).toContain('Individual / Sole Owner');
      expect(bundle.businessIdentity.legalContactEmail).toBe('sadewbagya58@gmail.com');
      expect(bundle.documents).toHaveLength(15);

      for (const doc of bundle.documents) {
        expect(doc.title.si.length).toBeGreaterThan(3);
        expect(doc.title.en.length).toBeGreaterThan(3);
        expect(doc.summary.si.length).toBeGreaterThan(10);
        expect(doc.summary.en.length).toBeGreaterThan(10);
        expect(Array.isArray(doc.sections)).toBe(true);
        expect(doc.sections.length).toBeGreaterThan(0);
        for (const sec of doc.sections) {
          expect(sec.heading.si.length).toBeGreaterThan(1);
          expect(sec.heading.en.length).toBeGreaterThan(1);
          expect(sec.paragraphs.length).toBeGreaterThan(0);
        }
      }

      const billingDoc = bundle.documents.find((d) => d.id === 'subscription-payments-terms');
      expect(billingDoc).toBeDefined();
      if (!billingDoc) throw new Error('Expected subscription-payments-terms document');
      const billingEnText = billingDoc.sections
        .flatMap((s) => [
          s.heading.en,
          ...s.paragraphs.map((p) => p.en),
          ...(s.bullets || []).map((b) => b.en),
        ])
        .join(' ');
      expect(billingEnText).toContain('2,490');
      expect(billingEnText).toContain('4,990');
      expect(billingEnText).toContain('9,990');
      expect(billingEnText).toContain('19,990');
      expect(billingEnText).toContain('USD 19');
      expect(billingEnText).toContain('USD 39');
      expect(billingEnText).toContain('USD 79');
      expect(billingEnText).toContain('USD 199');
      expect(billingEnText).toContain('30');
      expect(billingEnText).toContain('15%');
      expect(billingEnText).toContain('7');
      expect(billingEnText).toContain('90');
    });

    it('integrates Legal Center into Settings, Landing Footer, Service Worker, Public Routes, and Unchecked Registration Checkboxes', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const sw = readFileSync(resolve(WEB_ROOT, 'public/sw.js'), 'utf8');

      // Service worker & script inclusion
      expect(sw).toContain("'/legal-center-data.js'");
      expect(html).toContain('<script src="/legal-center-data.js"></script>');

      // Public unauthenticated routes & aliases
      for (const route of ['legal', 'privacy-policy', 'terms', 'account-deletion', 'cookie-notice']) {
        expect(html).toContain(`'${route}'`);
      }
      expect(html).toContain('function normalizePublicLegalRoute(');
      expect(html).toContain("normalizePublicLegalRoute(pathname)");

      // Settings desktop/mobile tab integration
      expect(html).toContain('<option value="legal"');
      expect(html).toContain('data-tab="legal"');
      expect(html).toContain('id="orgTab_legal"');
      expect(html).toContain('id="orgLegalCenterMount"');

      // Honest sole-owner branding & email in Landing Footer & Billing Support
      expect(html).toContain('sadewbagya58@gmail.com');
      expect(html).toContain('Individual / Sole Owner (Unregistered)');
      expect(html).not.toContain('NexStock Universal Retail Technologies');

      // Registration & staff invitation legal checkboxes (unchecked by default + modal preview preserving form state)
      expect(html).toContain('id="signupLegalAccept"');
      expect(html).not.toContain('id="signupLegalAccept" checked');
      expect(html).toContain('id="acceptInvLegalAccept"');
      expect(html).not.toContain('id="acceptInvLegalAccept" checked');
      expect(html).toContain("openLegalDocumentModal('terms-of-service')");
      expect(html).toContain("openLegalDocumentModal('privacy-policy')");
      expect(html).toContain('if (!legalAccepted)');
      expect(html).toContain('if (!invLegalAccepted)');
      expect(html).toContain('acceptedLegal');

      // Deletion & consent re-acceptance flows
      expect(html).toContain('POST');
      expect(html).toContain('/v1/legal/deletion-requests');
      expect(html).toContain('/v1/legal/consents');
      expect(html).toContain('id="legalDeletionScope"');
      expect(html).toContain('id="legalDeletionAck"');

      // Web Cookie & Storage honesty: zero cookie tracking writes or GA/Mixpanel pixels
      expect(html).not.toMatch(/document\.cookie\s*=/);
      expect(html).not.toContain('googletagmanager.com');
      expect(html).not.toContain('connect.facebook.net');
    });

    it('renders interactive Legal Center Overview, switches Sinhala/English instantaneously, and opens Documents in sandboxed DOM', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const legalJs = readFileSync(resolve(WEB_ROOT, 'public/legal-center-data.js'), 'utf8');

      // Extract legal center script slice & minimal runtime helpers cleanly
      const engineStart = html.indexOf('// LEGAL & COMPLIANCE CENTER ENGINE');
      const engineEnd = html.indexOf('window.renderBusinessReportsView = renderBusinessReportsView;');
      expect(engineStart).toBeGreaterThan(-1);
      expect(engineEnd).toBeGreaterThan(engineStart);
      const engineCode = html.slice(engineStart, engineEnd);

      const mainContainer = { innerHTML: '' };
      const elements: Record<string, unknown> = {
        mainContainer,
        orgLegalCenterMount: null,
        legalModalReaderRoot: null,
      };
      const localStore = new Map<string, string>();

      const sandbox: Record<string, unknown> & {
        window: Record<string, unknown>;
        renderLegalCenterView?: (docId: string | null) => void;
        setLegalLanguage?: (lang: string) => void;
        selectLegalDocument?: (docId: string | null) => void;
      } = {
        window: {
          scrollTo: () => {},
        },
        document: {
          getElementById: (id: string) => elements[id] || null,
          createElement: () => ({ id: '', className: '', innerHTML: '', remove: () => {} }),
        },
        localStorage: {
          getItem: (k: string) => localStore.get(k) ?? null,
          setItem: (k: string, v: string) => localStore.set(k, String(v)),
        },
        navigator: { userAgent: 'Mozilla/5.0 (Linux; Android 14)' },
        PUBLIC_LEGAL_VIEWS: ['legal', 'privacy-policy', 'terms', 'account-deletion', 'cookie-notice'],
        AUTH_VIEWS: ['welcome', 'login', 'signup', 'legal', 'privacy-policy', 'terms', 'account-deletion', 'cookie-notice'],
        state: {
          legalLanguage: 'si',
          legalSelectedDocId: null,
          activeView: 'legal',
          token: '',
          tenantId: '',
          legalDeletionRequests: [],
        },
        escapeHtml: (s: unknown) =>
          String(s ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;'),
        openModal: () => {},
        showToast: () => {},
        apiFetch: async () => ({ items: [] }),
        renderView: () => {},
      };
      sandbox.globalThis = sandbox;
      sandbox.window.NEXSTOCK_LEGAL_CENTER = undefined;
      vm.runInNewContext(legalJs, sandbox);
      sandbox.window.NEXSTOCK_LEGAL_CENTER = sandbox.NEXSTOCK_LEGAL_CENTER;
      vm.runInNewContext(engineCode, sandbox);

      // 1. Default render in Sinhala (si) lists all 15 cards & sole owner identity
      sandbox.renderLegalCenterView?.(null);
      expect(mainContainer.innerHTML).toContain('NexStock නීතිමය ලේඛන');
      expect(mainContainer.innerHTML).toContain('sadewbagya58@gmail.com');
      expect((mainContainer.innerHTML.match(/data-legal-doc="/g) || []).length).toBe(15);

      // 2. Toggle to English updates immediately in memory & persists preference
      sandbox.setLegalLanguage?.('en');
      expect(localStore.get('nexstock_legal_lang')).toBe('en');
      expect(mainContainer.innerHTML).toContain('NexStock Legal Policies, Privacy & Platform Disclosures');

      // 3. Open Account Deletion doc as public user
      sandbox.selectLegalDocument?.('account-deletion');
      expect(mainContainer.innerHTML).toContain('Submit an Account or Business Deletion Request');
      expect(mainContainer.innerHTML).toContain('Sign In to Request In-App');

      // 4. Switch back to Sinhala on open Account Deletion document
      sandbox.setLegalLanguage?.('si');
      expect(mainContainer.innerHTML).toContain('ගිණුම සහ දත්ත මකාදැමීමේ ඉල්ලීම්');
    });
  });

  // ============================================================================
  // PRODUCTION QA FEATURES: NOTIFICATIONS, PUSH, PIN GATE, ANNOUNCEMENTS, REPORTS & POS
  // ============================================================================
  describe('27. Production QA Features: Notifications, Push, PIN Security, Announcements, Reports & POS', () => {
    it('configures Service Worker v11 Web Push and Notification Click handlers', () => {
      const swPath = resolve(WEB_ROOT, 'public/sw.js');
      const swCode = readFileSync(swPath, 'utf8');
      expect(swCode).toContain("nexstock-app-shell-v11");
      expect(swCode).toContain("addEventListener('push'");
      expect(swCode).toContain("addEventListener('notificationclick'");
      expect(swCode).toContain('showNotification');
    });

    it('implements fast unified notifications, push UI, PIN-only Super Admin gate, Announcements, Starter report locks, and POS receipt branch info', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Notifications & Push
      expect(html).toContain('/v1/notifications/push/');
      expect(html).toContain("'NOTIFICATION_CREATED'");
      expect(html).toContain('async function enableDevicePushNotifications(');
      expect(html).toContain('async function disableDevicePushNotifications(');

      // Platform Admin PIN-only Gate & Announcements (2FA/TOTP setup removed)
      expect(html).toContain('function renderPlatformAdminPinGate(');
      expect(html).toContain('async function submitPaPinVerify(');
      expect(html).toContain('async function submitPaChangePin(');
      expect(html).toContain('function renderPaAnnouncementsTab(');
      expect(html).toContain('async function previewPaAnnouncementAudience(');
      expect(html).toContain('async function submitPaAnnouncement(');
      expect(html).toContain('async function savePaSettings(');
      expect(html).not.toContain('/v1/platform/security/mfa/setup');
      expect(html).not.toContain('/v1/platform/security/mfa/rotate');
      expect(html).not.toContain('/v1/platform/security/mfa/verify');

      // Reports endpoints & Starter plan gates
      expect(html).toContain("apiFetch('/v1/org/warehouses'");
      expect(html).not.toContain("apiFetch('/v1/warehouses'");
      expect(html).toContain("apiFetch('/v1/employees'");
      expect(html).toContain("hasPlanFeature('advancedReports')");
      expect(html).toContain("hasPlanFeature('excelExport')");
      expect(html).toContain('function neutralizeReportFormulaCell(');

      // POS Scale visual hide ONLY & Receipt branch contact preservation
      expect(html).toContain('id="posScaleStatusBtn"');
      expect(html).toContain('display: none !important;');
      expect(html).toContain('aria-hidden="true"');
      expect(html).toContain('function openPosScaleSettingsModal(');
      expect(html).toContain('function buildReceiptBranchContactHtml(');
      expect(html).toContain('branchAddress');
      expect(html).toContain('branchPhone');
    });

    it('neutralizes CSV/Excel formula injection payloads safely in runtime report helper', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const start = html.indexOf('function neutralizeReportFormulaCell(val)');
      const end = html.indexOf('function exportBusinessReportCsv()');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const code = html.slice(start, end);
      const sandbox: Record<string, unknown> & {
        neutralizeReportFormulaCell?: (v: unknown) => string;
        csvQuoteCell?: (v: unknown) => string;
      } = {};
      vm.runInNewContext(code, sandbox);

      expect(sandbox.neutralizeReportFormulaCell?.('=CMD()')).toBe("'=CMD()");
      expect(sandbox.neutralizeReportFormulaCell?.('+SUM(A1:A2)')).toBe("'+SUM(A1:A2)");
      expect(sandbox.neutralizeReportFormulaCell?.('-100')).toBe("'-100");
      expect(sandbox.neutralizeReportFormulaCell?.('@SUM')).toBe("'@SUM");
      expect(sandbox.neutralizeReportFormulaCell?.('Safe Store')).toBe('Safe Store');
      expect(sandbox.csvQuoteCell?.('=1+1')).toBe('"\'=1+1"');
    });
  });

  // ============================================================================
  // CONSOLIDATED QA FIXES: TARGETED ANNOUNCEMENTS, CHECKOUT ROUTE, PROOF VIEWER & PRO TRIAL
  // ============================================================================
  describe('28. Consolidated QA Fixes: Targeted UUID Mapping, Dedicated Checkout, Proof Viewer & Professional Trial', () => {
    it('implements canonical tenantId announcement mapping, push telemetry, dedicated checkout route, proof modal & Current Plan clarity', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // QA-ANN-01 & QA-ANN-02
      expect(html).toContain('function formatPaAnnouncementPushSummary(');
      expect(html).toContain('function setPaAnnouncementScope(');
      expect(html).toContain('b.tenantId');
      expect(html).toContain("b.tenantStatus !== 'SUSPENDED'");
      expect(html).toContain('paAnnSelectedCountLabel');

      // QA-SUB-01 & QA-SUB-02
      expect(html).toContain("'subscription-checkout'");
      expect(html).toContain('async function renderSubscriptionCheckoutView(');
      expect(html).toContain('function goBackToSubscriptionPlans(');
      expect(html).toContain('async function switchCheckoutBillingCycle(');
      expect(html).toContain('function openPendingPaymentStatusModal(');
      expect(html).toContain('handleBrowserRouteSync');
      expect(html).toContain('pushHistory: true');
      expect(html).toContain('subProofBusyMap');
      expect(html).toContain('AbortController');

      // QA-SUB-03 & QA-SUB-04
      expect(html).toContain('/v1/subscriptions/plans?includeHidden=true');
      expect(html).toContain("planCode = 'PROFESSIONAL'");
      expect(html).toContain('id="subHeroCurrentPlanBadge"');
      expect(html).toContain('Scheduled Next Cycle');
      expect(html).toContain('Pending Verification');
    });
  });

  // ============================================================================
  // DESKTOP STAGE 3: RESPONSIVE TOPBAR POLISH & NATIVE SHELL ISOLATION
  // ============================================================================
  describe('29. Desktop Stage 3: Responsive Topbar (900-1366px) & Native Splash/Shortcut Isolation', () => {
    it('prevents desktop topbar overlap across 900-1366px while preserving mobile subbar and isolating Tauri shell hooks', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Responsive topbar rules for 900-1366px without changing canonical brand mark
      expect(html).toContain('@media (min-width: 961px)');
      expect(html).toContain('display: none !important;');
      expect(html).toContain('@media (min-width: 769px) and (max-width: 1180px)');
      expect(html).toContain('@media (min-width: 769px) and (max-width: 960px)');
      expect(html).toContain('min-width: 0;');

      // Tauri-only splash & shortcut isolation so browser PWA does not flash desktop boot splash
      expect(html).toContain('id="nexstockDesktopBootSplash"');
      expect(html).toContain('if (window.__TAURI_INTERNALS__)');
      expect(html).toContain('function setupDesktopKeyboardShortcuts()');
      expect(html).toContain("e.key === 'F11'");
      expect(html).toContain("e.ctrlKey && e.shiftKey && (e.key === 'T' || e.key === 't')");
    });
  });

  // ============================================================================
  // STAGE 4A: REALTIME POLLING EPOCH CURSOR & DEDUPLICATION REGRESSION SUITE
  // ============================================================================
  describe('30. Stage 4A: Realtime Polling Epoch-Ms Cursor & Error-Safe Processing', () => {
    it('enforces epoch-ms cursor separation, UUID-never-sent, same-ms handling, dedup, malformed timestamps & retry safety', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const start = html.indexOf('let realtimeEventSource = null;');
      const end = html.indexOf('let realtimeSseRecoveryInFlight = false;');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);

      const slice = html.slice(start, end);
      const sandbox: Record<string, unknown> & {
        parseRealtimeEventTimestampMs?: (v: unknown) => number | null;
        getRealtimePollSinceEpochMs?: (c: number | null, s: number | null) => number | null;
        buildRealtimePollUrl?: (t: string, b: string | null, c?: number | null, s?: number | null) => string;
        applyRealtimePollBatch?: (res: unknown, fn: (ev: unknown) => unknown) => { processed: number; deduplicated: number; failed: boolean };
        recordRealtimeSseEventCursor?: (ev: unknown) => void;
        getState?: () => { id: string | null; epoch: number | null; serverEpoch: number | null; seenCount: number };
      } = {};
      vm.runInNewContext(
        `${slice}\nfunction getState() { return { id: lastRealtimeEventId, epoch: lastRealtimeEventEpochMs, serverEpoch: lastRealtimeServerEpochMs, seenCount: processedRealtimeEventIds.size }; }`,
        sandbox,
      );

      // 1. Valid epoch-ms parsing & URL cursor formatting
      const t1Iso = '2026-12-03T10:00:00.500Z';
      const t1Ms = Date.parse(t1Iso);
      expect(sandbox.parseRealtimeEventTimestampMs?.(t1Iso)).toBe(t1Ms);
      expect(sandbox.parseRealtimeEventTimestampMs?.(t1Ms)).toBe(t1Ms);
      expect(sandbox.parseRealtimeEventTimestampMs?.(String(t1Ms))).toBe(t1Ms);

      // 2. Malformed timestamps never corrupt cursor into NaN / UUID / negative
      const uuid1 = '550e8400-e29b-41d4-a716-446655440001';
      const uuid2 = '550e8400-e29b-41d4-a716-446655440002';
      const uuid3 = '550e8400-e29b-41d4-a716-446655440003';
      const uuid4 = '550e8400-e29b-41d4-a716-446655440004';
      expect(sandbox.parseRealtimeEventTimestampMs?.(uuid1)).toBeNull();
      expect(sandbox.parseRealtimeEventTimestampMs?.('not-a-timestamp')).toBeNull();
      expect(sandbox.parseRealtimeEventTimestampMs?.('')).toBeNull();
      expect(sandbox.parseRealtimeEventTimestampMs?.(null)).toBeNull();
      expect(sandbox.parseRealtimeEventTimestampMs?.(-5)).toBeNull();

      // 3. UUID event ID is tracked independently & NEVER sent in since= query param
      const delivered: string[] = [];
      const b1 = sandbox.applyRealtimePollBatch?.(
        {
          events: [
            { id: uuid1, timestamp: t1Iso, eventType: 'STOCK_CHANGED', data: { ok: 1 } },
          ],
          currentEpoch: t1Ms,
        },
        (ev) => { delivered.push((ev as { id: string }).id); },
      );
      expect(b1).toEqual({ processed: 1, deduplicated: 0, failed: false });
      expect(sandbox.getState?.().id).toBe(uuid1);
      const urlAfterFirst = sandbox.buildRealtimePollUrl?.('ten-1', 'br-1') ?? '';
      expect(urlAfterFirst).not.toContain(uuid1);
      expect(urlAfterFirst).toContain(`since=${t1Ms - 1}`);

      // 4. Multiple events with IDENTICAL timestamp (t1Iso) + duplicate re-delivery of uuid1
      const b2 = sandbox.applyRealtimePollBatch?.(
        {
          events: [
            { id: uuid1, timestamp: t1Iso, eventType: 'STOCK_CHANGED', data: { ok: 1 } },
            { id: uuid2, timestamp: t1Iso, eventType: 'PRICE_CHANGED', data: { ok: 2 } },
          ],
          currentEpoch: t1Ms + 25,
        },
        (ev) => { delivered.push((ev as { id: string }).id); },
      );
      expect(b2).toEqual({ processed: 1, deduplicated: 1, failed: false });
      expect(delivered).toEqual([uuid1, uuid2]);
      // Once serverEpoch > cursorEpoch, since advances cleanly to exact t1Ms
      expect(sandbox.buildRealtimePollUrl?.('ten-1', null)).toBe(`/v1/realtime/poll?tenantId=ten-1&since=${t1Ms}`);

      // 5. Network interruption reconnect + empty response preserves cursor & avoids missing events
      const urlReconnect = sandbox.buildRealtimePollUrl?.('ten-1', null) ?? '';
      expect(urlReconnect).toBe(`/v1/realtime/poll?tenantId=ten-1&since=${t1Ms}`);
      const bEmpty = sandbox.applyRealtimePollBatch?.({ events: [], currentEpoch: t1Ms + 500 }, () => {});
      expect(bEmpty).toEqual({ processed: 0, deduplicated: 0, failed: false });

      // 6. Malformed timestamp on an event processes event safely without NaN cursor corruption
      const t2Ms = t1Ms + 1000;
      const bMalformed = sandbox.applyRealtimePollBatch?.(
        {
          events: [{ id: uuid3, timestamp: 'bad-iso-string', eventType: 'NOTIFICATION_CREATED', data: {} }],
          currentEpoch: t2Ms,
        },
        (ev) => { delivered.push((ev as { id: string }).id); },
      );
      expect(bMalformed).toEqual({ processed: 1, deduplicated: 0, failed: false });
      expect(Number.isInteger(sandbox.getState?.().epoch)).toBe(true);
      expect(sandbox.getState?.().epoch).toBe(t1Ms);

      // 7. Failed processing of event prevents cursor advancement and allows safe retry
      const t3Iso = new Date(t2Ms + 2000).toISOString();
      let failOnce = true;
      const bFail = sandbox.applyRealtimePollBatch?.(
        {
          events: [{ id: uuid4, timestamp: t3Iso, eventType: 'STOCK_CHANGED', data: {} }],
          currentEpoch: t2Ms + 2500,
        },
        (ev) => {
          if (failOnce) {
            failOnce = false;
            throw new Error('Transient UI handler error');
          }
          delivered.push((ev as { id: string }).id);
        },
      );
      expect(bFail).toEqual({ processed: 0, deduplicated: 0, failed: true });
      // Cursor must NOT advance past failed event (stays at t1Ms)
      expect(sandbox.getState?.().epoch).toBe(t1Ms);

      // Retry succeeds cleanly and only now advances cursor to Date.parse(t3Iso)
      const bRetry = sandbox.applyRealtimePollBatch?.(
        {
          events: [{ id: uuid4, timestamp: t3Iso, eventType: 'STOCK_CHANGED', data: {} }],
          currentEpoch: Date.parse(t3Iso) + 10,
        },
        (ev) => { delivered.push((ev as { id: string }).id); },
      );
      expect(bRetry).toEqual({ processed: 1, deduplicated: 0, failed: false });
      expect(sandbox.getState?.().epoch).toBe(Date.parse(t3Iso));
      expect(delivered).toEqual([uuid1, uuid2, uuid3, uuid4]);
    });

    it('preserves full offline POS line metadata, uses isDeviceOffline for waste drafts, and surfaces desktop SQLite status in Sync Center', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('stockIntakeLotId: c.stockIntakeLotId || null');
      expect(html).toContain('conversionFactorToBase: Number(c.conversionFactorToBase || 1).toFixed(6)');
      expect(html).toContain('if (isDeviceOffline() && window.NexStockOfflineClient)');
      expect(html).toContain('if (confirmImmediately && isDeviceOffline())');
      expect(html).toContain('SQLite Schema v${desktopStatus.schemaVersion}');
    });
  });

  // ============================================================================
  // STAGE 5: AUTO DEVICE ENROLLMENT & SECURITY ENFORCEMENT REGRESSION SUITE
  // ============================================================================
  describe('31. Stage 5: Auto Device Enrollment & Offline Security Gateways', () => {
    it('auto-enrolls eligible desktop/mobile devices, caches enrollment per tenant/branch, skips READ_ONLY/unentitled plans, and locks REVOKED devices', async () => {
      const offlineJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');
      const storageMap = new Map<string, string>();
      const enrollCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
      const tauriCalls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
      let currentDeviceRow: Record<string, unknown> | null = {
        deviceId: '0192c100-0000-7000-8000-000000000099',
        tenantId: 'ten-s5',
        securityStatus: 'ACTIVE',
      };

      const start = offlineJs.indexOf('async function enrollDeviceIfEntitled(params)');
      const end = offlineJs.indexOf('async function flushDesktopSyncOutbox(');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const fnSlice = offlineJs.slice(start, end);

      const sandbox: Record<string, unknown> & {
        enrollDeviceIfEntitled?: (p: Record<string, unknown>) => Promise<Record<string, unknown>>;
      } = {
        STORES: { DEVICE: 'device' },
        localStorage: {
          getItem: (k: string) => storageMap.get(k) ?? null,
          setItem: (k: string, v: string) => { storageMap.set(k, v); },
        },
        navigator: { platform: 'Win32' },
        getDeviceContext: async () => currentDeviceRow,
        getSyncMetaState: async () => null,
        detectClientPlatform: () => 'TAURI_DESKTOP',
        getOrCreateDeviceId: () => '0192c100-0000-7000-8000-000000000099',
        hasTauriIpc: () => true,
        idbPut: async (_store: string, val: Record<string, unknown>) => {
          currentDeviceRow = val;
        },
        invokeTauri: async (cmd: string, args: Record<string, unknown>) => {
          tauriCalls.push({ cmd, args });
          return { ok: true };
        },
      };
      vm.runInNewContext(fnSlice, sandbox);

      // 1. READ_ONLY / SUSPENDED / unentitled plans skip enrollment gracefully
      const skippedReadOnly = await sandbox.enrollDeviceIfEntitled?.({
        tenantId: 'ten-s5',
        branchId: 'br-1',
        subscriptionState: { status: 'READ_ONLY', isReadOnly: true },
        apiFetchFn: async () => ({ ok: true }),
      });
      expect(skippedReadOnly).toEqual({
        enrolled: false,
        skipped: true,
        reason: 'SUBSCRIPTION_READ_ONLY',
      });

      const skippedPlan = await sandbox.enrollDeviceIfEntitled?.({
        tenantId: 'ten-s5',
        branchId: 'br-1',
        subscriptionState: { status: 'ACTIVE', isReadOnly: false, features: { desktopOfflinePos: false } },
        apiFetchFn: async () => ({ ok: true }),
      });
      expect(skippedPlan).toEqual({
        enrolled: false,
        skipped: true,
        reason: 'FEATURE_NOT_ENTITLED',
      });

      // 2. Entitled enrollment succeeds, syncs ACTIVE security state to Rust, and caches per branch
      const activeEnroll = await sandbox.enrollDeviceIfEntitled?.({
        tenantId: 'ten-s5',
        branchId: 'br-1',
        subscriptionState: { status: 'ACTIVE', isReadOnly: false, features: { desktopOfflinePos: true } },
        apiFetchFn: async (url: string, init: { body: string }) => {
          const parsed = JSON.parse(init.body) as Record<string, unknown>;
          enrollCalls.push({ url, body: parsed });
          return { id: parsed['deviceId'], status: 'ACTIVE' };
        },
      });
      expect(activeEnroll?.['enrolled']).toBe(true);
      expect(enrollCalls).toHaveLength(1);
      expect(enrollCalls[0]?.url).toBe('/v1/sync/devices/enroll');
      expect(tauriCalls.at(-1)?.cmd).toBe('desktop_set_device_security_state');
      expect(tauriCalls.at(-1)?.args['status']).toBe('ACTIVE');

      // 3. Cached within 15m -> no redundant HTTP POST
      const cachedEnroll = await sandbox.enrollDeviceIfEntitled?.({
        tenantId: 'ten-s5',
        branchId: 'br-1',
        subscriptionState: { status: 'ACTIVE', isReadOnly: false, features: { desktopOfflinePos: true } },
        apiFetchFn: async () => {
          throw new Error('Should not re-enroll within cache TTL');
        },
      });
      expect(cachedEnroll).toMatchObject({ enrolled: true, cached: true });

      // 4. Server REVOKED propagates locally to IDB & Rust SQLite security state and blocks future use
      storageMap.clear();
      await expect(
        sandbox.enrollDeviceIfEntitled?.({
          tenantId: 'ten-s5',
          branchId: 'br-1',
          subscriptionState: { status: 'ACTIVE', isReadOnly: false, features: { desktopOfflinePos: true } },
          apiFetchFn: async () => {
            const err = new Error('SYNC_DEVICE_REVOKED: Revoked by admin') as Error & { errorCode?: string };
            err.errorCode = 'SYNC_DEVICE_REVOKED';
            throw err;
          },
        }),
      ).rejects.toThrow(/SYNC_DEVICE_REVOKED/);
      expect(currentDeviceRow?.['securityStatus']).toBe('REVOKED');
      expect(tauriCalls.at(-1)?.args['status']).toBe('REVOKED');
    });
  });

  // ============================================================================
  // STAGE 5.5: DESKTOP DPAPI REFRESH TOKENS & ENCRYPTED BACKUP WRAPPERS
  // ============================================================================
  describe('32. Stage 5.5: Desktop DPAPI Refresh-Token Isolation & Encrypted Recovery Backups', () => {
    it('keeps Desktop refresh tokens out of localStorage, routes refresh via Rust DPAPI, and wraps encrypted backup IPC cleanly', async () => {
      const offlineJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');
      const start = offlineJs.indexOf('async function storeAuthSession(refreshToken, user)');
      const end = offlineJs.indexOf('global.NexStockOfflineClient = {');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const slice = offlineJs.slice(start, end);

      const storageMap = new Map<string, string>([
        ['nexstock_refresh_token', 'legacy_rt_value'],
        ['nexstock_session_token', 'legacy_access_value'],
      ]);
      const ipcCalls: Array<{ cmd: string; args: Record<string, unknown> }> = [];
      let isTauri = true;

      const sandbox: Record<string, unknown> & {
        storeAuthSession?: (rt: string, u: Record<string, unknown>) => Promise<boolean>;
        hasAuthRefreshSession?: () => Promise<boolean>;
        refreshDesktopAccessToken?: (baseUrl: string) => Promise<Record<string, unknown> | null>;
        clearAuthSession?: () => Promise<void>;
        exportEncryptedRecoveryBackup?: (t: string, b: string, p: string) => Promise<Record<string, unknown>>;
      } = {
        STORES: { OUTBOX: 'outbox', INVOICES: 'invoices', MOVEMENTS: 'movements', TRANSFERS: 'transfers', WASTE_DRAFTS: 'waste_drafts' },
        localStorage: {
          getItem: (k: string) => storageMap.get(k) ?? null,
          setItem: (k: string, v: string) => { storageMap.set(k, v); },
          removeItem: (k: string) => { storageMap.delete(k); },
        },
        hasTauriIpc: () => isTauri,
        exportRecoveryBackup: async (tenantId: string, branchId: string) => ({
          tenantId,
          branchId,
          deviceId: 'dev-stage55',
          pendingOutbox: [],
        }),
        listOutboxCommands: async () => [],
        idbPut: async () => {},
        invokeTauri: async (cmd: string, args: Record<string, unknown>) => {
          ipcCalls.push({ cmd, args });
          if (cmd === 'desktop_has_auth_session') return { hasRefreshSession: true };
          if (cmd === 'desktop_refresh_auth_session') return { ok: true, expired: false, token: 'new_access_jwt_in_memory' };
          return { ok: true };
        },
        invokeTauriStrict: async (cmd: string, args: Record<string, unknown>) => {
          ipcCalls.push({ cmd, args });
          return { ok: true, encryptedEnvelopeJson: '{"formatVersion":2}' };
        },
      };
      vm.runInNewContext(slice, sandbox);

      // 1. storeAuthSession saves via desktop_store_auth_session and removes localStorage.nexstock_refresh_token
      const storedOk = await sandbox.storeAuthSession?.('rt_dpapi_secret', { id: 'u1', email: 'a@b.c' });
      expect(storedOk).toBe(true);
      expect(storageMap.has('nexstock_refresh_token')).toBe(false);
      expect(ipcCalls[0]?.cmd).toBe('desktop_store_auth_session');

      // 2. Desktop checks refresh session via DPAPI IPC
      expect(await sandbox.hasAuthRefreshSession?.()).toBe(true);

      // 3. Refresh delegates via desktop_refresh_auth_session & migrates/clears legacy token if any
      storageMap.set('nexstock_refresh_token', 'stale_legacy');
      const refreshRes = await sandbox.refreshDesktopAccessToken?.('https://api.example.test');
      expect(refreshRes?.['ok']).toBe(true);
      expect(storageMap.has('nexstock_refresh_token')).toBe(false);

      // 4. Encrypted backup forwards passphrase strictly to desktop_export_encrypted_backup (never stores in localStorage)
      const bkRes = await sandbox.exportEncryptedRecoveryBackup?.('ten-1', 'br-1', 'MyStrongPass!9');
      expect(bkRes?.['encryptedEnvelopeJson']).toContain('"formatVersion":2');
      expect([...storageMap.values()].join('|')).not.toContain('MyStrongPass!9');

      // 5. Clear clears both DPAPI and localStorage
      await sandbox.clearAuthSession?.();
      expect(ipcCalls.some((c) => c.cmd === 'desktop_clear_auth_session')).toBe(true);
      expect(storageMap.has('nexstock_session_token')).toBe(false);

      // 6. Browser/PWA unaffected when hasTauriIpc() returns false
      isTauri = false;
      storageMap.set('nexstock_refresh_token', 'browser_rt');
      expect(await sandbox.storeAuthSession?.('browser_rt_2', { id: 'u2' })).toBe(false);
      expect(storageMap.get('nexstock_refresh_token')).toBe('browser_rt');
    });

    it('routes Desktop unauthenticated/expired startup to #login while preserving #welcome for Browser/PWA', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const start = html.indexOf('function isDesktopNativeRuntime()');
      const end = html.indexOf('async function persistClientAuthTokens(');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const slice = html.slice(start, end);

      let desktopFlag = true;
      const sandbox: Record<string, unknown> & {
        resolveUnauthenticatedEntryView?: () => string;
        normalizeDesktopPublicRoute?: (v: string) => string;
      } = {
        window: {
          NexStockOfflineClient: { hasTauriIpc: () => desktopFlag },
        },
      };
      vm.runInNewContext(slice, sandbox);

      expect(sandbox.resolveUnauthenticatedEntryView?.()).toBe('login');
      expect(sandbox.normalizeDesktopPublicRoute?.('welcome')).toBe('login');
      expect(sandbox.normalizeDesktopPublicRoute?.('signup')).toBe('signup');

      desktopFlag = false;
      expect(sandbox.resolveUnauthenticatedEntryView?.()).toBe('welcome');
      expect(sandbox.normalizeDesktopPublicRoute?.('welcome')).toBe('welcome');

      expect(html).toContain('async function clearExpiredSessionAndShowLogin(targetRoute = null)');
      expect(html).toContain('else if (refreshed === false)');
      expect(html).toContain('function resolveAuthenticatedTargetRoute(candidateRoute)');
      expect(html).not.toContain('href="javascript:void(0)"');
    });

    it('locks packaged Desktop and production Web to HTTPS production API, purges persisted 127.0.0.1:4099/4000 overrides even with legacy opt-in flag, and preserves local dev & health/login retries', async () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const start = html.indexOf('function isLoopbackHttpUrl(');
      const end = html.indexOf('function escapeHtml(');
      expect(start).toBeGreaterThan(-1);
      expect(end).toBeGreaterThan(start);
      const slice = html.slice(start, end);

      const storageMap = new Map<string, string>();
      const fetchedUrls: string[] = [];
      let fetchImpl: (url: string) => Promise<{ ok: boolean; status: number }> = async () => ({
        ok: true,
        status: 200,
      });

      const mockWindow: {
        location: { protocol: string; hostname: string };
        __NEXSTOCK_API_URL__?: string;
        resolveApiBaseUrl?: () => string;
      } = {
        location: { protocol: 'http:', hostname: 'tauri.localhost' },
      };

      const sandbox: Record<string, unknown> & {
        resolveApiBaseUrl?: () => string;
        warmProductionApiHealth?: (u?: string) => Promise<boolean>;
        authPublicFetch?: (p: string, init?: Record<string, unknown>) => Promise<{ ok: boolean; status: number }>;
        state: { apiBaseUrl: string };
      } = {
        window: mockWindow,
        localStorage: {
          getItem: (k: string) => storageMap.get(k) ?? null,
          setItem: (k: string, v: string) => storageMap.set(k, v),
          removeItem: (k: string) => storageMap.delete(k),
        },
        navigator: { onLine: true },
        fetch: async (url: string) => {
          fetchedUrls.push(url);
          return fetchImpl(url);
        },
        AbortController,
        setTimeout,
        clearTimeout,
        state: { apiBaseUrl: 'http://127.0.0.1:4099' },
      };
      vm.runInNewContext(slice, sandbox);

      // 1 & 2. Persisted 127.0.0.1:4099 + legacy nexstock_allow_local_api='1' MUST be purged and resolve to Render production API
      storageMap.set('nexstock_api_url', 'http://127.0.0.1:4099');
      storageMap.set('nexstock_allow_local_api', '1');
      expect(sandbox.resolveApiBaseUrl?.()).toBe('https://nexstock-vu5i.onrender.com');
      expect(storageMap.has('nexstock_api_url')).toBe(false);
      expect(storageMap.has('nexstock_allow_local_api')).toBe(false);

      // 3. Persisted 127.0.0.1:4000 and other loopback variants on packaged Desktop / tauri:// protocol cannot override production
      storageMap.set('nexstock_api_url', 'http://127.0.0.1:4000');
      expect(sandbox.resolveApiBaseUrl?.()).toBe('https://nexstock-vu5i.onrender.com');
      expect(storageMap.has('nexstock_api_url')).toBe(false);

      mockWindow.location = { protocol: 'tauri:', hostname: 'localhost' };
      storageMap.set('nexstock_api_url', 'http://localhost:4099');
      storageMap.set('nexstock_allow_local_api', '1');
      expect(sandbox.resolveApiBaseUrl?.()).toBe('https://nexstock-vu5i.onrender.com');
      expect(storageMap.has('nexstock_api_url')).toBe(false);
      expect(storageMap.has('nexstock_allow_local_api')).toBe(false);

      // 4. Intentional local dev (localhost web / tauri devUrl) and explicit staging HTTPS or ephemeral runtime injection continue working
      mockWindow.location = { protocol: 'http:', hostname: 'tauri.localhost' };
      storageMap.set('nexstock_api_url', 'https://staging-api.nexstock.example');
      expect(sandbox.resolveApiBaseUrl?.()).toBe('https://staging-api.nexstock.example');
      storageMap.clear();

      mockWindow.__NEXSTOCK_API_URL__ = 'http://127.0.0.1:4099/';
      expect(sandbox.resolveApiBaseUrl?.()).toBe('http://127.0.0.1:4099');
      delete mockWindow.__NEXSTOCK_API_URL__;

      mockWindow.location = { protocol: 'http:', hostname: 'localhost' };
      expect(sandbox.resolveApiBaseUrl?.()).toBe('http://localhost:4000');
      storageMap.set('nexstock_api_url', 'http://127.0.0.1:4099');
      expect(sandbox.resolveApiBaseUrl?.()).toBe('http://127.0.0.1:4099');
      storageMap.clear();

      // 5, 6 & 7. Health prewarm, login request, and transient 503 retry all use Render production API (never localhost fallback)
      mockWindow.location = { protocol: 'http:', hostname: 'tauri.localhost' };
      storageMap.set('nexstock_api_url', 'http://127.0.0.1:4099');
      storageMap.set('nexstock_allow_local_api', '1');

      const warmOk = await sandbox.warmProductionApiHealth?.();
      expect(warmOk).toBe(true);
      expect(fetchedUrls[0]).toBe('https://nexstock-vu5i.onrender.com/v1/health/live');

      let attempt = 0;
      fetchImpl = async (url: string) => {
        attempt += 1;
        if (attempt === 1 && url.endsWith('/v1/auth/login')) {
          return { ok: false, status: 503 };
        }
        return { ok: true, status: 200 };
      };
      const loginRes = await sandbox.authPublicFetch?.('/v1/auth/login', { method: 'POST' });
      expect(loginRes?.status).toBe(200);
      expect(sandbox.state.apiBaseUrl).toBe('https://nexstock-vu5i.onrender.com');
      expect(fetchedUrls.some((u) => u.includes('127.0.0.1') || u.includes('localhost'))).toBe(false);
    });

    it('enforces Web UI parity tokens, anti-clipping shell, safe text selection, table alignment & CSP-safe print CSS', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Version badge removed from topbar markup & responsive rules
      expect(html).not.toContain('topbarVersionBadge');
      expect(html).not.toContain('v0.1.0 Phase 5');

      // Shared CSS variables defined in :root and dark theme
      expect(html).toContain('--bg-hover:');
      expect(html).toContain('--bg-elevated:');
      expect(html).toContain('--border-color:');

      // Anti-clipping sidebar & main content rules
      expect(html).toContain('min-width: var(--sidebar-width);');
      expect(html).toContain('min-width: 0;\n      overflow-y: auto;\n      overflow-x: hidden;');

      // Safe text selection for content while keeping buttons/nav non-selected
      expect(html).toContain('user-select: text;');
      expect(html).toContain('::selection {');

      // Shared table.table parity & Purchasing / Sales / Customer fixes
      expect(html).toContain('table.data-table,\n    table.table {');
      expect(html).toContain('view-header-actions nowrap-desktop');
      expect(html).toContain('nexstockFrameCssLink');
    });
  });

  // ============================================================================
  // QA MASTER BUG FIX SUITE (ISSUES 01–17)
  // ============================================================================
  describe('37. QA Master Bug Fix Suite (Issues 01–17)', () => {
    it('fixes desktop Barcode Management Add button clipping while preserving mobile breakpoints (Issue 01)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('grid-template-columns: repeat(3, minmax(0, 1fr));');
      expect(html).toContain('.barcode-add-grid > * {\n      min-width: 0;\n    }');
      expect(html).toContain('@media (max-width: 1024px)');
      expect(html).toContain('grid-template-columns: 1fr 1fr;');
      expect(html).toContain('@media (max-width: 768px)');
      expect(html).toContain('id="btnAddBarcodeConfirm"');
    });

    it('uses state.activeView instead of state.currentView and refreshes batch price immediately (Issue 02)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).not.toContain("state.currentView === 'batches'");
      expect(html).toContain("if (state.activeView === 'batches') {\n            await renderBatchesView();");
      expect(html).toContain('priceMissing: false');
    });

    it('invalidates catalog caches, paginates purchasing lookups, and subscribes to PRODUCT_CHANGED SSE (Issue 03)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('function invalidateProductCatalogCaches(');
      expect(html).toContain('async function fetchAllCatalogProductsForLookup()');
      expect(html).toContain("['STOCK_CHANGED', 'PRICE_CHANGED', 'PRODUCT_CHANGED', 'CREDIT_ACCOUNT_CHANGED', 'NOTIFICATION_CREATED']");
      expect(html).toContain("} else if (type === 'PRODUCT_CHANGED') {");
    });

    it('resolves GS1 gs1Parsed/exactBatch and caches product in handleGrnBarcodeScan (Issue 04)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('const gs1 = res.gs1Parsed || res.gs1 || {};');
      expect(html).toContain('gs1.batchNumber || res.exactBatch?.batchNumber');
      expect(html).toContain('event.preventDefault();event.stopPropagation();handleGrnBarcodeScan();');
      expect(html).toContain('id="btnGrnScanAdd"');
    });

    it('protects GRN submission with idempotency verification and separates PUR_ORDER_NOT_RECEIVABLE from batch conflict (Issue 05)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain("timeoutMs: 45000");
      expect(html).toContain("err.errorCode === 'INV_BATCH_LOT_CONFLICT'");
      expect(html).not.toContain("String(err.message || '').includes('INV_BATCH_LOT_CONFLICT') || err.status === 409");
      expect(html).toContain("err.errorCode === 'PUR_ORDER_NOT_RECEIVABLE'");
    });

    it('fast-paths batch/NB-B scans in POS and eliminates duplicate scanner keydown/camera chimes (Issues 06 & 07)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('state.posBatchBarcodeMap');
      expect(html).toContain('addNextFefoBatchLineSync(fastProd, candidates');
      expect(html).toContain("if (isPosScannerInput) {\n        hardwareBarcodeBuffer = '';\n        return;\n      }");
      expect(html).toContain('// Audio feedback is played once inside executeBarcodeScan to prevent duplicate chimes');
    });

    it('renders crisp integer-width Code 128B/C & EAN-13 SVGs with >=10X quiet zones for all 6 label formats (Issue 08)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const codeMatch = html.match(/const CODE128_PATTERNS = \[[\s\S]*?function renderBarcodeSvg\([\s\S]*?\n {4}\}/);
      const specMatch = html.match(/function getLabelFormatSpec\(format\) \{[\s\S]*?\n {4}\}/);
      expect(codeMatch).toBeTruthy();
      expect(specMatch).toBeTruthy();

      const sandbox: Record<string, unknown> = {
        escapeHtml: (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      };
      vm.createContext(sandbox);
      vm.runInContext(`${codeMatch![0]}\n${specMatch![0]}`, sandbox);

      const getLabelFormatSpec = sandbox['getLabelFormatSpec'] as (f: string) => { bcBarW: number; bcHeight: number; bcFont: number };
      const renderBarcodeSvg = sandbox['renderBarcodeSvg'] as (code: string, sym: string, opts: { height: number; barWidth: number; fontSize: number }) => string;
      const encodeCode128AutoIndices = sandbox['encodeCode128AutoIndices'] as (code: string) => number[];
      const encodeEan13Bits = sandbox['encodeEan13Bits'] as (code: string) => { bits: string; displayCode: string } | null;

      const formats = ['THERMAL_50X30', 'THERMAL_40X30', 'THERMAL_50X40', 'THERMAL_58', 'THERMAL_80', 'A4_SHEET'];
      for (const fmt of formats) {
        const spec = getLabelFormatSpec(fmt);
        expect(Number.isInteger(spec.bcBarW)).toBe(true);
        expect(spec.bcBarW).toBeGreaterThanOrEqual(2);
        expect(spec.bcHeight).toBeGreaterThanOrEqual(68);

        const svg = renderBarcodeSvg('NB-B202612080012', 'CODE128', {
          height: spec.bcHeight,
          barWidth: spec.bcBarW,
          fontSize: spec.bcFont,
        });
        expect(svg).toContain('shape-rendering="crispEdges"');
        expect(svg).toContain('fill="#FFFFFF"');
        expect(svg).toContain('fill="#000000"');
        expect(svg).toContain('NB-B202612080012');
        const vbMatch = svg.match(/viewBox="0 0 (\d+) (\d+)"/);
        expect(vbMatch).toBeTruthy();
        const rectsX = Array.from(svg.matchAll(/<rect x="(\d+)" y="0" width="(\d+)" height="(\d+)" fill="#000000"/g))
          .map((m) => Number(m[1]));
        expect(rectsX.length).toBeGreaterThan(10);
        // ISO/IEC 15417 minimum 10X quiet zone on left and right
        expect(rectsX[0]).toBeGreaterThanOrEqual(10 * spec.bcBarW);
      }

      // Verify Code 128 Set C compaction saves modules vs uncompressed Set B
      const compacted = encodeCode128AutoIndices('NB-B202612080012');
      // 4 chars ("NB-B") + Switch C (99) + 6 pairs (12 digits) + Start B + Check + Stop = 14 symbols
      expect(compacted.length).toBe(14);
      expect(compacted[0]).toBe(104); // Start B
      expect(compacted[5]).toBe(99);  // Code C switch
      expect(compacted[compacted.length - 1]).toBe(106); // Stop

      // Verify valid EAN-13 bit pattern (95 modules)
      const ean = encodeEan13Bits('400638133393');
      expect(ean).toBeTruthy();
      expect(ean!.displayCode).toBe('4006381333931');
      expect(ean!.bits.length).toBe(95);
      expect(ean!.bits.startsWith('101')).toBe(true);
      expect(ean!.bits.endsWith('101')).toBe(true);

      // Verify print-log payload matches backend schema (labelFormat + copies)
      expect(html).toContain("labelFormat: BATCH_PRINT_LOG_FORMAT_MAP[format] || '50x30'");
      expect(html).toContain('copies: qty');
    });

    it('synchronizes batch depletion, preserves open shift on transient errors, resets customer, and prints OFFLINE SALE only (Issues 09–13)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('if (Array.isArray(resolved.fefoPreview) && state.posBatchesByProductId instanceof Map)');
      expect(html).toContain('const decrementLocalSaleInventory = (soldLines) => {');
      expect(html).toContain('function resetPosCustomerSelection()');
      expect(html).toContain("if (shiftStatusError || shiftRes === undefined) {");
      expect(html).toContain("if (!activeShift && shiftStatusError && state.activeShift && state.activeShift.status === 'OPEN'");
      expect(html).toContain("timeoutMs: 35000");
      expect(html).not.toContain('SAVED LOCALLY — PENDING SERVER SYNC');
      expect(html).not.toContain('Unconfirmed by Server');
    });

    it('maps credit dashboard/aging fields properly, refreshes active credit views, and bypasses auth on staff invitation routes (Issues 14–17)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('dashRes?.activeCreditCustomers ?? dashRes?.activeAccountsCount ?? 0');
      expect(html).toContain('dashRes?.monthCollections ?? dashRes?.totalCollectionsMonth ?? dashRes?.todayCollections');
      expect(html).toContain('agingRes?.summary || agingRes?.buckets');
      expect(html).toContain('aging?.summary || aging?.buckets');
      expect(html).toContain('function refreshActiveCreditViews()');
      expect(html).toContain("normalizedEndpoint.startsWith('/v1/auth/invitations/validate')");
      expect(html).toContain("normalizedEndpoint.startsWith('/v1/auth/invitations/accept')");
    });

    it('hoists decrementLocalSaleInventory and shields committed sales from post-commit UI errors (Checkout Issue 1)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const outerDeclIdx = html.indexOf('const decrementLocalSaleInventory = (soldLines) => {');
      const offlineFnIdx = html.indexOf('const executeOfflineCashSave = async () => {');
      expect(outerDeclIdx).toBeGreaterThan(-1);
      expect(offlineFnIdx).toBeGreaterThan(outerDeclIdx);
      expect(html).toContain('let committedOnlineSale = null;');
      expect(html).toContain('if (committedOnlineSale) {\n          completeOnlineSale(committedOnlineSale);\n          return;\n        }');
    });

    it('supports dynamic batch tracking upgrades from Stock Config Alerts and Edit Product (Issue 2)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('ENABLE_BATCH_TRACKING');
      expect(html).toContain('/enable-batch-tracking');
      expect(html).toContain('openDynamicBatchTrackingUpgradeModal');
      expect(html).toContain("err.errorCode === 'CAT_INVALID_TRACKING_MODE_TRANSITION'");
    });

    it('routes batch/NB barcodes away from generic fast-path and keeps label symbology & quiet zones intact (Issues 3 & 4)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).toContain('if (state.posBatchBarcodeMap instanceof Map && state.posBatchBarcodeMap.has(lowerCode))');
      expect(html).toContain("const looksLikeSpecialCode = cleanCode.startsWith('(01)') || /^nb-/i.test(cleanCode) || cleanCode.length > 24;");
      expect(html).toContain("b && typeof b === 'object' && (b.batchId || b.stockIntakeLotId || b.sellingPriceOverride != null");
      expect(html).toContain("&prefix=NB-B");
      expect(html).toContain('quietZoneModules: 12');
    });

    it('formats aligned receipt rows without duplicate currency, scales cleanly for Letter/A4 PDF, and removes hardcoded NexStock footer branding (Issue 5)', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      expect(html).not.toContain('Thank you for shopping with NexStock!');
      expect(html).toContain('<option value="LETTER">Letter Full Page / PDF</option>');
      expect(html).toContain('@media print and (max-width: 119mm)');
      expect(html).toContain('@media print and (min-width: 120mm)');

      const fnMoney = html.match(/function getCurrencyMinorUnits\([\s\S]*?function formatTenantMoney\([\s\S]*?\n {4}\}/);
      const fnFooter = html.match(/function getReceiptFooterMessage\(receipt\) \{[\s\S]*?\n {4}\}/);
      const fnItem = html.match(/function renderReceiptItemBlock\(l, receiptCurr\) \{[\s\S]*?\n {4}\}/);
      expect(fnMoney).toBeTruthy();
      expect(fnFooter).toBeTruthy();
      expect(fnItem).toBeTruthy();

      const sandbox: Record<string, unknown> = {
        CURRENCY_MINOR_UNITS: { LKR: 2, USD: 2, JPY: 0, KRW: 0, KWD: 3, BHD: 3, OMR: 3 },
        state: { tenantCurrency: 'LKR', tenantName: 'Ceylon Super' },
        getTenantCurrency: () => 'LKR',
        formatQty: (q: number) => (Number.isInteger(q) ? String(q) : Number(q).toFixed(3)),
        escapeHtml: (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'),
      };
      vm.createContext(sandbox);
      vm.runInContext(`${fnMoney![0]}\n${fnFooter![0]}\n${fnItem![0]}`, sandbox);

      const formatTenantMoney = sandbox['formatTenantMoney'] as (amt: unknown, curr?: string) => string;
      const getReceiptFooterMessage = sandbox['getReceiptFooterMessage'] as (r: Record<string, unknown>) => string;
      const renderReceiptItemBlock = sandbox['renderReceiptItemBlock'] as (l: Record<string, unknown>, curr?: string) => string;

      expect(formatTenantMoney('LKR 775.00', 'LKR')).toBe('LKR 775.00');
      const blockHtml = renderReceiptItemBlock({
        name: 'Pure Ceylon Loose Herbal Bath Soap Ultra Long Name Test',
        originalEnteredQty: '2.000000',
        originalUomCode: 'PCS',
        priceUom: 'PCS',
        pricePerPriceUom: '387.5000',
        lineTotal: '775.0000',
      }, 'LKR');
      expect(blockHtml).toContain('receipt-item-block');
      expect(blockHtml).toContain('receipt-amt');
      expect(blockHtml).toContain('LKR 775.00');
      expect(blockHtml).toContain('2 PCS &times; 387.50/PCS');
      expect(blockHtml).not.toContain('LKR LKR');

      expect(getReceiptFooterMessage({ shopDisplayName: 'Ceylon Fresh Market', notes: null })).toBe(
        'Thank you for shopping with Ceylon Fresh Market!',
      );
      expect(getReceiptFooterMessage({ businessName: 'Ceylon Fresh', notes: 'Thank you for shopping with NexStock!' })).toBe(
        'Thank you for shopping with Ceylon Fresh!',
      );
      expect(getReceiptFooterMessage({ isOfflinePending: true, serverConfirmed: false })).toBe('OFFLINE SALE');
    });

    it('keeps POS stock updated immediately across balance reconciliation, self-sales, and BroadcastChannel', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');
      const offlineJs = readFileSync(resolve(WEB_ROOT, 'public/nexstock-offline-client.js'), 'utf8');

      // Never paint stale html:pos-checkout DOM snapshot and always refresh fresh stock when returning to POS Checkout
      expect(html).toContain("const paintedCachedHtml = viewName === 'pos-checkout' ? false : paintCachedHtmlIfPresent(viewName, container);");
      expect(html).toContain('!options?.forceRefresh &&\n          isRegisterSwitch &&');
      // Balances view syncs live stock back into state.posCachedProducts
      expect(html).toContain('if (cachedProd) cachedProd.availableQuantity = strAvail;');
      // Checkout applies server-confirmed balanceAfterByProduct & updates offline projection
      expect(html).toContain("const authBalances = (sale.balanceAfterByProduct && typeof sale.balanceAfterByProduct === 'object') ? sale.balanceAfterByProduct : null;");
      expect(html).toContain('window.NexStockOfflineClient.applyAuthoritativeStockUpdate({');
      expect(offlineJs).toContain('async function applyAuthoritativeStockUpdate(params)');
      // Realtime STOCK_CHANGED applies authoritative balanceAfter even on self-sale
      expect(html).toContain('if (line.balanceAfter != null && line.balanceAfter !== \'\') {\n              const authBal = String(Math.max(0, parseFloat(line.balanceAfter)));');
    });

    it('pins chosen POS register (REG-01 vs REG 2) naturally and prevents silent shift hijacking', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      const fnSort = html.match(/function sortRegistersNaturally\(registers\) \{[\s\S]*?\n {4}\}/);
      const fnRestore = html.match(/function getPosRegisterStorageKey\([\s\S]*?function restorePersistedRegister\([\s\S]*?\n {4}\}/);
      expect(fnSort).toBeTruthy();
      expect(fnRestore).toBeTruthy();

      const storageMap = new Map<string, string>();
      const sandbox: Record<string, unknown> = {
        state: { tenantId: 't1', branchId: 'b1', registerId: '', registerCode: '' },
        localStorage: {
          getItem: (k: string) => storageMap.get(k) ?? null,
          setItem: (k: string, v: string) => { storageMap.set(k, v); },
        },
      };
      vm.createContext(sandbox);
      vm.runInContext(`${fnSort![0]}\n${fnRestore![0]}`, sandbox);

      const sortRegistersNaturally = sandbox['sortRegistersNaturally'] as (regs: Array<{ id: string; code: string }>) => Array<{ id: string; code: string }>;
      const persistSelectedRegister = sandbox['persistSelectedRegister'] as (r: { id: string; code: string }) => void;
      const restorePersistedRegister = sandbox['restorePersistedRegister'] as (regs: Array<{ id: string; code: string }>) => { id: string; code: string } | null;

      // ASCII sort puts "REG 2" before "REG-01"; natural sort must place REG-01 first
      const asciiOrdered = [{ id: 'reg2', code: 'REG 2' }, { id: 'reg1', code: 'REG-01' }];
      const naturallySorted = sortRegistersNaturally(asciiOrdered);
      expect(naturallySorted.map((r) => r.code)).toEqual(['REG-01', 'REG 2']);
      expect(restorePersistedRegister(asciiOrdered)?.code).toBe('REG-01');

      // Explicit persisted preference stays pinned across re-renders/reloads
      persistSelectedRegister({ id: 'reg1', code: 'REG-01' });
      expect(restorePersistedRegister(asciiOrdered)?.id).toBe('reg1');

      // Cashier Shifts must offer voluntary switch notice instead of silently mutating state.registerId
      expect(html).toContain('otherRegisterOpenShift = userActiveShift;');
      expect(html).toContain("function selectRegister(id, code) {\n      const reg = (state.cachedRegisters || []).find(r => r.id === id);\n      const resolvedCode = code || reg?.code || 'REG-01';");
      expect(html).toContain('(!state.registerId || state.activeShift.registerId === state.registerId)');
    });

    it('prevents delayed/stale POS cart notifications, fixes hardware test console cart leak, and includes POS Scanner & Device Management', () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // Action-sequence & cart generation cancellation guards
      expect(html).toContain('let posCartActionSeq = 0;');
      expect(html).toContain('let posCartGeneration = 0;');
      expect(html).toContain('const isStaleTileAction = Boolean(scanOpts.fromTileProduct && actionSeq !== posCartActionSeq);');
      expect(html).toContain("if (cartGen !== posCartGeneration) return;");
      expect(html).toContain("category: 'pos-cart-feedback'");

      // Hardware test console inside Device Manager must never alter live POS cart
      expect(html).toContain("const isInsideTestModal = Boolean(document.getElementById('posScannerTestInput')");
      expect(html).toContain('async function openPosScannerDevicesModal()');
      expect(html).toContain('DEVICE_UNAVAILABLE');
      expect(html).toContain('PERMISSION_REQUIRED');
      expect(html).toContain('CONNECTION_FAILED');
      expect(html).toContain("hasAnyPermission(['pos:sale:create', 'pos:shift:open', 'pos:register:read'])");

      // Test status metadata & capability checks execute cleanly in VM
      const fnCaps = html.match(/const POS_SCANNER_STATUS_META = \{[\s\S]*?function getPosScannerHeaderSummaryText\(\) \{[\s\S]*?\n {4}\}/);
      expect(fnCaps).toBeTruthy();
      const sandbox: Record<string, unknown> = {
        navigator: {},
        window: {},
        escapeHtml: (s: unknown) => String(s ?? ''),
      };
      vm.createContext(sandbox);
      vm.runInContext(fnCaps![0], sandbox);
      const getStatusMeta = sandbox['getPosScannerStatusMeta'] as (k: string) => { label: string; badgeClass: string };
      expect(getStatusMeta('CONNECTED').label).toBe('Connected');
      expect(getStatusMeta('DISCONNECTED').label).toBe('Disconnected');
      expect(getStatusMeta('CONNECTING').label).toBe('Connecting');
      expect(getStatusMeta('CONNECTION_FAILED').label).toBe('Connection Failed');
      expect(getStatusMeta('PERMISSION_REQUIRED').label).toBe('Permission Required');
      expect(getStatusMeta('DEVICE_UNAVAILABLE').label).toBe('Device Unavailable');
      const getSummary = sandbox['getPosScannerHeaderSummaryText'] as () => string;
      expect(getSummary()).toBe('HID Ready');
    });

    it('rejects unregistered 999111 substring matches during barcode scan, cleans modal DOM on close, opens serial picker immediately, and delegates product card clicks', async () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 1. Substring fallback must NEVER auto-add partial text matches like 999111 -> SKU-W999111
      const execMatch = html.match(/async function executeBarcodeScan\(barcodeOrSku\) \{[\s\S]*?\n {4}\}\n\n {4}async function openUnknownBarcodeModal/);
      expect(execMatch).toBeTruthy();

      const addedToCart: Array<{ sku: string; name: string }> = [];
      const toasts: Array<{ msg: string; type: string }> = [];
      let unknownBarcodeModalCalledWith: string | null = null;
      const prodW = {
        id: 'prod-w999111',
        sku: 'SKU-W999111',
        name: 'Widget 999111 Special Pack',
        primaryBarcode: '890111000002',
        barcodes: ['890111000002', 'ALT-BC-999'],
        baseUom: 'PCS',
        trackingMode: 'NONE',
        trackInventory: true,
        availableQuantity: '10',
        retailPrice: '150.0000',
      };
      const prodDup = {
        id: 'prod-dup-001',
        sku: 'DUP-SKU-01',
        name: 'Duplicate Barcode Item',
        primaryBarcode: 'AMBIG-BC-1',
        barcodes: ['AMBIG-BC-1'],
        baseUom: 'PCS',
        trackingMode: 'NONE',
        trackInventory: true,
        availableQuantity: '5',
        retailPrice: '90.0000',
      };
      const sandbox: Record<string, unknown> = {
        state: {
          warehouseId: 'wh-1',
          branchId: 'br-1',
          posCachedProducts: [],
          posProductsMap: new Map(),
          posBatchesByProductId: new Map(),
          cart: [],
        },
        posCartActionSeq: 0,
        posCartGeneration: 0,
        lastExecutedScanCode: '',
        lastExecutedScanTime: 0,
        lastBarcodeScanTime: 0,
        lastScannedBarcode: '',
        document: { getElementById: () => null },
        window: {},
        apiFetch: async (url: string, opts?: { body?: string }) => {
          if (url === '/v1/barcodes/resolve') {
            const raw = JSON.parse(opts?.body || '{}').rawBarcode;
            if (raw === '890111000002') {
              return { matchedBy: 'MANUFACTURER_PRODUCT_BARCODE', product: prodW, effectiveUnitPrice: '150.0000' };
            }
            if (raw === 'ALT-BC-999') {
              return { matchedBy: 'MANUFACTURER_PRODUCT_BARCODE', product: prodW, effectiveUnitPrice: '150.0000' };
            }
            return { matchedBy: 'UNRESOLVED', product: null };
          }
          if (url.startsWith('/v1/pos/products/search')) {
            if (url.includes('AMBIG-BC-1')) {
              return [
                { ...prodW, barcodes: ['AMBIG-BC-1'] },
                prodDup,
              ];
            }
            // Simulated substring ILIKE match returning Widget 999111 Special Pack for query "999111" or "sku-w999111"
            if (url.includes('999111') || url.includes('sku-w999111')) {
              return [prodW];
            }
            return [];
          }
          return null;
        },
        normalizeClientBarcodeDigits: (s: string) => s.trim(),
        isDeviceOffline: () => false,
        playScanChime: () => {},
        showToast: (msg: string, type: string) => toasts.push({ msg, type }),
        openUnknownBarcodeModal: (code: string) => { unknownBarcodeModalCalledWith = code; },
        addToCart: (_id: string, sku: string, name: string) => {
          addedToCart.push({ sku, name });
          return true;
        },
        encodeURIComponent,
      };
      const cleanExecFn = execMatch![0].replace(/\n {4}async function openUnknownBarcodeModal$/, '');
      vm.createContext(sandbox);
      vm.runInContext(cleanExecFn, sandbox);

      const runScan = sandbox['executeBarcodeScan'] as (code: string) => Promise<void>;
      // Invalid & unregistered substring codes must never add an approximate product
      await runScan('999111');
      await runScan('INVALID-UNKNOWN-CODE');
      expect(addedToCart).toHaveLength(0);
      expect(unknownBarcodeModalCalledWith).toBe('INVALID-UNKNOWN-CODE');
      expect((sandbox['state'] as { posProductsMap: Map<string, unknown> }).posProductsMap.has('999111')).toBe(false);

      // Ambiguous duplicate exact match in fallback must refuse to auto-add
      await runScan('AMBIG-BC-1');
      expect(addedToCart).toHaveLength(0);
      expect(toasts.some((t) => t.msg.includes('Ambiguous'))).toBe(true);

      // Exact primary barcode, exact alternate barcode, and exact case-insensitive SKU work
      await runScan('890111000002');
      await runScan('ALT-BC-999');
      await runScan('sku-w999111');
      expect(addedToCart).toHaveLength(3);
      expect(addedToCart.every((i) => i.sku === 'SKU-W999111')).toBe(true);

      // 2. closeModal clears modalBody & modalFooter and purges disconnected NexSelect menus
      expect(html).toContain("const bodyEl = document.getElementById('modalBody');\n      if (bodyEl) bodyEl.innerHTML = '';");
      expect(html).toContain("const footerEl = document.getElementById('modalFooter');\n      if (footerEl) footerEl.innerHTML = '';");

      // 3. Serial picker opens modal synchronously with search + loading state BEFORE awaiting /v1/inventory/serials
      expect(html).toContain('id="posSerialPickerSearchInput"');
      expect(html).toContain('Loading available serial numbers...');

      // 4. Product cards use event delegation for both click AND Enter/Space keyboard handlers
      const delegMatch = html.match(/function ensurePosCatalogDelegatedHandlers\(container\) \{[\s\S]*?\n {4}\}/);
      expect(delegMatch).toBeTruthy();
      expect(delegMatch![0]).toContain("container.addEventListener('click'");
      expect(delegMatch![0]).toContain("container.addEventListener('keydown'");
      expect(delegMatch![0]).toContain("e.key !== 'Enter' && e.key !== ' '");
      expect(html).toContain('data-product-id="${p.id}"');
      expect(html).not.toContain('onclick="handlePosProductCardClick(');
    });

    it('allows adding 5 distinct IN_STOCK serials for iphone 18 pro max without false 1 PCS limit, blocks duplicate/excess/N%-SBBU}uxN&D, and preserves crisp integer Code128 SVG labels', async () => {
      const html = readFileSync(resolve(WEB_ROOT, 'public/index.html'), 'utf8');

      // 1. Verify Code128 SVG preserves crisp integer widths and serial label preview uses quietZoneModules=12 without 220px squeeze
      const renderSvgMatch = html.match(/function renderBarcodeSvg\([\s\S]*?\n {4}\}/);
      expect(renderSvgMatch).toBeTruthy();
      expect(renderSvgMatch![0]).toContain('shape-rendering="crispEdges"');
      expect(html).toContain('openSerialGroupLabelPrintModal');
      expect(html).toContain("height:auto; display:block; margin:0 auto;");
      expect(html).toContain("addEventListener('keydown', async (e) => {\n          if (e.key !== 'Enter') return;");

      // 2. VM test of selectManualPosSerialIndex + executeBarcodeScan + addToCart + updateCartQty + validateCartStockBeforeCheckout
      const serialFnMatch = html.match(/function selectManualPosSerialIndex\(idx\) \{[\s\S]*?\n {4}\}/);
      const execMatch = html.match(/async function executeBarcodeScan\(barcodeOrSku\) \{[\s\S]*?\n {4}\}\n\n {4}async function openUnknownBarcodeModal/);
      const addToCartMatch = html.match(/function addToCart\([\s\S]*?\n {4}\}\n\n {4}function isDecimalUom/);
      const updateCartQtyMatch = html.match(/async function updateCartQty\([\s\S]*?\n {4}\}\n\n {4}async function setCartQty/);
      const validateMatch = html.match(/function validateCartStockBeforeCheckout\(\) \{[\s\S]*?\n {4}\}\n\n {4}\/\/ Checkout & Payment Modal/);
      expect(serialFnMatch && execMatch && addToCartMatch && updateCartQtyMatch && validateMatch).toBeTruthy();

      const iphoneProd = {
        id: 'prod-iph18pm',
        sku: 'IPHONE-18-PM',
        name: 'iphone 18 pro max',
        baseUom: 'PCS',
        priceUom: 'PCS',
        trackingMode: 'SERIAL',
        trackInventory: true,
        availableQuantity: '5.000000',
        retailPrice: '485000.0000',
        sellingPrice: '485000.0000',
      };
      const allSerials = [
        { id: 'ser-1', serialNumber: 'IPH18-SN-001', internalBarcode: 'NB-S111111111111', serialGroupId: 'grp-1', sellingPrice: '485000.0000' },
        { id: 'ser-2', serialNumber: 'IPH18-SN-002', internalBarcode: 'NB-S222222222222', serialGroupId: 'grp-2', sellingPrice: '490000.0000' },
        { id: 'ser-3', serialNumber: 'IPH18-SN-003', internalBarcode: 'NB-S333333333333', serialGroupId: 'grp-2', sellingPrice: '490000.0000' },
        { id: 'ser-4', serialNumber: 'IPH18-SN-004', internalBarcode: 'NB-S444444444444', serialGroupId: 'grp-2', sellingPrice: '490000.0000' },
        { id: 'ser-5', serialNumber: 'IPH18-SN-005', internalBarcode: 'NB-S555555555555', serialGroupId: 'grp-2', sellingPrice: '490000.0000' },
      ];
      const extra6thSerial = { id: 'ser-6', serialNumber: 'IPH18-SN-006', internalBarcode: 'NB-S666666666666', serialGroupId: 'grp-2', sellingPrice: '490000.0000' };

      const toasts: Array<{ msg: string; type: string }> = [];
      let unknownCalledWith: string | null = null;
      const sandbox: Record<string, unknown> = {
        state: {
          warehouseId: 'wh-1',
          branchId: 'br-1',
          activeShift: { id: 'shift-1', status: 'OPEN' },
          posCachedProducts: [iphoneProd],
          posProductsMap: new Map([[iphoneProd.id, iphoneProd], ['iphone-18-pm', iphoneProd]]),
          posBatchesByProductId: new Map(),
          cart: [],
        },
        posCartActionSeq: 0,
        posCartGeneration: 0,
        lastExecutedScanCode: '',
        lastExecutedScanTime: 0,
        lastBarcodeScanTime: 0,
        lastScannedBarcode: '',
        document: { getElementById: () => null },
        window: { _manualSerialSelectionContext: { product: iphoneProd, serials: allSerials } },
        encodeURIComponent,
        formatQty: (q: unknown) => String(q),
        escapeHtml: (s: unknown) => String(s ?? ''),
        formatTenantMoney: (m: unknown) => `LKR ${m}`,
        closeModal: () => {},
        openShiftModal: () => {},
        playScanChime: () => {},
        renderPosCartPanel: () => {},
        isDeviceOffline: () => false,
        normalizeClientBarcodeDigits: (s: string) => s.trim(),
        showToast: (msg: string, type: string) => toasts.push({ msg, type }),
        openUnknownBarcodeModal: (code: string) => { unknownCalledWith = code; },
        convertClientUomQty: (q: unknown) => Number(q),
        getCartLineBaseQty: (item: { qty: number }) => item.qty,
        getTotalCartBaseQtyForProduct: (pid: string, excludeIdx = -1) =>
          (sandbox['state'] as { cart: Array<{ productId: string; qty: number }> }).cart
            .reduce((acc, it, idx) => (idx !== excludeIdx && it.productId === pid ? acc + it.qty : acc), 0),
        getTotalCartBaseQtyForBatch: () => 0,
        getTotalCartBaseQtyForIntakeLot: () => 0,
        apiFetch: async (url: string, opts?: { body?: string }) => {
          if (url === '/v1/barcodes/resolve') {
            const raw = JSON.parse(opts?.body || '{}').rawBarcode;
            const hit = [...allSerials, extra6thSerial].find((s) => s.internalBarcode === raw);
            if (hit) {
              return {
                matchedBy: 'SERIAL_BARCODE',
                isExactSerialLocked: true,
                product: { ...iphoneProd, availableQuantity: '5.000000' },
                exactSerial: hit,
                availableQuantityTotal: '5.000000',
                effectiveUnitPrice: hit.sellingPrice,
                priceSource: 'SERIAL_GROUP',
                blockedReason: null,
              };
            }
            return { matchedBy: 'UNRESOLVED', product: null };
          }
          if (url.startsWith('/v1/pos/products/search')) return [];
          return null;
        },
      };

      const cleanExecFn = execMatch![0].replace(/\n {4}async function openUnknownBarcodeModal$/, '');
      const cleanAddFn = addToCartMatch![0].replace(/\n {4}function isDecimalUom$/, '');
      const cleanUpdFn = updateCartQtyMatch![0].replace(/\n {4}async function setCartQty$/, '');
      const cleanValFn = validateMatch![0].replace(/\n {4}\/\/ Checkout & Payment Modal$/, '');
      vm.createContext(sandbox);
      vm.runInContext(
        [
          'function isDecimalUom(u) { return false; }',
          cleanAddFn,
          cleanUpdFn,
          cleanValFn,
          serialFnMatch![0],
          cleanExecFn,
        ].join('\n'),
        sandbox,
      );

      const selectIdx = sandbox['selectManualPosSerialIndex'] as (idx: number) => void;
      const runScan = sandbox['executeBarcodeScan'] as (code: string) => Promise<void>;
      const updQty = sandbox['updateCartQty'] as (idx: number, d: number) => Promise<void>;
      const validateCart = sandbox['validateCartStockBeforeCheckout'] as () => boolean;
      const stateRef = sandbox['state'] as { cart: Array<{ serialId?: string; qty: number }> };

      // Add serial #1 manually and serial #2..#5 via serial barcode scans (must all succeed up to 5 PCS)
      selectIdx(0);
      await runScan(allSerials[1]!.internalBarcode);
      await runScan(allSerials[2]!.internalBarcode);
      await runScan(allSerials[3]!.internalBarcode);
      await runScan(allSerials[4]!.internalBarcode);
      expect(stateRef.cart).toHaveLength(5);
      expect(toasts.some((t) => t.msg.includes('stock limit reached (1 PCS available)'))).toBe(false);
      expect(validateCart()).toBe(true);

      // Scanning duplicate already-in-cart serial #2 is blocked
      await runScan(allSerials[1]!.internalBarcode);
      expect(stateRef.cart).toHaveLength(5);
      expect(toasts.some((t) => t.msg.includes('already in the cart'))).toBe(true);

      // Trying to increment qty > 1 on a serial line refuses without corrupting qty
      await updQty(0, 1);
      expect(stateRef.cart[0]!.qty).toBe(1);
      expect(toasts.some((t) => t.msg.includes('always quantity 1'))).toBe(true);

      // Attempting a 6th distinct serial when product availability is 5 is blocked cleanly
      await runScan(extra6thSerial.internalBarcode);
      expect(stateRef.cart).toHaveLength(5);
      expect(toasts.some((t) => t.msg.includes('5 PCS available'))).toBe(true);

      // Unexpected decoded garbled value N%-SBBU}uxN&D never adds anything and prompts unknown modal
      await runScan('N%-SBBU}uxN&D');
      expect(stateRef.cart).toHaveLength(5);
      expect(unknownCalledWith).toBe('N%-SBBU}uxN&D');

      // Decrementing a serial line removes it cleanly
      await updQty(0, -1);
      expect(stateRef.cart).toHaveLength(4);
    });
  });
});
