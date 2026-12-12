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
        planCode: 'ENTERPRISE',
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

  it('chains balance_before/balance_after accurately across repeated same-product lines when ledger & balance writes are batched', async () => {
    const reopenRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: authHeaders(cashierToken),
      payload: {
        registerId: reg01Id,
        openingCashFloat: '1000.0000',
      },
    });
    expect(reopenRes.statusCode).toBe(201);
    const nextShiftId = reopenRes.json().id;

    // Two distinct lines targeting the same stdProductId + one line for batchProductId (7 -> 5 -> 4, batch B 3 -> 2)
    const saleRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        registerId: reg01Id,
        shiftId: nextShiftId,
        lines: [
          { productId: stdProductId, quantity: '2.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: stdProductId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'MANUAL' },
          { productId: batchProductId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '670.0000', tenderedAmount: '700.0000' }],
      },
    });
    expect(saleRes.statusCode).toBe(201);
    const saleId = saleRes.json().id;

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'verify_batched_ledger' },
      async (trx) => {
        const ledgerEntries = await trx.db
          .selectFrom('stock_ledger_entries')
          .select(['id', 'product_id', 'qty_delta', 'balance_before', 'balance_after'])
          .where('tenant_id', '=', TENANT_ID)
          .where('reference_id', '=', saleId)
          .orderBy('id', 'asc')
          .execute();
        expect(ledgerEntries).toHaveLength(3);

        const stdEntries = ledgerEntries.filter((e) => e.product_id === stdProductId);
        expect(stdEntries).toHaveLength(2);
        expect(Number(stdEntries[0]!.balance_before)).toBeCloseTo(7, 4);
        expect(Number(stdEntries[0]!.balance_after)).toBeCloseTo(5, 4);
        expect(Number(stdEntries[1]!.balance_before)).toBeCloseTo(5, 4);
        expect(Number(stdEntries[1]!.balance_after)).toBeCloseTo(4, 4);

        const balRow = await trx.db
          .selectFrom('inventory_balances')
          .select(['qty_on_hand', 'last_ledger_entry_id'])
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', warehouseId)
          .where('product_id', '=', stdProductId)
          .executeTakeFirstOrThrow();
        expect(Number(balRow.qty_on_hand)).toBeCloseTo(4, 4);
        expect(balRow.last_ledger_entry_id).toBe(stdEntries[1]!.id);
      },
    );
  });

  it('handles repeated same-batch lines, multi-batch FEFO, multi-warehouse isolation, and complete audit/outbox writes cleanly', async () => {
    // 1. Secondary warehouse with independent stock of stdProductId
    const wh2Res = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: authHeaders(ownerToken),
      payload: {
        branchId,
        code: 'WH-AUDIT-2',
        name: 'Audit Backup Store WH',
        allowNegativeStock: false,
      },
    });
    expect(wh2Res.statusCode).toBe(201);
    const wh2Id = wh2Res.json().id;

    const mvWh2 = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId: wh2Id,
        productId: stdProductId,
        movementType: 'OPENING_STOCK',
        quantity: '10.000000',
        unitCost: '80.0000',
        sellingPrice: '150.0000',
      },
    });
    expect(mvWh2.statusCode).toBe(201);

    // 2. Second batch product with 2 FEFO batches (b2A qty 1 exp 2027-02-01, b2B qty 2 exp 2027-08-01)
    const pBatch2Res = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders(ownerToken),
      payload: {
        sku: 'LOTION-AUDIT-02',
        name: 'Audit Lotion 200ml',
        baseUom: 'PCS',
        purchaseCost: '90.0000',
        sellingPrice: '180.0000',
        trackingMode: 'BATCH_EXPIRY',
      },
    });
    expect(pBatch2Res.statusCode).toBe(201);
    const batchProd2Id = pBatch2Res.json().id;

    const b2aRes = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: batchProd2Id,
        batchNumber: 'LOTION-B2A',
        initialQuantity: '1.000000',
        unitCost: '90.0000',
        sellingPrice: '180.0000',
        expiryDate: '2027-02-01',
      },
    });
    expect(b2aRes.statusCode).toBe(201);
    const b2AId = b2aRes.json().id;

    const b2bRes = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: batchProd2Id,
        batchNumber: 'LOTION-B2B',
        initialQuantity: '2.000000',
        unitCost: '95.0000',
        sellingPrice: '190.0000',
        expiryDate: '2027-08-01',
      },
    });
    expect(b2bRes.statusCode).toBe(201);
    const b2BId = b2bRes.json().id;

    const shiftRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${reg01Id}`,
      headers: authHeaders(cashierToken),
    });
    expect(shiftRes.statusCode).toBe(200);
    const currentShiftId = shiftRes.json().id;

    // Checkout combines:
    // - stdProductId qty 1 (4 -> 3 in warehouseId, while wh2Id stays 10)
    // - batchProductId explicit batchBId TWICE (1 + 1 -> batchBId 2 -> 0 DEPLETED)
    // - batchProd2Id qty 2 (FEFO spans b2A 1 -> 0 DEPLETED and b2B 2 -> 1 ACTIVE)
    // Total = 150 + 220 + 220 + 180 + 190 = 960.0000
    const saleRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        registerId: reg01Id,
        shiftId: currentShiftId,
        lines: [
          { productId: stdProductId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'MANUAL' },
          { productId: batchProductId, batchId: batchBId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: batchProductId, batchId: batchBId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: batchProd2Id, quantity: '2.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '960.0000', tenderedAmount: '1000.0000' }],
      },
    });
    expect(saleRes.statusCode).toBe(201);
    const saleBody = saleRes.json();
    expect(Number(saleBody.grandTotal)).toBeCloseTo(960, 2);

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'verify_multi_batch_wh' },
      async (trx) => {
        const ledger = await trx.db
          .selectFrom('stock_ledger_entries')
          .select(['id', 'product_id', 'batch_id', 'balance_before', 'balance_after'])
          .where('tenant_id', '=', TENANT_ID)
          .where('reference_id', '=', saleBody.id)
          .orderBy('id', 'asc')
          .execute();
        expect(ledger).toHaveLength(5);

        const batchEntries = ledger.filter((l) => l.product_id === batchProductId);
        expect(batchEntries).toHaveLength(2);
        expect(Number(batchEntries[0]!.balance_before)).toBeCloseTo(2, 4);
        expect(Number(batchEntries[0]!.balance_after)).toBeCloseTo(1, 4);
        expect(Number(batchEntries[1]!.balance_before)).toBeCloseTo(1, 4);
        expect(Number(batchEntries[1]!.balance_after)).toBeCloseTo(0, 4);

        const wh1Bal = await trx.db
          .selectFrom('inventory_balances')
          .select(['product_id', 'qty_on_hand', 'last_ledger_entry_id'])
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', warehouseId)
          .execute();
        const wh1Map = new Map(wh1Bal.map((b) => [b.product_id, b]));
        expect(Number(wh1Map.get(stdProductId)?.qty_on_hand)).toBeCloseTo(3, 4);
        expect(Number(wh1Map.get(batchProductId)?.qty_on_hand)).toBeCloseTo(0, 4);
        expect(Number(wh1Map.get(batchProd2Id)?.qty_on_hand)).toBeCloseTo(1, 4);
        expect(wh1Map.get(batchProductId)?.last_ledger_entry_id).toBe(batchEntries[1]!.id);

        const wh2Bal = await trx.db
          .selectFrom('inventory_balances')
          .select(['qty_on_hand'])
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', wh2Id)
          .where('product_id', '=', stdProductId)
          .executeTakeFirstOrThrow();
        expect(Number(wh2Bal.qty_on_hand)).toBeCloseTo(10, 4);

        const batches = await trx.db
          .selectFrom('inventory_batches')
          .select(['id', 'status', 'current_quantity'])
          .where('tenant_id', '=', TENANT_ID)
          .where('id', 'in', [batchBId, b2AId, b2BId])
          .execute();
        const bMap = new Map(batches.map((b) => [b.id, b]));
        expect(bMap.get(batchBId)?.status).toBe('DEPLETED');
        expect(Number(bMap.get(batchBId)?.current_quantity)).toBeCloseTo(0, 4);
        expect(bMap.get(b2AId)?.status).toBe('DEPLETED');
        expect(Number(bMap.get(b2AId)?.current_quantity)).toBeCloseTo(0, 4);
        expect(bMap.get(b2BId)?.status).toBe('ACTIVE');
        expect(Number(bMap.get(b2BId)?.current_quantity)).toBeCloseTo(1, 4);

        const ledgerIds = ledger.map((l) => l.id);
        const audits = await trx.db
          .selectFrom('audit_logs')
          .select(['action', 'resource_id'])
          .where('tenant_id', '=', TENANT_ID)
          .where('resource_id', 'in', [...ledgerIds, saleBody.id])
          .execute();
        expect(audits).toHaveLength(6); // 5 movement audits + 1 pos:sale:create

        const outbox = await trx.db
          .selectFrom('outbox_events')
          .select(['event_type', 'aggregate_id'])
          .where('tenant_id', '=', TENANT_ID)
          .where('aggregate_id', 'in', [stdProductId, batchProductId, batchProd2Id, saleBody.id])
          .execute();
        expect(outbox.some((o) => o.event_type === 'PosSaleCompletedEvent' && o.aggregate_id === saleBody.id)).toBe(true);
        expect(outbox.filter((o) => o.event_type === 'STOCK_BALANCE_CHANGED').length).toBeGreaterThanOrEqual(5);
      },
    );
  });

  it('enforces serial checkout uniqueness, concurrent same-serial conflict safety, and full transaction rollback on mid-checkout failure', async () => {
    const pSerialRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders(ownerToken),
      payload: {
        sku: 'IPHONE-18-AUDIT',
        name: 'iphone 18 pro max audit',
        baseUom: 'PCS',
        purchaseCost: '250000.0000',
        sellingPrice: '299000.0000',
        trackingMode: 'SERIAL',
        primaryBarcode: '890111990001',
      },
    });
    expect(pSerialRes.statusCode).toBe(201);
    const serialProdId = pSerialRes.json().id;

    // Register alternate barcode + wrong-warehouse batch + substring product for Section 3 verification
    const altBcRes = await app.inject({
      method: 'POST',
      url: `/v1/products/${stdProductId}/barcodes`,
      headers: authHeaders(ownerToken),
      payload: { barcode: 'NB-STD-ALT-77', symbology: 'CODE128', isPrimary: false },
    });
    expect(altBcRes.statusCode).toBe(201);

    const dupBcRes = await app.inject({
      method: 'POST',
      url: `/v1/products/${serialProdId}/barcodes`,
      headers: authHeaders(ownerToken),
      payload: { barcode: 'NB-STD-ALT-77', symbology: 'CODE128', isPrimary: false },
    });
    expect(dupBcRes.statusCode).toBe(409);
    expect(dupBcRes.json().errorCode).toBe('CAT_DUPLICATE_BARCODE');

    const serialsRes = await app.inject({
      method: 'POST',
      url: '/v1/inventory/serials',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: serialProdId,
        serialNumbers: ['SN-AUDIT-001', 'SN-AUDIT-002'],
        unitCost: '250000.0000',
        sellingPrice: '299000.0000',
      },
    });
    expect(serialsRes.statusCode).toBe(201);
    const serialList = serialsRes.json();
    const s1 = serialList[0];
    const s2 = serialList[1];

    const shiftRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${reg01Id}`,
      headers: authHeaders(cashierToken),
    });
    const currentShiftId = shiftRes.json().id;

    // 1. Same serial twice in the same cart is rejected cleanly
    const dupCartRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        registerId: reg01Id,
        shiftId: currentShiftId,
        lines: [
          { productId: serialProdId, serialId: s1.id, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: serialProdId, serialId: s1.id, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '598000.0000', tenderedAmount: '600000.0000' }],
      },
    });
    expect(dupCartRes.statusCode).toBe(409);
    expect(dupCartRes.json().errorCode).toBe('POS_DUPLICATE_SERIAL_IN_CART');

    // 2. Concurrent checkout for the SAME serial s1: exactly 1 succeeds (201), 1 fails (409 INV_SERIAL_NOT_AVAILABLE)
    const [raceA, raceB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/v1/pos/sales',
        headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
        payload: {
          registerId: reg01Id,
          shiftId: currentShiftId,
          lines: [{ productId: serialProdId, serialId: s1.id, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' }],
          payments: [{ paymentMethod: 'CASH', amount: '299000.0000', tenderedAmount: '300000.0000' }],
        },
      }),
      app.inject({
        method: 'POST',
        url: '/v1/pos/sales',
        headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
        payload: {
          registerId: reg01Id,
          shiftId: currentShiftId,
          lines: [{ productId: serialProdId, serialId: s1.id, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' }],
          payments: [{ paymentMethod: 'CASH', amount: '299000.0000', tenderedAmount: '300000.0000' }],
        },
      }),
    ]);
    const codes = [raceA.statusCode, raceB.statusCode].sort();
    expect(codes).toEqual([201, 409]);
    const winner = raceA.statusCode === 201 ? raceA : raceB;
    const loser = raceA.statusCode === 409 ? raceA : raceB;
    expect(loser.json().errorCode).toBe('INV_SERIAL_NOT_AVAILABLE');

    // 3. Intermediate failure rollback: valid serial s2 + valid stdProductId + invalid excess stdProductId qty (999)
    const rollbackRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        registerId: reg01Id,
        shiftId: currentShiftId,
        lines: [
          { productId: serialProdId, serialId: s2.id, quantity: '1.000000', uomCode: 'PCS', entrySource: 'BARCODE_SCAN' },
          { productId: stdProductId, quantity: '1.000000', uomCode: 'PCS', entrySource: 'MANUAL' },
          { productId: stdProductId, quantity: '999.000000', uomCode: 'PCS', entrySource: 'MANUAL' },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '449000.0000', tenderedAmount: '450000.0000' }],
      },
    });
    expect(rollbackRes.statusCode).toBe(409);

    // Verify s2 stayed IN_STOCK, stdProductId stayed 3, s1 is SOLD for winner.id
    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'verify_serial_rollback' },
      async (trx) => {
        const serialRows = await trx.db
          .selectFrom('inventory_serials')
          .select(['id', 'status', 'last_sale_invoice_id'])
          .where('tenant_id', '=', TENANT_ID)
          .where('id', 'in', [s1.id, s2.id])
          .execute();
        const sMap = new Map(serialRows.map((r) => [r.id, r]));
        expect(sMap.get(s1.id)?.status).toBe('SOLD');
        expect(sMap.get(s1.id)?.last_sale_invoice_id).toBe(winner.json().id);
        expect(sMap.get(s2.id)?.status).toBe('IN_STOCK');
        expect(sMap.get(s2.id)?.last_sale_invoice_id).toBeNull();

        const stdBal = await trx.db
          .selectFrom('inventory_balances')
          .select(['qty_on_hand'])
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', warehouseId)
          .where('product_id', '=', stdProductId)
          .executeTakeFirstOrThrow();
        expect(Number(stdBal.qty_on_hand)).toBeCloseTo(3, 4);
      },
    );

    // 4. Barcode Resolution Correctness Matrix (Section 3)
    const resolveCode = async (rawBarcode: string, wh = warehouseId) =>
      (
        await app.inject({
          method: 'POST',
          url: '/v1/barcodes/resolve',
          headers: authHeaders(cashierToken),
          payload: { rawBarcode, branchId, warehouseId: wh },
        })
      ).json();

    expect((await resolveCode('TOOTHPASTE-100G-01')).matchedBy).toBe('SKU');
    expect((await resolveCode('890111990001')).product?.id).toBe(serialProdId);
    expect((await resolveCode('NB-STD-ALT-77')).product?.id).toBe(stdProductId);
    expect((await resolveCode(s2.internalBarcode)).matchedBy).toBe('SERIAL_BARCODE');
    expect((await resolveCode('NO-SUCH-BARCODE-999')).matchedBy).toBe('UNRESOLVED');
    expect((await resolveCode('999111')).matchedBy).toBe('UNRESOLVED');

    // Substring SKU product MUST NOT match 999111 on /v1/barcodes/resolve
    const subProdRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders(ownerToken),
      payload: {
        sku: 'SKU-W999111',
        name: 'Widget 999111 Special Pack',
        baseUom: 'PCS',
        purchaseCost: '50.0000',
        sellingPrice: '120.0000',
        primaryBarcode: '890111000002',
      },
    });
    expect(subProdRes.statusCode).toBe(201);
    const res999 = await resolveCode('999111');
    expect(res999.matchedBy).toBe('UNRESOLVED');
    expect(res999.product).toBeNull();

    // Batch barcode & wrong-warehouse batch rejection check
    const activeBatchRes = await app.inject({
      method: 'POST',
      url: '/v1/inventory/batches',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: batchProductId,
        batchNumber: 'BATCH-WH-CHK',
        initialQuantity: '3.000000',
        unitCost: '115.0000',
        sellingPrice: '230.0000',
        expiryDate: '2027-09-01',
      },
    });
    expect(activeBatchRes.statusCode).toBe(201);
    const activeBatchBc = activeBatchRes.json().internalBarcode as string;
    const batchOkRes = await resolveCode(activeBatchBc, warehouseId);
    expect(batchOkRes.matchedBy).toBe('INTERNAL_BATCH');
    expect(batchOkRes.blockedReason).toBeNull();

    const whOtherRes = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: authHeaders(ownerToken),
      payload: { branchId, code: 'WH-WRONG-99', name: 'Other WH', allowNegativeStock: false },
    });
    expect(whOtherRes.statusCode).toBe(201);
    const batchWrongWh = await resolveCode(activeBatchBc, whOtherRes.json().id);
    expect(batchWrongWh.matchedBy).toBe('INTERNAL_BATCH');
    expect(batchWrongWh.blockedReason).toBe('BATCH_WRONG_WAREHOUSE');
  });

  it('calculates exact IN_STOCK serial availability across stock groups & warehouses, rejects N%-SBBU}uxN&D, and reconciles multi-serial checkout', async () => {
    const whSecondaryRes = await app.inject({
      method: 'POST',
      url: '/v1/org/warehouses',
      headers: authHeaders(ownerToken),
      payload: {
        branchId,
        code: 'WH-SER-SEC',
        name: 'Secondary Serial Warehouse',
        allowNegativeStock: false,
      },
    });
    expect(whSecondaryRes.statusCode).toBe(201);
    const wh2Id = whSecondaryRes.json().id as string;

    const iphoneRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders(ownerToken),
      payload: {
        sku: 'IPHONE-18-PM',
        name: 'iphone 18 pro max',
        baseUom: 'PCS',
        purchaseCost: '420000.0000',
        sellingPrice: '485000.0000',
        trackingMode: 'SERIAL',
        trackInventory: true,
      },
    });
    expect(iphoneRes.statusCode).toBe(201);
    const iphoneId = iphoneRes.json().id as string;

    // Group 1: 1 IN_STOCK serial in primary warehouse
    const grp1Res = await app.inject({
      method: 'POST',
      url: '/v1/inventory/serials',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: iphoneId,
        groupCode: 'SG-IPH18-1',
        serialNumbers: ['IPH18-SN-001'],
        unitCost: '420000.0000',
        sellingPrice: '485000.0000',
        generateBarcodes: true,
      },
    });
    expect(grp1Res.statusCode).toBe(201);

    // Group 2: 4 IN_STOCK serials in primary warehouse
    const grp2Res = await app.inject({
      method: 'POST',
      url: '/v1/inventory/serials',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId,
        productId: iphoneId,
        groupCode: 'SG-IPH18-2',
        serialNumbers: ['IPH18-SN-002', 'IPH18-SN-003', 'IPH18-SN-004', 'IPH18-SN-005'],
        unitCost: '425000.0000',
        sellingPrice: '490000.0000',
        generateBarcodes: true,
      },
    });
    expect(grp2Res.statusCode).toBe(201);

    // Group 3: 3 IN_STOCK serials in a DIFFERENT warehouse (must not pollute warehouse 1)
    const grp3Res = await app.inject({
      method: 'POST',
      url: '/v1/inventory/serials',
      headers: authHeaders(ownerToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        branchId,
        warehouseId: wh2Id,
        productId: iphoneId,
        groupCode: 'SG-IPH18-WH2',
        serialNumbers: ['IPH18-WH2-001', 'IPH18-WH2-002', 'IPH18-WH2-003'],
        unitCost: '420000.0000',
        sellingPrice: '485000.0000',
        generateBarcodes: true,
      },
    });
    expect(grp3Res.statusCode).toBe(201);

    // Verify POS search returns 5 in wh1 and 3 in wh2
    const posWh1 = (
      await app.inject({
        method: 'GET',
        url: `/v1/pos/products/search?warehouseId=${warehouseId}&q=IPHONE-18-PM`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(posWh1).toHaveLength(1);
    expect(Number(posWh1[0].availableQuantity)).toBe(5);

    const posWh2 = (
      await app.inject({
        method: 'GET',
        url: `/v1/pos/products/search?warehouseId=${wh2Id}&q=IPHONE-18-PM`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(posWh2).toHaveLength(1);
    expect(Number(posWh2[0].availableQuantity)).toBe(3);

    const g1Serial = grp1Res.json()[0];
    const g2Serials = grp2Res.json() as Array<{ id: string; serialNumber: string; internalBarcode: string }>;

    // Simulate balance-level reservation discrepancy (qty_reserved=4 leaves balance avail=1) while 5 serials remain IN_STOCK
    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'simulate_balance_drift' },
      async (trx) => {
        await trx.db
          .updateTable('inventory_balances')
          .set({ qty_reserved: '4.000000' })
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', warehouseId)
          .where('product_id', '=', iphoneId)
          .execute();
      },
    );
    const posDriftCheck = (
      await app.inject({
        method: 'GET',
        url: `/v1/pos/products/search?warehouseId=${warehouseId}&q=IPHONE-18-PM`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(Number(posDriftCheck[0].availableQuantity)).toBe(5);

    // Reserve one serial (IPH18-SN-005) -> available count drops cleanly from 5 to 4
    const reserveRes = await app.inject({
      method: 'POST',
      url: `/v1/inventory/serials/${g2Serials[3]!.id}/transition`,
      headers: authHeaders(ownerToken),
      payload: { toStatus: 'RESERVED', reason: 'Customer hold' },
    });
    expect(reserveRes.statusCode).toBe(200);
    const posAfterReserve = (
      await app.inject({
        method: 'GET',
        url: `/v1/pos/products/search?warehouseId=${warehouseId}&q=IPHONE-18-PM`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(Number(posAfterReserve[0].availableQuantity)).toBe(4);

    // Unreserve serial back to IN_STOCK & reset qty_reserved before checking out all 5
    const unreserveRes = await app.inject({
      method: 'POST',
      url: `/v1/inventory/serials/${g2Serials[3]!.id}/transition`,
      headers: authHeaders(ownerToken),
      payload: { toStatus: 'IN_STOCK', reason: 'Hold released' },
    });
    expect(unreserveRes.statusCode).toBe(200);
    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_ID, userId: OWNER_USER_ID, traceId: 'restore_balance_5' },
      async (trx) => {
        await trx.db
          .updateTable('inventory_balances')
          .set({ qty_reserved: '0.000000' })
          .where('tenant_id', '=', TENANT_ID)
          .where('warehouse_id', '=', warehouseId)
          .where('product_id', '=', iphoneId)
          .execute();
      },
    );

    // Repeated /v1/barcodes/resolve on NB-S... returns identical product + serial + full warehouse IN_STOCK availability (5.000000, not 1.000000)
    for (let rep = 0; rep < 3; rep++) {
      const serResolve = (
        await app.inject({
          method: 'POST',
          url: '/v1/barcodes/resolve',
          headers: authHeaders(cashierToken),
          payload: { rawBarcode: g2Serials[0]!.internalBarcode, branchId, warehouseId },
        })
      ).json();
      expect(serResolve.matchedBy).toBe('SERIAL_BARCODE');
      expect(serResolve.isExactSerialLocked).toBe(true);
      expect(serResolve.product.id).toBe(iphoneId);
      expect(serResolve.exactSerial.serialNumber).toBe('IPH18-SN-002');
      expect(Number(serResolve.availableQuantityTotal)).toBe(5);
    }

    // Searchable /v1/inventory/serials matches by NB-S... internalBarcode as well as serialNumber
    const byBarcodeList = (
      await app.inject({
        method: 'GET',
        url: `/v1/inventory/serials?warehouseId=${warehouseId}&productId=${iphoneId}&status=IN_STOCK&serialNumber=${encodeURIComponent(g2Serials[0]!.internalBarcode)}`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(byBarcodeList.data).toHaveLength(1);
    expect(byBarcodeList.data[0].id).toBe(g2Serials[0]!.id);

    // Unexpected decoded value N%-SBBU}uxN&D must NEVER resolve or match any product
    const garbledResolve = (
      await app.inject({
        method: 'POST',
        url: '/v1/barcodes/resolve',
        headers: authHeaders(cashierToken),
        payload: { rawBarcode: 'N%-SBBU}uxN&D', branchId, warehouseId },
      })
    ).json();
    expect(garbledResolve.matchedBy).toBe('UNRESOLVED');
    expect(garbledResolve.product).toBeNull();

    // Checkout all 5 IN_STOCK serials across Group 1 + Group 2 in one invoice
    const shiftRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${reg01Id}`,
      headers: authHeaders(cashierToken),
    });
    const currentShiftId = shiftRes.json().id;

    const allFiveIds = [g1Serial.id, ...g2Serials.map((s) => s.id)];
    const expectedTotal = (485000 + 490000 * 4).toFixed(4);
    const multiSerialSale = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders(cashierToken, { 'idempotency-key': generateUuidV7() }),
      payload: {
        registerId: reg01Id,
        shiftId: currentShiftId,
        lines: allFiveIds.map((sid) => ({
          productId: iphoneId,
          serialId: sid,
          quantity: '1.000000',
          uomCode: 'PCS',
          entrySource: 'BARCODE_SCAN',
        })),
        payments: [{ paymentMethod: 'CASH', amount: expectedTotal, tenderedAmount: expectedTotal }],
      },
    });
    expect(multiSerialSale.statusCode).toBe(201);
    const lineSerialIds = multiSerialSale.json().lines.map((l: { serialId: string }) => l.serialId);
    expect(new Set(lineSerialIds).size).toBe(5);

    // Post-checkout: wh1 reports 0 IN_STOCK, wh2 still reports 3 IN_STOCK, and Group 1 + Group 2 balances equal 0
    const posWh1After = (
      await app.inject({
        method: 'GET',
        url: `/v1/pos/products/search?warehouseId=${warehouseId}&q=IPHONE-18-PM`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(Number(posWh1After[0].availableQuantity)).toBe(0);

    const posWh2After = (
      await app.inject({
        method: 'GET',
        url: `/v1/pos/products/search?warehouseId=${wh2Id}&q=IPHONE-18-PM`,
        headers: authHeaders(cashierToken),
      })
    ).json();
    expect(Number(posWh2After[0].availableQuantity)).toBe(3);

    const groupsAfter = (
      await app.inject({
        method: 'GET',
        url: `/v1/inventory/serial-groups?warehouseId=${warehouseId}&productId=${iphoneId}`,
        headers: authHeaders(ownerToken),
      })
    ).json();
    for (const grp of groupsAfter.data) {
      expect(grp.remainingQuantity).toBe(0);
    }
  });
});
