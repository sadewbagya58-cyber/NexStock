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

describe('@nexstock/api — QA 5 Tracking, Barcode & Receipt Fixes', () => {
  let harness: TestPostgresHarness;
  let app: AppInstance;

  const TENANT_ID = '0192f000-0000-7000-8000-000000000001';
  const OWNER_USER_ID = '0192f000-0000-7000-8000-000000000002';

  const primaryKey = createTestEs256KeyMaterial('test-key-qa5');
  const jwksProvider = new StaticJwksProvider({ keys: [primaryKey.publicJwk] });
  const nowSeconds = Math.floor(Date.now() / 1000);

  const ownerToken = signEs256Jwt(primaryKey, {
    iss: DEFAULT_SUPABASE_JWT_ISSUER,
    aud: DEFAULT_SUPABASE_JWT_AUDIENCE,
    sub: OWNER_USER_ID,
    email: 'owner@qa5.example.com',
    iat: nowSeconds - 60,
    nbf: nowSeconds - 60,
    exp: nowSeconds + 3600,
  });

  let branchId: string;
  let branch2Id: string;
  let warehouseId: string;
  let warehouse2Id: string;
  let registerId: string;
  let shiftId: string;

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
        slug: 'qa5-supermarket',
        legalName: 'Ceylon Fresh Market (Pvt) Ltd',
        baseCurrency: 'LKR',
        defaultLocale: 'en-US',
        defaultTimezone: 'Asia/Colombo',
        countryCode: 'LK',
        ownerEmail: 'owner@qa5.example.com',
        ownerFullName: 'QA5 Owner',
        planCode: 'SCALE',
      },
    });
    expect(onboard.statusCode).toBe(201);

    const br = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { code: 'BR-01', name: 'Colombo Flagship', timezone: 'Asia/Colombo', countryCode: 'LK' },
    });
    expect(br.statusCode).toBe(201);
    branchId = br.json().id;

    // Set business shopDisplayName via branding update if supported, or check legalName
    await app.inject({
      method: 'PATCH',
      url: '/v1/org/branding',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { shopDisplayName: 'Ceylon Fresh Super' },
    });

    const br2 = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { code: 'BR-02', name: 'Kandy Branch', timezone: 'Asia/Colombo', countryCode: 'LK' },
    });
    expect(br2.statusCode).toBe(201);
    branch2Id = br2.json().id;

    const wh = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { branchId, code: 'WH-01', name: 'Colombo WH', allowNegativeStock: false },
    });
    expect(wh.statusCode).toBe(201);
    warehouseId = wh.json().id;

    const wh2 = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { branchId: branch2Id, code: 'WH-02', name: 'Kandy WH', allowNegativeStock: false },
    });
    expect(wh2.statusCode).toBe(201);
    warehouse2Id = wh2.json().id;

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
  });

  afterAll(async () => {
    await app?.close();
    await harness?.db.destroy();
  });

  it('flags BATCH_TRACKING_RECOMMENDED alert for NONE-tracked product receiving differing price/cost stock and migrates via ENABLE_BATCH_TRACKING without losing balances (Issue 2)', async () => {
    const prodRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        sku: 'SOAP-DYN-01',
        name: 'Herbal Bath Soap Dynamic',
        baseUom: 'PCS',
        purchaseCost: '100.0000',
        sellingPrice: '150.0000',
        primaryBarcode: '4901112223334',
        trackingMode: 'NONE',
      },
    });
    expect(prodRes.statusCode).toBe(201);
    const productId = prodRes.json().id;

    const intake1 = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        branchId,
        warehouseId,
        productId,
        movementType: 'STOCK_IN',
        quantity: '10.000000',
        uomCode: 'PCS',
        unitCost: '100.0000',
        sellingPrice: '150.0000',
        reason: 'Lot A initial cost/price',
      },
    });
    expect(intake1.statusCode).toBe(201);

    const intake2 = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        branchId,
        warehouseId,
        productId,
        movementType: 'STOCK_IN',
        quantity: '15.000000',
        uomCode: 'PCS',
        unitCost: '130.0000',
        sellingPrice: '195.0000',
        reason: 'Lot B different cost/price',
      },
    });
    expect(intake2.statusCode).toBe(201);

    const alertsRes = await app.inject({
      method: 'GET',
      url: `/v1/inventory/config-alerts?productId=${productId}&status=PENDING`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(alertsRes.statusCode).toBe(200);
    const alertsArr = (Array.isArray(alertsRes.json()) ? alertsRes.json() : alertsRes.json().data) as Array<{
      id: string;
      productId: string;
      changeTypes: string[];
    }>;
    const alert = alertsArr.find((a) => a.productId === productId);
    expect(alert).toBeTruthy();
    expect(alert!.changeTypes).toContain('BATCH_TRACKING_RECOMMENDED');

    const resolveRes = await app.inject({
      method: 'POST',
      url: `/v1/inventory/config-alerts/${alert!.id}/resolve`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        action: 'ENABLE_BATCH_TRACKING',
        targetTrackingMode: 'BATCH',
        notes: 'Promote lots to batch tracking',
      },
    });
    expect(resolveRes.statusCode).toBe(200);
    const resolvedBody = resolveRes.json();
    expect(resolvedBody.status).toBe('RESOLVED');
    expect(resolvedBody.resolutionAction).toBe('ENABLE_BATCH_TRACKING');

    const prodAfterRes = await app.inject({
      method: 'GET',
      url: `/v1/products/${productId}`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(prodAfterRes.statusCode).toBe(200);
    expect(prodAfterRes.json().trackingMode).toBe('BATCH');

    // Total warehouse balance must remain exactly 25 without double-counting
    const balRes = await app.inject({
      method: 'GET',
      url: `/v1/inventory/balances?warehouseId=${warehouseId}&productId=${productId}`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(balRes.statusCode).toBe(200);
    const balRows = balRes.json().data ?? balRes.json();
    const matchedBal = (balRows as Array<{ productId: string; qtyOnHand: string }>).find((b) => b.productId === productId);
    expect(parseFloat(matchedBal!.qtyOnHand)).toBeCloseTo(25, 4);

    // Migrated batches carry distinct prices and valid synced barcodes
    const batchListRes = await app.inject({
      method: 'GET',
      url: `/v1/inventory/batches?productId=${productId}`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(batchListRes.statusCode).toBe(200);
    const batches = (batchListRes.json().data ?? []) as Array<{
      id: string;
      internalBarcode: string | null;
      sellingPrice: string | null;
      currentQuantity: string;
    }>;
    expect(batches.length).toBeGreaterThanOrEqual(2);
    const totalBatchQty = batches.reduce((acc, b) => acc + parseFloat(b.currentQuantity), 0);
    expect(totalBatchQty).toBeCloseTo(25, 4);

    const lot195 = batches.find((b) => Math.abs(parseFloat(b.sellingPrice ?? '0') - 195) < 0.01);
    expect(lot195).toBeTruthy();
    expect(lot195!.internalBarcode).toBeTruthy();

    // Scanning lot195's batch barcode in POS resolves directly to that batch & price 195
    const posResolve = await app.inject({
      method: 'POST',
      url: '/v1/barcodes/resolve',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { rawBarcode: lot195!.internalBarcode!, branchId, warehouseId },
    });
    expect(posResolve.statusCode).toBe(200);
    expect(posResolve.json().exactBatch?.id).toBe(lot195!.id);
    expect(parseFloat(posResolve.json().effectiveUnitPrice)).toBeCloseTo(195, 2);
  });

  it('synchronizes batch barcodes bidirectionally between Products Barcode Management, Batches & Expiry, and POS (Issues 3 & 4)', async () => {
    const prodRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        sku: 'SOAP-BAR-01',
        name: 'Luxury Bath Soap',
        baseUom: 'PCS',
        purchaseCost: '220.0000',
        sellingPrice: '310.0000',
        primaryBarcode: '4908889990001',
        trackingMode: 'BATCH',
      },
    });
    expect(prodRes.statusCode).toBe(201);
    const productId = prodRes.json().id;

    // 1. Create batch 8899 without custom barcode; verify Batches & Products both see canonical barcode
    const batchRes = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        productId,
        warehouseId,
        batchNumber: '8899',
        initialQuantity: '20.000000',
        unitCost: '230.0000',
        sellingPrice: '350.0000',
      },
    });
    expect(batchRes.statusCode).toBe(201);
    const batchId = batchRes.json().id;

    const genRes = await app.inject({
      method: 'POST',
      url: `/v1/inventory/batches/${batchId}/barcode/generate`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {},
    });
    expect(genRes.statusCode).toBe(200);
    const initialInternalBc = genRes.json().internalBarcode;
    expect(initialInternalBc).toMatch(/^NB-B/);

    const listBc1 = await app.inject({
      method: 'GET',
      url: `/v1/products/${productId}/barcodes`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(listBc1.statusCode).toBe(200);
    const activeForBatch1 = (listBc1.json() as Array<{ barcode: string; batchId: string | null; isActive: boolean }>)
      .filter((b) => b.batchId === batchId && b.isActive);
    expect(activeForBatch1.some((b) => b.barcode === initialInternalBc)).toBe(true);

    // 2. Register custom barcode NB-078358AFT4 via Products Barcode Management for batch 8899
    const customMapRes = await app.inject({
      method: 'POST',
      url: `/v1/products/${productId}/barcodes`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        barcode: 'NB-078358AFT4',
        symbology: 'CODE128',
        uomCode: 'PCS',
        batchId,
        priceSourceMode: 'BATCH_SPECIFIC',
        isPrimary: false,
        isActive: true,
      },
    });
    expect(customMapRes.statusCode).toBe(201);

    // Verify Batches & Expiry synced immediately to NB-078358AFT4
    const histRes = await app.inject({
      method: 'GET',
      url: `/v1/inventory/batches/${batchId}/history`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(histRes.statusCode).toBe(200);
    expect(histRes.json().batch.internalBarcode).toBe('NB-078358AFT4');

    // Calling batch barcode generate without forceRegenerate must NOT diverge back to NB-B...
    const reGenRes = await app.inject({
      method: 'POST',
      url: `/v1/inventory/batches/${batchId}/barcode/generate`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {},
    });
    expect(reGenRes.statusCode).toBe(200);
    expect(reGenRes.json().internalBarcode).toBe('NB-078358AFT4');

    // Verify POS fast-path list includes ONLY product-wide base-UOM barcode, NOT NB-078358AFT4
    const posProdsRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/products/search?branchId=${branchId}&warehouseId=${warehouseId}`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(posProdsRes.statusCode).toBe(200);
    const soapPosProd = (posProdsRes.json() as Array<{ id: string; barcodes: string[] }>).find((p) => p.id === productId);
    expect(soapPosProd).toBeTruthy();
    expect(soapPosProd!.barcodes).toContain('4908889990001');
    expect(soapPosProd!.barcodes).not.toContain('NB-078358AFT4');

    // Scanning NB-078358AFT4 in POS resolves to exact batch 8899 & selling price 350
    const resolveCustomBatch = await app.inject({
      method: 'POST',
      url: '/v1/barcodes/resolve',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { rawBarcode: 'NB-078358AFT4', branchId, warehouseId },
    });
    expect(resolveCustomBatch.statusCode).toBe(200);
    expect(resolveCustomBatch.json().exactBatch?.id).toBe(batchId);
    expect(parseFloat(resolveCustomBatch.json().effectiveUnitPrice)).toBeCloseTo(350, 2);

    // Assign/stock product in Branch 2 as well, then register a Branch-1-scoped barcode
    // and verify Branch 2 resolves it when the product is visible in Branch 2.
    const br2BatchRes = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        productId,
        warehouseId: warehouse2Id,
        batchNumber: '8899-BR2',
        initialQuantity: '5.000000',
        unitCost: '230.0000',
        sellingPrice: '350.0000',
      },
    });
    expect(br2BatchRes.statusCode).toBe(201);

    const crossBranchProdBc = await app.inject({
      method: 'POST',
      url: `/v1/products/${productId}/barcodes`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        barcode: '4908889990015',
        symbology: 'EAN13',
        uomCode: 'PCS',
        branchId,
        priceSourceMode: 'INHERIT',
        isPrimary: false,
        isActive: true,
      },
    });
    expect(crossBranchProdBc.statusCode).toBe(201);
    const resolveBr2 = await app.inject({
      method: 'POST',
      url: '/v1/barcodes/resolve',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: { rawBarcode: '4908889990015', branchId: branch2Id, warehouseId: warehouse2Id },
    });
    expect(resolveBr2.statusCode).toBe(200);
    expect(resolveBr2.json().product?.id).toBe(productId);
  });

  it('returns shop business branding cleanly on POS receipts without hardcoded NexStock notes (Issue 5)', async () => {
    const prodRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
      payload: {
        sku: 'RICE-BRAND-01',
        name: 'Basmati Premium Pack',
        baseUom: 'PCS',
        purchaseCost: '600.0000',
        sellingPrice: '775.0000',
        primaryBarcode: '4905556667779',
        trackingMode: 'NONE',
      },
    });
    expect(prodRes.statusCode).toBe(201);
    const productId = prodRes.json().id;

    await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        branchId,
        warehouseId,
        productId,
        movementType: 'STOCK_IN',
        quantity: '10.000000',
        uomCode: 'PCS',
        unitCost: '600.0000',
        sellingPrice: '775.0000',
        reason: 'Receipt test stock',
      },
    });

    const saleRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        registerId,
        shiftId,
        lines: [{ productId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' }],
        payments: [{ paymentMethod: 'CASH', amount: '775.0000', tenderedAmount: '1000.0000' }],
      },
    });
    expect([200, 201]).toContain(saleRes.statusCode);
    const saleId = saleRes.json().id;

    const rcptRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales/${saleId}/receipt`,
      headers: { authorization: `Bearer ${ownerToken}`, 'x-tenant-id': TENANT_ID },
    });
    expect(rcptRes.statusCode).toBe(200);
    const rcpt = rcptRes.json();
    expect(rcpt.shopDisplayName).toBe('Ceylon Fresh Super');
    expect(rcpt.businessName).toBe('Ceylon Fresh Market (Pvt) Ltd');
    expect(rcpt.grandTotal).toBe('775.0000');
    expect(rcpt.notes ?? '').not.toContain('NexStock');
  });
});
