import { type KeyObject, generateKeyPairSync, sign } from 'node:crypto';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import {
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  DEFAULT_SUPABASE_JWT_ISSUER,
  StaticJwksProvider,
  type SupabaseJwk,
  buildApp,
  generateUuidV7,
  provisionTenantMember,
  withTenantTransaction,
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

describe('@nexstock/api — POS Audit, Multi-Line FEFO Integrity, Balance Return & Register Shift Isolation', () => {
  let harness: TestPostgresHarness;
  let app: AppInstance;

  const TENANT_ID = '0193a000-0000-7000-8000-000000000001';
  const OWNER_USER_ID = '0193a000-0000-7000-8000-000000000002';
  const CASHIER_USER_ID = '0193a000-0000-7000-8000-000000000003';
  const MANAGER_USER_ID = '0193a000-0000-7000-8000-000000000004';

  const primaryKey = createTestEs256KeyMaterial('test-key-pos-audit');
  const jwksProvider = new StaticJwksProvider({
    keys: [primaryKey.publicJwk],
  });
  const nowSeconds = Math.floor(Date.now() / 1000);

  function issueToken(userId: string, email: string): string {
    return signEs256Jwt(primaryKey, {
      iss: DEFAULT_SUPABASE_JWT_ISSUER,
      aud: DEFAULT_SUPABASE_JWT_AUDIENCE,
      sub: userId,
      email,
      iat: nowSeconds - 60,
      nbf: nowSeconds - 60,
      exp: nowSeconds + 3600,
    });
  }

  let ownerToken: string;
  let cashierToken: string;
  let managerToken: string;

  let branchId: string;
  let warehouseId: string;
  let reg01Id: string;
  let reg2Id: string;
  let reg01ShiftId: string;
  let stdProductId: string;
  let batchProductId: string;
  let batchAId: string;
  let batchBId: string;

  const authHeaders = (token: string, extra?: Record<string, string>) => ({
    authorization: `Bearer ${token}`,
    'x-tenant-id': TENANT_ID,
    'content-type': 'application/json',
    ...extra,
  });

  beforeAll(async () => {
    harness = await createTestPostgresHarness();
    ownerToken = issueToken(OWNER_USER_ID, 'owner@pos-audit.test');
    cashierToken = issueToken(CASHIER_USER_ID, 'cashier@pos-audit.test');
    managerToken = issueToken(MANAGER_USER_ID, 'manager@pos-audit.test');

    app = await buildApp({
      db: harness.db,
      jwksProvider,
    });

    const onboardRes = await app.inject({
      method: 'POST',
      url: '/v1/org/tenants/onboard',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': TENANT_ID,
      },
      payload: {
        slug: 'pos-audit-retail',
        legalName: 'POS Audit Retail Pvt Ltd',
        baseCurrency: 'LKR',
        defaultLocale: 'en-US',
        defaultTimezone: 'Asia/Colombo',
        countryCode: 'LK',
        ownerEmail: 'owner@pos-audit.test',
        ownerFullName: 'Audit Owner',
        planCode: 'GROWTH',
      },
    });
    expect(onboardRes.statusCode).toBe(201);

    const branchRes = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: authHeaders(ownerToken),
      payload: {
        code: 'BR-AUDIT',
        name: 'Audit Flagship Branch',
        timezone: 'Asia/Colombo',
        countryCode: 'LK',
      },
    });
    expect(branchRes.statusCode).toBe(201);
    branchId = branchRes.json().id;

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'audit_members' },
      async (trx) => {
        await provisionTenantMember(trx, {
          userId: CASHIER_USER_ID,
          email: 'cashier@pos-audit.test',
          fullName: 'Audit Cashier',
          roleCodes: ['CASHIER'],
          allLocationsAccess: true,
          status: 'ACTIVE',
        });
        await provisionTenantMember(trx, {
          userId: MANAGER_USER_ID,
          email: 'manager@pos-audit.test',
          fullName: 'Audit Manager',
          roleCodes: ['BRANCH_MANAGER'],
          allLocationsAccess: true,
          status: 'ACTIVE',
        });
      },
    );

    const whRes = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: authHeaders(ownerToken),
      payload: {
        branchId,
        code: 'WH-AUDIT',
        name: 'Audit Store WH',
        allowNegativeStock: false,
      },
    });
    expect(whRes.statusCode).toBe(201);
    warehouseId = whRes.json().id;

    reg01Id = generateUuidV7();
    reg2Id = generateUuidV7();
    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'audit_regs' },
      async (trx) => {
        await trx.db
          .insertInto('pos_registers')
          .values([
            {
              id: reg01Id,
              tenant_id: TENANT_ID,
              branch_id: branchId,
              warehouse_id: warehouseId,
              code: 'REG-01',
              name: 'Counter 1',
              last_invoice_seq: 0,
              is_active: true,
            },
            {
              id: reg2Id,
              tenant_id: TENANT_ID,
              branch_id: branchId,
              warehouse_id: warehouseId,
              code: 'REG 2',
              name: 'Counter 2 (Front)',
              last_invoice_seq: 0,
              is_active: true,
            },
          ])
          .execute();
      },
    );

    // Open REG-01 shift for cashier, keep REG 2 closed initially
    const shiftRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: authHeaders(cashierToken),
      payload: {
        registerId: reg01Id,
        openingCashFloat: '1000.0000',
      },
    });
    expect(shiftRes.statusCode).toBe(201);
    reg01ShiftId = shiftRes.json().id;

    // Seed Standard product (qty 10)
    const p1Res = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders(ownerToken),
      payload: {
        sku: 'TOOTHPASTE-100G-01',
        name: 'Herbal Toothpaste 100g',
        baseUom: 'PCS',
        purchaseCost: '80.0000',
        sellingPrice: '150.0000',
        trackingMode: 'NONE',
      },
    });
    expect(p1Res.statusCode).toBe(201);
    stdProductId = p1Res.json().id;

    const mv1 = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: stdProductId,
        movementType: 'OPENING_STOCK',
        quantity: '10.000000',
        unitCost: '80.0000',
        sellingPrice: '150.0000',
      },
    });
    expect(mv1.statusCode).toBe(201);

    // Seed Batch product with 2 FEFO batches (Batch A qty 2 exp 2027-01-01 @ 200, Batch B qty 5 exp 2027-06-01 @ 220)
    const p2Res = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders(ownerToken),
      payload: {
        sku: 'SOAP-BAR-AUDIT',
        name: 'Audit Soap Bar',
        baseUom: 'PCS',
        purchaseCost: '110.0000',
        sellingPrice: '200.0000',
        trackingMode: 'BATCH_EXPIRY',
      },
    });
    expect(p2Res.statusCode).toBe(201);
    batchProductId = p2Res.json().id;

    const b1Res = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: batchProductId,
        batchNumber: 'BATCH-FEFO-A',
        initialQuantity: '2.000000',
        unitCost: '110.0000',
        sellingPrice: '200.0000',
        expiryDate: '2027-01-01',
      },
    });
    expect(b1Res.statusCode).toBe(201);
    batchAId = b1Res.json().id;

    const b2Res = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: batchProductId,
        batchNumber: 'BATCH-FEFO-B',
        initialQuantity: '5.000000',
        unitCost: '115.0000',
        sellingPrice: '220.0000',
        expiryDate: '2027-06-01',
      },
    });
    expect(b2Res.statusCode).toBe(201);
    batchBId = b2Res.json().id;
  });

  afterAll(async () => {
    await app.close();
    if (harness?.db) {
      await harness.db.destroy();
    }
  });

  it('commits multi-line sale with sequential FEFO batch non-overlap and returns authoritative balanceAfterByProduct & batchAvailableAfterByBatch promptly', async () => {
    const idempKey = generateUuidV7();
    const startMs = performance.now();

    const checkoutRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': idempKey }),
      payload: {
        registerId: reg01Id,
        shiftId: reg01ShiftId,
        lines: [
          {
            productId: stdProductId,
            quantity: '3.000000',
            uomCode: 'PCS',
            entrySource: 'BARCODE_SCAN',
          },
          {
            productId: batchProductId,
            quantity: '2.000000',
            uomCode: 'PCS',
            entrySource: 'BARCODE_SCAN',
          },
          {
            // Second line of the same FEFO product MUST spill onto Batch B instead of double-allocating Batch A!
            productId: batchProductId,
            quantity: '2.000000',
            uomCode: 'PCS',
            entrySource: 'BARCODE_SCAN',
          },
        ],
        payments: [
          {
            paymentMethod: 'CASH',
            amount: '1290.0000',
            tenderedAmount: '1500.0000',
          },
        ],
      },
    });
    const elapsedMs = performance.now() - startMs;

    expect(checkoutRes.statusCode).toBe(201);
    const body = checkoutRes.json();
    expect(Number(body.grandTotal)).toBeCloseTo(1290, 2); // 3*150 + 2*200 + 2*220 = 450 + 400 + 440 = 1290
    expect(elapsedMs).toBeLessThan(3000);

    // Authoritative server post-checkout balances must match exact remaining stock
    expect(body.balanceAfterByProduct).toBeDefined();
    expect(Number(body.balanceAfterByProduct[stdProductId])).toBeCloseTo(7, 4);
    expect(Number(body.balanceAfterByProduct[batchProductId])).toBeCloseTo(3, 4);

    expect(body.batchAvailableAfterByBatch).toBeDefined();
    expect(Number(body.batchAvailableAfterByBatch[batchAId])).toBeCloseTo(0, 4);
    expect(Number(body.batchAvailableAfterByBatch[batchBId])).toBeCloseTo(3, 4);

    // Replay same idempotency-key -> idempotent return without double deduction
    const replayRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': idempKey }),
      payload: {
        registerId: reg01Id,
        shiftId: reg01ShiftId,
        lines: [
          { productId: stdProductId, quantity: '3.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: batchProductId, quantity: '2.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: batchProductId, quantity: '2.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '1290.0000', tenderedAmount: '1500.0000' }],
      },
    });
    expect([200, 201]).toContain(replayRes.statusCode);
    expect(replayRes.headers['x-idempotent-replayed']).toBe('true');
    expect(replayRes.json().id).toBe(body.id);

    // Verify DB balances match response
    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'verify_bal' },
      async (trx) => {
        const bRows = await trx.db
          .selectFrom('inventory_balances')
          .select(['product_id', 'qty_on_hand'])
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', warehouseId)
          .execute();
        const byProd = new Map(bRows.map((r) => [r.product_id, Number(r.qty_on_hand)]));
        expect(byProd.get(stdProductId)).toBeCloseTo(7, 4);
        expect(byProd.get(batchProductId)).toBeCloseTo(3, 4);

        const batchRows = await trx.db
          .selectFrom('inventory_batches')
          .select(['id', 'status', 'current_quantity'])
          .where('tenant_id', '=', TENANT_ID)
          .where('product_id', '=', batchProductId)
          .execute();
        const batchById = new Map(batchRows.map((r) => [r.id, r]));
        expect(batchById.get(batchAId)?.status).toBe('DEPLETED');
        expect(Number(batchById.get(batchAId)?.current_quantity)).toBeCloseTo(0, 4);
        expect(batchById.get(batchBId)?.status).toBe('ACTIVE');
        expect(Number(batchById.get(batchBId)?.current_quantity)).toBeCloseTo(3, 4);
      },
    );
  });

  it('strictly isolates active shift queries by registerId even when another staff member opens REG 2', async () => {
    // Close REG-01 shift first
    const closeRes = await app.inject({
      method: 'POST',
      url: `/v1/pos/shifts/${reg01ShiftId}/close`,
      headers: authHeaders(cashierToken),
      payload: {
        countedClosingCash: '2290.0000',
      },
    });
    expect(closeRes.statusCode).toBe(200);

    // Manager opens REG 2
    const mShiftRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: authHeaders(managerToken),
      payload: {
        registerId: reg2Id,
        openingCashFloat: '500.0000',
      },
    });
    expect(mShiftRes.statusCode).toBe(201);

    // Cashier checking REG-01 MUST get 404 POS_NO_ACTIVE_SHIFT — never REG 2's shift!
    const reg1Check = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${reg01Id}`,
      headers: authHeaders(cashierToken),
    });
    expect(reg1Check.statusCode).toBe(404);
    expect(reg1Check.json().errorCode).toBe('POS_NO_ACTIVE_SHIFT');

    // Checking REG 2 accurately reports occupied by another staff
    const reg2Check = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${reg2Id}`,
      headers: authHeaders(cashierToken),
    });
    expect(reg2Check.statusCode).toBe(200);
    expect(reg2Check.json().registerId).toBe(reg2Id);
    expect(reg2Check.json().openedByOtherCashier).toBe(true);
  });
});
