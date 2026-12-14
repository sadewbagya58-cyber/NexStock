import { readFileSync } from 'node:fs';
import http from 'node:http';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { describe, expect, it } from 'vitest';
import { ALL_SPA_VIEW_IDS } from '../src/index.js';
import { createWebServer } from '../dist/src/server.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);
const WEB_ROOT = resolve(__dirname, '..');
const INDEX_HTML_PATH = resolve(WEB_ROOT, 'public/index.html');

describe('@nexstock/web — Official Desktop Download Navigation & /download Page', () => {
  const html = readFileSync(INDEX_HTML_PATH, 'utf8');

  it('registers download in ALL_SPA_VIEW_IDS, VALID_VIEWS, PUBLIC_DOWNLOAD_VIEWS, AUTH_VIEWS, and renderView switch', () => {
    expect(ALL_SPA_VIEW_IDS).toContain('download');
    expect(html).toContain("'download',");
    expect(html).toContain("const PUBLIC_DOWNLOAD_VIEWS = ['download'];");
    expect(html).toContain("case 'download': renderDownloadView(); break;");
  });

  it('positions the Download button immediately after Pricing and before Sign In with /download href and download icon', () => {
    const welcomeNavStart = html.indexOf("} else if (viewName === 'welcome') {");
    const welcomeNavEnd = html.indexOf('} else {', welcomeNavStart + 10);
    expect(welcomeNavStart).toBeGreaterThan(-1);
    expect(welcomeNavEnd).toBeGreaterThan(welcomeNavStart);

    const welcomeNavSlice = html.slice(welcomeNavStart, welcomeNavEnd);
    const pricingIdx = welcomeNavSlice.indexOf("scrollLandingTo('landingPricingSection')");
    const downloadIdx = welcomeNavSlice.indexOf('id="btnLandingDownload"');
    const signInIdx = welcomeNavSlice.indexOf('id="btnLandingSignIn"');

    expect(pricingIdx).toBeGreaterThan(-1);
    expect(downloadIdx).toBeGreaterThan(pricingIdx);
    expect(signInIdx).toBeGreaterThan(downloadIdx);

    expect(welcomeNavSlice).toContain('href="/download"');
    expect(welcomeNavSlice).toContain('class="btn btn-download btn-sm"');
    expect(welcomeNavSlice).toContain('<svg');
    expect(welcomeNavSlice).toContain('<span>Download</span>');
  });

  it('resolves /download, /download/, and #download via getRouteFromLocation', () => {
    const validStart = html.indexOf('const VALID_VIEWS = [');
    const routeEnd = html.indexOf('// State Store', validStart);
    expect(validStart).toBeGreaterThan(-1);
    expect(routeEnd).toBeGreaterThan(validStart);
    const routeSlice = html.slice(validStart, routeEnd);

    const makeLocationSandbox = (pathname: string, hash = '') => {
      const sandbox: Record<string, unknown> & {
        getRouteFromLocation?: () => string | null;
      } = {
        window: {
          location: { pathname, hash },
        },
      };
      vm.runInNewContext(routeSlice, sandbox);
      return sandbox.getRouteFromLocation?.() ?? null;
    };

    expect(makeLocationSandbox('/download')).toBe('download');
    expect(makeLocationSandbox('/download/')).toBe('download');
    expect(makeLocationSandbox('/', '#download')).toBe('download');
    expect(makeLocationSandbox('/')).toBeNull();
  });

  it('renders NexStock Desktop for Windows 10/11 64-bit with a verified Preparing Download state and no fabricated GitHub Release URL', () => {
    // Ensure no hardcoded fake GitHub release download URL exists anywhere in index.html
    expect(html).not.toMatch(/https:\/\/github\.com\/[^\s"'`]+\/releases\/download\//i);
    expect(html).toContain('installerUrl: null');

    const dlStart = html.indexOf('const NEXSTOCK_DESKTOP_RELEASE = {');
    const dlEnd = html.indexOf('function renderLoginView()', dlStart);
    expect(dlStart).toBeGreaterThan(-1);
    expect(dlEnd).toBeGreaterThan(dlStart);
    const dlSlice = html.slice(dlStart, dlEnd);

    const mainContainer = { innerHTML: '' };
    const sandbox: Record<string, unknown> & {
      renderDownloadView?: () => void;
    } = {
      document: {
        getElementById: (id: string) => (id === 'mainContainer' ? mainContainer : null),
      },
      state: { token: '', tenantId: '' },
      escapeHtml: (v: unknown) => String(v ?? ''),
    };
    vm.runInNewContext(dlSlice, sandbox);
    sandbox.renderDownloadView?.();

    expect(mainContainer.innerHTML).toContain('Windows 10 / 11 (64-bit)');
    expect(mainContainer.innerHTML).toContain('Windows 10 &amp; 11');
    expect(mainContainer.innerHTML).toContain('Preparing Download');
    expect(mainContainer.innerHTML).toContain('Coming Soon');
    expect(mainContainer.innerHTML).toContain('disabled aria-disabled="true"');
    expect(mainContainer.innerHTML).toContain('Embedded Local SQLite');
    expect(mainContainer.innerHTML).toContain('Windows DPAPI Security');
    expect(mainContainer.innerHTML).not.toMatch(/href="https:\/\/github\.com\/[^"]+\/releases/i);
  });

  it('keeps Download button styled for light/dark themes and responsive desktop/mobile viewports', () => {
    expect(html).toContain('.btn-download {');
    expect(html).toContain('[data-theme="dark"] .btn-download {');
    expect(html).toContain('#btnLandingDownload, #btnLandingSignIn, #btnLandingGetStarted');
    expect(html).toContain('.download-status-card');
  });

  it('serves index.html for /download in both vercel.json rewrites and createWebServer()', async () => {
    const vercelConfig = JSON.parse(readFileSync(resolve(WEB_ROOT, 'vercel.json'), 'utf8')) as {
      rewrites: Array<{ source: string; destination: string }>;
    };
    const spaRewrite = vercelConfig.rewrites.find((r) => r.destination === '/');
    expect(spaRewrite).toBeDefined();
    expect(new RegExp(`^${spaRewrite!.source}$`).test('/download')).toBe(true);
    expect(new RegExp(`^${spaRewrite!.source}$`).test('/download/')).toBe(true);
    expect(new RegExp(`^${spaRewrite!.source}$`).test('/legal')).toBe(true);
    expect(new RegExp(`^${spaRewrite!.source}$`).test('/v1/health/live')).toBe(false);

    const server = createWebServer();
    await new Promise<void>((resolveListen) => server.listen(0, '127.0.0.1', resolveListen));
    try {
      const addr = server.address();
      if (!addr || typeof addr === 'string') throw new Error('Expected numeric server address');
      const res = await new Promise<{ statusCode: number | undefined; contentType: string | undefined; body: string }>(
        (resolveReq, rejectReq) => {
          const req = http.get(
            { hostname: '127.0.0.1', port: addr.port, path: '/download' },
            (resp) => {
              let data = '';
              resp.setEncoding('utf8');
              resp.on('data', (chunk) => {
                data += chunk;
              });
              resp.on('end', () => {
                resolveReq({
                  statusCode: resp.statusCode,
                  contentType: resp.headers['content-type'],
                  body: data,
                });
              });
            },
          );
          req.on('error', rejectReq);
        },
      );
      expect(res.statusCode).toBe(200);
      expect(res.contentType).toContain('text/html');
      expect(res.body).toContain('renderDownloadView');
    } finally {
      await new Promise<void>((resolveClose) => server.close(() => resolveClose()));
    }
  });
});
