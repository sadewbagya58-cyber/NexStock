import { type KeyObject, generateKeyPairSync, sign } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  DEFAULT_SUPABASE_JWT_ISSUER,
  StaticJwksProvider,
  type SupabaseJwk,
  buildApp,
  generateUuidV7,
} from '../src/index.js';
import {
  createTestPostgresHarness,
  type TestPostgresHarness,
} from './helpers/pglite-kysely.js';

interface TestEs256KeyMaterial {
  readonly kid: string;
  readonly privateKey: KeyObject;
  readonly publicJwk: SupabaseJwk;
}

type AppInstance = Awaited<ReturnType<typeof buildApp>>;

function createTestEs256KeyMaterial(kid: string): TestEs256KeyMaterial {
  const { publicKey, privateKey } = generateKeyPairSync('ec', {
    namedCurve: 'P-256',
  });
  const exported = publicKey.export({ format: 'jwk' });
  return {
    kid,
    privateKey,
    publicJwk: {
      ...exported,
      kty: 'EC',
      crv: 'P-256',
      alg: 'ES256',
      use: 'sig',
      kid,
    },
  };
}

function signEs256Jwt(
  keyMaterial: TestEs256KeyMaterial,
  payload: Record<string, unknown>,
): string {
  const header = {
    alg: 'ES256',
    typ: 'JWT',
    kid: keyMaterial.kid,
  };
  const headerB64 = Buffer.from(JSON.stringify(header), 'utf-8').toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf-8');
  const signature = sign('sha256', signingInput, {
    key: keyMaterial.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${headerB64}.${payloadB64}.${signature.toString('base64url')}`;
}

describe('Reliability & Performance Fixes — Branch-Scoped SQL Queries & Auth Refresh Resilience', () => {
  let harness: TestPostgresHarness;
  let app: AppInstance;

  const OWNER_USER_ID = generateUuidV7();
  const primaryKey = createTestEs256KeyMaterial('test-key-reliability');
  const jwksProvider = new StaticJwksProvider({
    keys: [primaryKey.publicJwk],
  });
  const nowSeconds = Math.floor(Date.now() / 1000);

  function issueOwnerToken(): string {
    return signEs256Jwt(primaryKey, {
      iss: DEFAULT_SUPABASE_JWT_ISSUER,
      aud: DEFAULT_SUPABASE_JWT_AUDIENCE,
      sub: OWNER_USER_ID,
      email: 'owner@reliability.test',
      iat: nowSeconds - 60,
      nbf: nowSeconds - 60,
      exp: nowSeconds + 3600,
    });
  }

  let ownerToken: string;
  let tenantId: string;
  let mainBranchId: string;
  let secondBranchId: string;
  let mainWarehouseId: string;
  const productIds: string[] = [];

  beforeAll(async () => {
    harness = await createTestPostgresHarness();
    app = await buildApp({
      db: harness.db,
      jwksProvider,
    });

    ownerToken = issueOwnerToken();
    tenantId = generateUuidV7();

    const onboardRes = await app.inject({
      method: 'POST',
      url: '/v1/org/tenants/onboard',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        slug: 'reliability-qa-mart',
        legalName: 'Reliability QA Mart Ltd',
        baseCurrency: 'LKR',
        defaultLocale: 'en-US',
        defaultTimezone: 'Asia/Colombo',
        countryCode: 'LK',
        ownerEmail: 'owner@reliability.test',
        ownerFullName: 'QA Owner',
        planCode: 'GROWTH',
      },
    });
    expect(onboardRes.statusCode).toBe(201);

    const br1Res = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        code: 'HQ-01',
        name: 'HQ Branch',
        timezone: 'Asia/Colombo',
        countryCode: 'LK',
      },
    });
    expect(br1Res.statusCode).toBe(201);
    mainBranchId = br1Res.json().id;

    const wh1Res = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        branchId: mainBranchId,
        code: 'WH-HQ',
        name: 'HQ Warehouse',
        allowNegativeStock: false,
      },
    });
    expect(wh1Res.statusCode).toBe(201);
    mainWarehouseId = wh1Res.json().id;

    // Create a second branch with metadata via API so audit_logs hydration is exercised
    const br2Res = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        name: 'Kandy Outlet',
        code: 'KDY-02',
        timezone: 'Asia/Colombo',
        countryCode: 'LK',
        city: 'Kandy',
        phone: '+94812223344',
      },
    });
    expect(br2Res.statusCode).toBe(201);
    secondBranchId = br2Res.json().id;

    // Seed 3 products on HQ branch with stock so SQL branch-scoping, search & balance limit are tested
    for (let i = 1; i <= 3; i += 1) {
      const prodRes = await app.inject({
        method: 'POST',
        url: '/v1/products',
        headers: {
          authorization: `Bearer ${ownerToken}`,
          'x-tenant-id': tenantId,
          'x-branch-id': mainBranchId,
        },
        payload: {
          sku: `REL-SKU-0${i}`,
          name: `Reliability Item ${i}`,
          productType: 'STANDARD',
          baseUom: 'PCS',
          purchaseCost: '50.0000',
          sellingPrice: '100.0000',
          primaryBarcode: `89010000000${i}`,
          trackInventory: true,
        },
      });
      expect(prodRes.statusCode).toBe(201);
      const pid = prodRes.json().id;
      productIds.push(pid);

      const moveRes = await app.inject({
        method: 'POST',
        url: '/v1/inventory/movements',
        headers: {
          authorization: `Bearer ${ownerToken}`,
          'x-tenant-id': tenantId,
          'x-branch-id': mainBranchId,
          'idempotency-key': generateUuidV7(),
        },
        payload: {
          branchId: mainBranchId,
          warehouseId: mainWarehouseId,
          productId: pid,
          movementType: 'OPENING_STOCK',
          quantity: `${i * 10}.0000`,
          uomCode: 'PCS',
          unitCost: '50.0000',
          referenceType: 'OPENING_BALANCE',
          referenceId: `OB-REL-${i}`,
          reason: 'Initial QA stock',
        },
      });
      expect(moveRes.statusCode).toBe(201);
    }
  });

  afterAll(async () => {
    if (app) await app.close();
    if (harness?.db) await harness.db.destroy();
  });

  it('paginates branch-scoped listProducts in SQL with exact limit and nextCursor without omitting second-branch exclusion', async () => {
    const page1 = await app.inject({
      method: 'GET',
      url: '/v1/products?limit=2&sortBy=createdAt&sortDir=asc',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
        'x-branch-id': mainBranchId,
      },
    });
    expect(page1.statusCode).toBe(200);
    const body1 = page1.json();
    expect(body1.data).toHaveLength(2);
    expect(body1.pageInfo.hasNextPage).toBe(true);
    expect(body1.pageInfo.nextCursor).toBeTruthy();

    const page2 = await app.inject({
      method: 'GET',
      url: `/v1/products?limit=2&sortBy=createdAt&sortDir=asc&cursor=${encodeURIComponent(body1.pageInfo.nextCursor)}`,
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
        'x-branch-id': mainBranchId,
      },
    });
    expect(page2.statusCode).toBe(200);
    const body2 = page2.json();
    expect(body2.data).toHaveLength(1);
    expect(body2.pageInfo.hasNextPage).toBe(false);

    // Search by barcode pushed into SQL works cleanly within branch scope
    const searchRes = await app.inject({
      method: 'GET',
      url: '/v1/products?search=890100000002',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
        'x-branch-id': mainBranchId,
      },
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().data.map((p: { id: string; sku: string }) => p.id)).toEqual([productIds[1]]);
    expect(searchRes.json().data.map((p: { sku: string }) => p.sku)).toEqual(['REL-SKU-02']);

    // HQ-created products must remain scoped away from Kandy branch
    const br2Prods = await app.inject({
      method: 'GET',
      url: '/v1/products?limit=20',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
        'x-branch-id': secondBranchId,
      },
    });
    expect(br2Prods.statusCode).toBe(200);
    expect(br2Prods.json().data).toHaveLength(0);
  });

  it('filters and paginates all-branch inventory balances in SQL cleanly', async () => {
    const resPage1 = await app.inject({
      method: 'GET',
      url: '/v1/inventory/balances?limit=2',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
    });
    expect(resPage1.statusCode).toBe(200);
    const json1 = resPage1.json();
    expect(json1.data).toHaveLength(2);
    expect(json1.pageInfo.hasNextPage).toBe(true);

    const searchBal = await app.inject({
      method: 'GET',
      url: '/v1/inventory/balances?search=890100000003&stockState=OK',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
    });
    expect(searchBal.statusCode).toBe(200);
    const balRows = searchBal.json().data;
    expect(balRows).toHaveLength(1);
    expect(balRows[0].sku).toBe('REL-SKU-03');
  });

  it('hydrates branches accurately using bounded audit log query', async () => {
    const brRes = await app.inject({
      method: 'GET',
      url: '/v1/org/branches?status=ALL',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
    });
    expect(brRes.statusCode).toBe(200);
    const items = brRes.json().items;
    expect(items).toHaveLength(2);
    const kandy = items.find((b: { code: string }) => b.code === 'KDY-02');
    expect(kandy).toBeDefined();
    expect(kandy.city).toBe('Kandy');
    expect(kandy.phone).toBe('+94812223344');
  });

  it('distinguishes upstream 503 outage (503) from genuine 400 invalid_grant (401) on /v1/auth/refresh', async () => {
    const prevAnon = process.env['SUPABASE_ANON_KEY'];
    const prevUrl = process.env['SUPABASE_URL'];
    process.env['SUPABASE_ANON_KEY'] = 'test-anon-key';
    process.env['SUPABASE_URL'] = 'https://auth.example.test';

    const originalFetch = globalThis.fetch;
    try {
      // Upstream 503 must map to 503 (preserving client refresh token)
      globalThis.fetch = vi.fn(async () =>
        new Response(JSON.stringify({ message: 'temporarily unavailable' }), {
          status: 503,
          headers: { 'content-type': 'application/json' },
        }),
      ) as typeof fetch;

      const res503 = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refreshToken: 'valid-refresh-token' },
      });
      expect(res503.statusCode).toBe(503);

      // Upstream 400 invalid_grant must map to 401
      globalThis.fetch = vi.fn(async () =>
        new Response(JSON.stringify({ error: 'invalid_grant' }), {
          status: 400,
          headers: { 'content-type': 'application/json' },
        }),
      ) as typeof fetch;

      const res401 = await app.inject({
        method: 'POST',
        url: '/v1/auth/refresh',
        payload: { refreshToken: 'revoked-refresh-token' },
      });
      expect(res401.statusCode).toBe(401);
    } finally {
      globalThis.fetch = originalFetch;
      if (prevAnon === undefined) delete process.env['SUPABASE_ANON_KEY'];
      else process.env['SUPABASE_ANON_KEY'] = prevAnon;
      if (prevUrl === undefined) delete process.env['SUPABASE_URL'];
      else process.env['SUPABASE_URL'] = prevUrl;
    }
  });
});
