import { generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  DEFAULT_SUPABASE_JWT_ISSUER,
  StaticJwksProvider,
  type SupabaseJwk,
  buildApp,
  generateUuidV7,
} from '../src/index.js';
import { createTestPostgresHarness, type TestPostgresHarness } from './helpers/pglite-kysely.js';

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
  const header = { alg: 'ES256', typ: 'JWT', kid: keyMaterial.kid };
  const headerB64 = Buffer.from(JSON.stringify(header), 'utf-8').toString('base64url');
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf-8').toString('base64url');
  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, 'utf-8');
  const signature = sign('sha256', signingInput, {
    key: keyMaterial.privateKey,
    dsaEncoding: 'ieee-p1363',
  });
  return `${headerB64}.${payloadB64}.${signature.toString('base64url')}`;
}

describe('@nexstock/api — QA 17 Issues Backend Regression Suite', () => {
  let harness: TestPostgresHarness;
  let app: AppInstance;

  const TENANT_ID = '0192e000-0000-7000-8000-000000000001';
  const OWNER_USER_ID = '0192e000-0000-7000-8000-000000000002';

  const primaryKey = createTestEs256KeyMaterial('test-key-qa17');
  const jwksProvider = new StaticJwksProvider({ keys: [primaryKey.publicJwk] });
  const nowSeconds = Math.floor(Date.now() / 1000);

  const ownerToken = signEs256Jwt(primaryKey, {
    iss: DEFAULT_SUPABASE_JWT_ISSUER,
    aud: DEFAULT_SUPABASE_JWT_AUDIENCE,
    sub: OWNER_USER_ID,
    email: 'owner@qa17.example.com',
    iat: nowSeconds - 60,
    nbf: nowSeconds - 60,
    exp: nowSeconds + 3600,
  });

  let branchId: string;
  let warehouseId: string;
  let registerId: string;
  let shiftId: string;
  let supplierId: string;

  beforeAll(async () => {
    harness = await createTestPostgresHarness();
    app = await buildApp({ db: harness.db, jwksProvider });

    const onboard = await app.inject({
      method: 'POST',
      url: '/v1/org/tenants/onboard',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
      },
      payload: {
        slug: 'qa17-store',
        legalName: 'QA17 Enterprise Trading',
        baseCurrency: 'LKR',
        defaultLocale: 'en-US',
        defaultTimezone: 'Asia/Colombo',
        countryCode: 'LK',
        ownerEmail: 'owner@qa17.example.com',
        ownerFullName: 'QA17 Owner',
        planCode: 'SCALE',
      },
    });
    expect(onboard.statusCode).toBe(201);

    const br = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { code: 'BR-01', name: 'Main Branch', timezone: 'Asia/Colombo', countryCode: 'LK' },
    });
    expect(br.statusCode).toBe(201);
    branchId = br.json().id;

    const wh = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { branchId, code: 'WH-01', name: 'Main Warehouse', allowNegativeStock: false },
    });
    expect(wh.statusCode).toBe(201);
    warehouseId = wh.json().id;

    const reg = await app.inject({
      method: 'POST',
      url: '/v1/pos/registers/ensure-default',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { branchId },
    });
    expect([200, 201]).toContain(reg.statusCode);
    registerId = reg.json().id;

    const shift = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { registerId, openingCashFloat: '1000.0000' },
    });
    expect(shift.statusCode).toBe(201);
    shiftId = shift.json().id;

    const sup = await app.inject({
      method: 'POST',
      url: '/v1/suppliers',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { code: 'SUP-QA17', name: 'QA17 Supplier' },
    });
    expect(sup.statusCode).toBe(201);
    supplierId = sup.json().id;
  }, 30000);

  afterAll(async () => {
    await app.close();
    await harness.db.destroy();
  });

  it('publishes PRODUCT_CHANGED realtime events on product create, update, archive & restore (Issue 03)', async () => {
    const prodRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        sku: 'SOAP-BAR-01',
        name: 'Luxury Bath Soap',
        baseUom: 'PCS',
        purchaseUom: 'BOX',
        purchaseCost: '150.0000',
        sellingPrice: '250.0000',
        trackInventory: true,
        trackingMode: 'BATCH',
        primaryBarcode: '8901234567890',
      },
    });
    expect(prodRes.statusCode).toBe(201);
    const prod = prodRes.json();

    const updRes = await app.inject({
      method: 'PATCH',
      url: `/v1/products/${prod.id}`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { name: 'Luxury Bath Soap Pro' },
    });
    expect(updRes.statusCode).toBe(200);

    const archRes = await app.inject({
      method: 'POST',
      url: `/v1/products/${prod.id}/archive`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {},
    });
    expect(archRes.statusCode).toBe(200);

    const restRes = await app.inject({
      method: 'POST',
      url: `/v1/products/${prod.id}/restore`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {},
    });
    expect(restRes.statusCode).toBe(200);

    const pollRes = await app.inject({
      method: 'GET',
      url: `/v1/realtime/poll?tenantId=${encodeURIComponent(TENANT_ID)}`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(pollRes.statusCode).toBe(200);
    const events = (pollRes.json().events || []) as Array<{
      eventType?: string;
      data?: { productId?: string; action?: string };
    }>;
    const actions = events
      .filter((e) => e.eventType === 'PRODUCT_CHANGED' && e.data?.productId === prod.id)
      .map((e) => e.data?.action);
    expect(actions).toEqual(expect.arrayContaining(['CREATED', 'UPDATED', 'ARCHIVED', 'RESTORED']));
  });

  it('resolves purchaseUom & purchaseCost plus GS1 lot/expiry on zero-stock barcode scan, posts idempotent GRN, and rejects already-received PO cleanly (Issues 04, 05 & 12)', async () => {
    const prodRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        sku: 'MILK-1L-01',
        name: 'Fresh Milk 1L',
        baseUom: 'PCS',
        purchaseUom: 'PCS',
        purchaseCost: '310.0000',
        sellingPrice: '390.0000',
        trackInventory: true,
        trackingMode: 'BATCH',
        primaryBarcode: '04901234567894',
      },
    });
    expect(prodRes.statusCode).toBe(201);
    const prod = prodRes.json();

    // Issue 04: GS1-128 scan returns product with purchaseCost/purchaseUom + gs1Parsed even before stock arrives
    const gs1Res = await app.inject({
      method: 'POST',
      url: '/v1/barcodes/resolve',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        rawBarcode: '(01)04901234567894(10)LOT2026A(17)271231',
        branchId,
        warehouseId,
      },
    });
    expect(gs1Res.statusCode).toBe(200);
    const gs1Body = gs1Res.json();
    expect(gs1Body.product?.id).toBe(prod.id);
    expect(gs1Body.product?.purchaseUom).toBe('PCS');
    expect(gs1Body.product?.purchaseCost).toBe('310.0000');
    expect(gs1Body.gs1Parsed?.isGs1).toBe(true);
    expect(gs1Body.gs1Parsed?.batchNumber).toBe('LOT2026A');
    expect(gs1Body.gs1Parsed?.expiryDate).toBe('2027-12-31');

    // Issue 05: PO -> Approved -> Idempotent GRN -> Retry Replay -> Different Key gets PUR_ORDER_NOT_RECEIVABLE
    const poRes = await app.inject({
      method: 'POST',
      url: '/v1/purchase-orders',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        supplierId,
        branchId,
        warehouseId,
        approveImmediately: true,
        lines: [{ productId: prod.id, orderedUom: 'PCS', orderedQty: '2.000000', unitCost: '310.0000' }],
      },
    });
    expect(poRes.statusCode).toBe(201);
    const po = poRes.json();
    const poLineId = po.lines[0].id;

    const grnKey = generateUuidV7();
    const grnPayload = {
      purchaseOrderId: po.id,
      supplierId,
      branchId,
      warehouseId,
      lines: [{
        purchaseOrderLineId: poLineId,
        productId: prod.id,
        receivedUom: 'PCS',
        receivedQty: '2.000000',
        unitCost: '310.0000',
        batchNumber: '1212',
        expiryDate: '2027-12-31',
        sellingPrice: '390.0000',
      }],
    };
    const grnRes = await app.inject({
      method: 'POST',
      url: '/v1/goods-receipts',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': grnKey,
      },
      payload: grnPayload,
    });
    expect(grnRes.statusCode).toBe(201);
    const batchId = grnRes.json().lines[0].batchId;

    // Replay same idempotency-key returns cached 201 result (never creates duplicate stock or throws conflict)
    const replayRes = await app.inject({
      method: 'POST',
      url: '/v1/goods-receipts',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': grnKey,
      },
      payload: grnPayload,
    });
    expect(replayRes.statusCode).toBe(201);
    expect(replayRes.json().id).toBe(grnRes.json().id);

    // Different idempotency key on RECEIVED PO throws PUR_ORDER_NOT_RECEIVABLE (not INV_BATCH_LOT_CONFLICT)
    const dupPoRes = await app.inject({
      method: 'POST',
      url: '/v1/goods-receipts',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: grnPayload,
    });
    expect(dupPoRes.statusCode).toBe(409);
    expect(dupPoRes.json().errorCode).toBe('PUR_ORDER_NOT_RECEIVABLE');

    // Issue 12 & 09: Checkout depletes batch cleanly via parallelized postStockMovement
    const saleKey = generateUuidV7();
    const saleRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': saleKey,
      },
      payload: {
        registerId,
        shiftId,
        lines: [{
          productId: prod.id,
          batchId,
          quantity: '2.000000',
          uomCode: 'PCS',
          entrySource: 'BARCODE_SCAN',
        }],
        payments: [{
          paymentMethod: 'CASH',
          amount: '780.0000',
          tenderedAmount: '1000.0000',
        }],
      },
    });
    expect(saleRes.statusCode).toBe(201);
    expect(saleRes.json().invoiceNumber).toBeTruthy();

    // After full depletion, batch 1212 is depleted and barcode resolve reports zero FEFO preview
    const postSaleResolve = await app.inject({
      method: 'POST',
      url: '/v1/barcodes/resolve',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { rawBarcode: '04901234567894', branchId, warehouseId },
    });
    expect(postSaleResolve.statusCode).toBe(200);
    expect(postSaleResolve.json().fefoPreview).toEqual([]);
  });

  it('returns activeCreditCustomers, monthCollections, and summary buckets in Credit Dashboard & Aging reports (Issues 14, 15 & 16)', async () => {
    const custRes = await app.inject({
      method: 'POST',
      url: '/v1/customers',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { name: 'Kandy Grocery Hub', phone: '0771234567' },
    });
    expect(custRes.statusCode).toBe(201);
    const customerId = custRes.json().id;

    const accRes = await app.inject({
      method: 'POST',
      url: '/v1/credit/accounts',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        customerId,
        creditLimit: '50000.0000',
        creditTerms: 'NET_30',
        openingBalance: '10000.0000',
      },
    });
    expect(accRes.statusCode).toBe(201);
    const accountId = accRes.json().id;

    const payRes = await app.inject({
      method: 'POST',
      url: '/v1/credit/payments',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        accountId,
        amount: '3500.0000',
        paymentMethod: 'CASH',
        notes: 'Partial settlement',
      },
    });
    expect(payRes.statusCode).toBe(201);

    const [dashRes, agingRes] = await Promise.all([
      app.inject({
        method: 'GET',
        url: '/v1/credit/reports/dashboard',
        headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      }),
      app.inject({
        method: 'GET',
        url: '/v1/credit/reports/aging',
        headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      }),
    ]);

    expect(dashRes.statusCode).toBe(200);
    const dash = dashRes.json();
    expect(dash.activeCreditCustomers).toBeGreaterThanOrEqual(1);
    expect(parseFloat(dash.totalOutstanding)).toBeCloseTo(6500, 2);
    expect(parseFloat(dash.monthCollections)).toBeCloseTo(3500, 2);

    expect(agingRes.statusCode).toBe(200);
    const aging = agingRes.json();
    expect(aging.summary).toBeDefined();
    expect(parseFloat(aging.summary.totalOutstanding)).toBeCloseTo(6500, 2);
    expect(parseFloat(aging.summary.current) + parseFloat(aging.summary.days1To30)).toBeCloseTo(6500, 2);
  });
});
