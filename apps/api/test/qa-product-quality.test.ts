import { type KeyObject, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  DEFAULT_SUPABASE_JWT_AUDIENCE,
  DEFAULT_SUPABASE_JWT_ISSUER,
  StaticJwksProvider,
  type SupabaseJwk,
  buildApp,
  generateUuidV7,
} from '../src/index.js';
import {
  type TestPostgresHarness,
  createTestPostgresHarness,
} from './helpers/pglite-kysely.js';

interface TestEs256KeyMaterial {
  readonly kid: string;
  readonly privateKey: KeyObject;
  readonly publicJwk: SupabaseJwk;
}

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

describe('@nexstock/api — QA Product Quality, Branch Contact, Receipt Hydration & Cash Refund Reconciliation', () => {
  let harness: TestPostgresHarness;
  let app: Awaited<ReturnType<typeof buildApp>>;

  const primaryKey = createTestEs256KeyMaterial('qa-product-quality-key-1');
  const jwksProvider = new StaticJwksProvider({
    keys: [primaryKey.publicJwk],
  });

  const OWNER_ID = '0192f100-0000-7000-8000-000000000001';
  let ownerToken: string;

  let tenantId: string;
  let branchId: string;
  let warehouseId: string;
  let registerId: string;
  let productId: string;

  const issueToken = (userId: string, email: string) =>
    signEs256Jwt(primaryKey, {
      iss: DEFAULT_SUPABASE_JWT_ISSUER,
      aud: DEFAULT_SUPABASE_JWT_AUDIENCE,
      sub: userId,
      email,
      iat: Math.floor(Date.now() / 1000) - 60,
      nbf: Math.floor(Date.now() / 1000) - 60,
      exp: Math.floor(Date.now() / 1000) + 7200,
    });

  const authHeaders = (extra?: Record<string, string>) => ({
    authorization: `Bearer ${ownerToken}`,
    'x-tenant-id': tenantId,
    ...extra,
  });

  beforeAll(async () => {
    harness = await createTestPostgresHarness();
    app = await buildApp({ db: harness.db, jwksProvider });
    ownerToken = issueToken(OWNER_ID, 'owner@qa-quality.test');
  });

  afterAll(async () => {
    if (app) await app.close();
    if (harness?.db) await harness.db.destroy();
  });

  it('1. #12 & #13: onboards business with first branch phone & address, persists branch metadata, and hydrates POS receipts + sync snapshot', async () => {
    const obRes = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        businessName: 'Apex Quality Goods',
        businessType: 'RETAIL',
        currency: 'USD',
        countryCode: 'US',
        timezone: 'America/New_York',
        firstBranchName: 'Downtown Flagship',
        firstBranchCode: 'DT-01',
        firstBranchPhone: '+1 555 234 5678',
        firstBranchAddress: '450 Market St, Suite 200',
      },
    });
    expect(obRes.statusCode).toBe(201);
    const obBody = obRes.json();
    tenantId = obBody.tenant.id;
    branchId = obBody.branch.id;
    warehouseId = obBody.warehouse.id;
    registerId = obBody.register.id;

    // Branches list must immediately expose phone, address, and isMainBranch
    const branchesRes = await app.inject({
      method: 'GET',
      url: '/v1/org/branches',
      headers: authHeaders(),
    });
    expect(branchesRes.statusCode).toBe(200);
    const branches = branchesRes.json().items ?? branchesRes.json();
    const firstBranch = branches.find((b: { id: string }) => b.id === branchId);
    expect(firstBranch).toBeTruthy();
    expect(firstBranch.phone).toBe('+1 555 234 5678');
    expect(firstBranch.address).toBe('450 Market St, Suite 200');
    expect(firstBranch.isMainBranch).toBe(true);

    // Sync catalog snapshot must include branch phone & address for offline receipts
    const syncRes = await app.inject({
      method: 'GET',
      url: `/v1/sync/catalog-pricing?branchId=${branchId}`,
      headers: authHeaders(),
    });
    expect(syncRes.statusCode).toBe(200);
    const syncBranch = (syncRes.json().branches ?? []).find(
      (b: { id: string }) => b.id === branchId,
    );
    expect(syncBranch).toBeTruthy();
    expect(syncBranch.phone).toBe('+1 555 234 5678');
    expect(syncBranch.address).toBe('450 Market St, Suite 200');
  });

  it('2. #8, #9, #10 & #13: end-to-end receipt branch contact, partial/full return visibility, drawer cash refund reconciliation, deferred pending settle, and zero report double-counting', async () => {
    // Seed product & stock
    const prodRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: {
        sku: 'QA-RET-01',
        name: 'Specialty Coffee Tin',
        baseUom: 'PCS',
        purchaseCost: '40.0000',
        sellingPrice: '100.0000',
        trackInventory: true,
      },
    });
    expect(prodRes.statusCode).toBe(201);
    productId = prodRes.json().id;

    const stockIn = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: {
        branchId,
        warehouseId,
        productId,
        movementType: 'STOCK_IN',
        quantity: '10.000000',
        unitCost: '40.0000',
      },
    });
    expect(stockIn.statusCode).toBe(201);

    // Open Shift 1 with Opening Float 500.00
    const openShift1 = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: {
        registerId,
        openingCashFloat: '500.0000',
      },
    });
    expect(openShift1.statusCode).toBe(201);
    const shift1Id = openShift1.json().id;

    // Checkout POS Sale: 2 PCS @ 100.00 = 200.00 CASH
    const saleRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: {
        registerId,
        shiftId: shift1Id,
        lines: [{ productId, quantity: '2.000000', uomCode: 'PCS' }],
        payments: [{ paymentMethod: 'CASH', amount: '200.0000', tenderedAmount: '200.0000' }],
      },
    });
    expect(saleRes.statusCode).toBe(201);
    const sale = saleRes.json();

    // Receipt must expose branch phone & address
    const receiptRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales/${sale.id}/receipt`,
      headers: authHeaders(),
    });
    expect(receiptRes.statusCode).toBe(200);
    expect(receiptRes.json().branchName).toBe('Downtown Flagship');
    expect(receiptRes.json().branchAddress).toBe('450 Market St, Suite 200');
    expect(receiptRes.json().branchPhone).toBe('+1 555 234 5678');

    // Verify listSales shows NOT_RETURNED before return
    const salesBefore = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales?branchId=${branchId}`,
      headers: authHeaders(),
    });
    expect(salesBefore.statusCode).toBe(200);
    const listedBefore = salesBefore.json().find((s: { id: string }) => s.id === sale.id);
    expect(listedBefore.returnStatus).toBe('NOT_RETURNED');
    expect(listedBefore.returnsCount).toBe(0);
    expect(listedBefore.netGrandTotal).toBe('200.0000');

    // Process Partial Cash Return: 1 PCS @ 100.00 during open Shift 1
    const ret1Res = await app.inject({
      method: 'POST',
      url: `/v1/pos/sales/${sale.id}/returns`,
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: {
        reason: 'Customer returned 1 tin unopened',
        refundMethod: 'CASH',
        shiftId: shift1Id,
        registerId,
        lines: [
          {
            invoiceLineId: sale.lines[0].id,
            returnQty: '1.000000',
            restockCondition: 'RESELLABLE',
          },
        ],
      },
    });
    expect(ret1Res.statusCode).toBe(201);
    const ret1 = ret1Res.json();
    expect(ret1.refundStatus).toBe('PAID');
    expect(ret1.shiftId).toBe(shift1Id);
    expect(ret1.cashAdjustmentId).toBeTruthy();

    // Verify live active shift reconciliation deducts Cash Refund 100.00 -> Expected = 500 + 200 - 100 = 600
    const activeShiftAfter = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${registerId}`,
      headers: authHeaders(),
    });
    expect(activeShiftAfter.statusCode).toBe(200);
    expect(activeShiftAfter.json().cashSales).toBe('200.0000');
    expect(activeShiftAfter.json().cashRefunds).toBe('100.0000');
    expect(activeShiftAfter.json().expectedClosingCash).toBe('600.0000');

    // Verify shift list also reports live expectedClosingCash for OPEN shift
    const shiftListAfter = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts?branchId=${branchId}`,
      headers: authHeaders(),
    });
    expect(shiftListAfter.statusCode).toBe(200);
    const listedOpenShift = shiftListAfter.json().find((s: { id: string }) => s.id === shift1Id);
    expect(listedOpenShift.expectedClosingCash).toBe('600.0000');

    // Verify Business Report does NOT double-count CASH_REFUND in cashOutflows
    const todayStr = new Date().toISOString().slice(0, 10);
    const repRes = await app.inject({
      method: 'GET',
      url: `/v1/reports/business?startDate=${todayStr}&endDate=${todayStr}&branchId=${branchId}`,
      headers: authHeaders(),
    });
    expect(repRes.statusCode).toBe(200);
    expect(Number(repRes.json().financialExpense.summary.cashOutflows)).toBe(100);

    // Verify listSales + listPosReturnsForSale expose return status & audit metadata
    const salesPartial = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales?branchId=${branchId}`,
      headers: authHeaders(),
    });
    const listedPartial = salesPartial.json().find((s: { id: string }) => s.id === sale.id);
    expect(listedPartial.returnStatus).toBe('PARTIALLY_RETURNED');
    expect(listedPartial.returnsCount).toBe(1);
    expect(listedPartial.totalReturnedAmount).toBe('100.0000');
    expect(listedPartial.netGrandTotal).toBe('100.0000');

    const retHistoryRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales/${sale.id}/returns`,
      headers: authHeaders(),
    });
    expect(retHistoryRes.statusCode).toBe(200);
    expect(retHistoryRes.json()[0].createdByUserName).toBeTruthy();
    expect(retHistoryRes.json()[0].refundStatus).toBe('PAID');
    expect(retHistoryRes.json()[0].cashAdjustmentId).toBe(ret1.cashAdjustmentId);

    // Close Shift 1 with exact expected 600.00
    const closeShift1 = await app.inject({
      method: 'POST',
      url: `/v1/pos/shifts/${shift1Id}/close`,
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: { countedClosingCash: '600.0000' },
    });
    expect(closeShift1.statusCode).toBe(200);
    expect(closeShift1.json().cashVariance).toBe('0.0000');

    // Return remaining 1 PCS via CASH while NO shift is open -> status PENDING
    const ret2Res = await app.inject({
      method: 'POST',
      url: `/v1/pos/sales/${sale.id}/returns`,
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: {
        reason: 'Remaining tin returned after shift closed',
        refundMethod: 'CASH',
        deferRefundPayout: true,
        lines: [
          {
            invoiceLineId: sale.lines[0].id,
            returnQty: '1.000000',
            restockCondition: 'PENDING_INSPECTION',
          },
        ],
      },
    });
    expect(ret2Res.statusCode).toBe(201);
    const ret2 = ret2Res.json();
    expect(ret2.refundStatus).toBe('PENDING');
    expect(ret2.cashAdjustmentId).toBeNull();

    // Settling before opening a shift fails cleanly with 409 POS_NO_ACTIVE_SHIFT
    const settleFail = await app.inject({
      method: 'POST',
      url: `/v1/pos/returns/${ret2.id}/settle-refund`,
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: { refundMethod: 'CASH' },
    });
    expect(settleFail.statusCode).toBe(409);
    expect(settleFail.json().errorCode).toBe('POS_NO_ACTIVE_SHIFT');

    // Open Shift 2 (float 300.00) and settle Pending Refund -> drawer drops to 200.00
    const openShift2 = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: { registerId, openingCashFloat: '300.0000' },
    });
    expect(openShift2.statusCode).toBe(201);
    const shift2Id = openShift2.json().id;

    const settleKey = randomUUID();
    const settleOk = await app.inject({
      method: 'POST',
      url: `/v1/pos/returns/${ret2.id}/settle-refund`,
      headers: authHeaders({ 'idempotency-key': settleKey }),
      payload: { shiftId: shift2Id, registerId, refundMethod: 'CASH' },
    });
    expect(settleOk.statusCode).toBe(200);
    expect(settleOk.json().refundStatus).toBe('PAID');
    expect(settleOk.json().shiftId).toBe(shift2Id);
    expect(settleOk.json().cashAdjustmentId).toBeTruthy();

    // Duplicate settle attempt with new key fails 409 POS_RETURN_ALREADY_SETTLED
    const settleDup = await app.inject({
      method: 'POST',
      url: `/v1/pos/returns/${ret2.id}/settle-refund`,
      headers: authHeaders({ 'idempotency-key': randomUUID() }),
      payload: { shiftId: shift2Id, registerId, refundMethod: 'CASH' },
    });
    expect(settleDup.statusCode).toBe(409);
    expect(settleDup.json().errorCode).toBe('POS_RETURN_ALREADY_SETTLED');

    const activeShift2 = await app.inject({
      method: 'GET',
      url: `/v1/pos/shifts/active?registerId=${registerId}`,
      headers: authHeaders(),
    });
    expect(activeShift2.json().cashRefunds).toBe('100.0000');
    expect(activeShift2.json().expectedClosingCash).toBe('200.0000');

    // Invoice list must now show FULLY_RETURNED & hasPendingInspection=true
    const salesFull = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales?branchId=${branchId}`,
      headers: authHeaders(),
    });
    const listedFull = salesFull.json().find((s: { id: string }) => s.id === sale.id);
    expect(listedFull.returnStatus).toBe('FULLY_RETURNED');
    expect(listedFull.returnsCount).toBe(2);
    expect(listedFull.totalReturnedAmount).toBe('200.0000');
    expect(listedFull.netGrandTotal).toBe('0.0000');
    expect(listedFull.hasPendingInspection).toBe(true);
  });
});
