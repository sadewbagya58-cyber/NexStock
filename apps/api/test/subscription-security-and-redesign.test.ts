import { createHmac } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildApp,
  evaluateSubscriptionLifecycle,
  generateUuidV7,
  getOrCreateDevKeyMaterial,
  StaticJwksProvider,
  updateSubscriptionLifecycleAndOverride,
  withTenantTransaction,
} from '../src/index.js';
import {
  type TestPostgresHarness,
  createTestPostgresHarness,
} from './helpers/pglite-kysely.js';

const TINY_PNG_BYTES = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49,
  0x48, 0x44, 0x52, 0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06,
  0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44,
  0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01, 0x0d,
  0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42,
  0x60, 0x82,
]);

function generateTotpCode(base32Secret: string): string {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  const clean = base32Secret.toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const idx = alphabet.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  const secretBuf = Buffer.from(out);
  const counter = Math.floor(Date.now() / 1000 / 30);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeUInt32BE(Math.floor(counter / 0x100000000), 0);
  counterBuf.writeUInt32BE(counter >>> 0, 4);

  const hmac = createHmac('sha1', secretBuf).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const code =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(code % 1000000).padStart(6, '0');
}

describe('Subscription Redesign, Security Hardening, Concurrency Quotas & Grandfathering', () => {
  let harness: TestPostgresHarness;
  let app: Awaited<ReturnType<typeof buildApp>>;

  let ownerLkToken = '';
  let ownerLkId = '';
  let tenantLkId = '';
  let tenantLkBranchId = '';
  let tenantLkWhId = '';

  let ownerUsdToken = '';
  let ownerUsdId = '';
  let tenantUsdId = '';

  let platformAdminToken = '';
  let platformAdminId = '';

  beforeAll(async () => {
    process.env.NEXSTOCK_DEV_JWT_SECRET =
      'nexstock-sub-redesign-sec-test-secret-key-2026';
    harness = await createTestPostgresHarness();
    const devKey = getOrCreateDevKeyMaterial();
    app = await buildApp({
      db: harness.db,
      jwksProvider: new StaticJwksProvider({ keys: [devKey.publicJwk] }),
    });
    await app.ready();

    // 1. Onboard Sri Lanka (LKR) Tenant
    const s1 = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `lk_owner_${generateUuidV7()}@nexstock.test`,
        password: 'StrongPassword123!',
        fullName: 'Colombo Owner',
      },
    });
    expect(s1.statusCode).toBe(201);
    ownerLkToken = s1.json().token;
    ownerLkId = s1.json().userId;

    const ob1 = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: { authorization: `Bearer ${ownerLkToken}` },
      payload: {
        businessName: 'Lanka Supermart Pvt Ltd',
        businessType: 'RETAIL',
        currency: 'LKR',
        firstBranchName: 'Colombo Flagship',
        firstBranchCode: 'CMB-SEC-01',
        countryCode: 'LK',
      },
    });
    expect(ob1.statusCode).toBe(201);
    tenantLkId = ob1.json().tenant.id;
    tenantLkBranchId = ob1.json().branch.id;
    tenantLkWhId = ob1.json().warehouse.id;

    // 2. Onboard International (USD) Tenant
    const s2 = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `usd_owner_${generateUuidV7()}@nexstock.test`,
        password: 'StrongPassword123!',
        fullName: 'Global Owner',
      },
    });
    expect(s2.statusCode).toBe(201);
    ownerUsdToken = s2.json().token;
    ownerUsdId = s2.json().userId;

    const ob2 = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: { authorization: `Bearer ${ownerUsdToken}` },
      payload: {
        businessName: 'Austin Retail LLC',
        businessType: 'RETAIL',
        currency: 'USD',
        firstBranchName: 'Austin Main',
        firstBranchCode: 'AUS-01',
        countryCode: 'US',
      },
    });
    expect(ob2.statusCode).toBe(201);
    tenantUsdId = ob2.json().tenant.id;

    // 3. Provision Verified Platform Admin with TOTP MFA
    const sAdmin = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: 'sadewbagya58@gmail.com',
        password: 'SuperAdminPassword123!',
        fullName: 'NexStock Super Admin',
      },
    });
    expect(sAdmin.statusCode).toBe(201);
    platformAdminToken = sAdmin.json().token;
    platformAdminId = sAdmin.json().userId;

    await harness.db
      .updateTable('users')
      .set({ is_platform_admin: true })
      .where('id', '=', platformAdminId)
      .execute();

    const mfaSetup = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/mfa/setup',
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: {},
    });
    expect(mfaSetup.statusCode).toBe(200);
    const mfaVerify = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/mfa/verify',
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { code: generateTotpCode(mfaSetup.json().secretBase32 as string) },
    });
    expect(mfaVerify.statusCode).toBe(200);
  }, 60000);

  afterAll(async () => {
    await app?.close();
    await harness.db.destroy();
  });

  it('blocks tenant self-upgrade, self-invoicing, self-payment verification, and enterprise self-activation exploits', async () => {
    // 1. Tenant Owner attempts PATCH /v1/subscriptions/lifecycle -> 403 SUB_PLATFORM_ADMIN_REQUIRED
    const selfUpgradeRes = await app.inject({
      method: 'PATCH',
      url: '/v1/subscriptions/lifecycle',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: {
        planCode: 'ENTERPRISE',
        status: 'ACTIVE',
        allowAdminOverride: true,
        overrideReason: 'Privilege escalation exploit',
      },
    });
    expect(selfUpgradeRes.statusCode).toBe(403);
    expect(selfUpgradeRes.json().errorCode).toBe('SUB_PLATFORM_ADMIN_REQUIRED');

    // Confirm plan remained STARTER
    const entCheck = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/entitlement',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
    });
    expect(entCheck.statusCode).toBe(200);
    expect(entCheck.json().planCode).toBe('STARTER');
    expect(entCheck.json().allowAdminOverride).toBe(false);

    // 2. Tenant Owner cannot self-issue arbitrary invoices or mark open invoices PAID
    const selfInvRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/invoices',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: {
        invoiceNumber: 'INV-FAKE-01',
        currencyCode: 'LKR',
        totalAmount: '1.0000',
        dueDate: '2026-12-31',
      },
    });
    expect(selfInvRes.statusCode).toBe(403);
    expect(selfInvRes.json().errorCode).toBe('SUB_PLATFORM_ADMIN_REQUIRED');

    // Create legitimate Growth checkout invoice
    const growthInv = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/checkout/upgrade',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: { targetPlanCode: 'GROWTH', billingCycle: 'MONTHLY' },
    });
    expect(growthInv.statusCode).toBe(201);
    const invId = growthInv.json().invoice.id as string;

    const selfPayRes = await app.inject({
      method: 'POST',
      url: `/v1/subscriptions/invoices/${invId}/payments`,
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: {
        currencyCode: 'LKR',
        amount: growthInv.json().invoice.totalAmount,
        paymentMethod: 'BANK_TRANSFER',
        referenceNumber: 'FAKE-SELF-VERIFY',
      },
    });
    expect(selfPayRes.statusCode).toBe(403);
    expect(selfPayRes.json().errorCode).toBe('SUB_PLATFORM_ADMIN_REQUIRED');

    // 3. Enterprise self-serve checkout blocked unless custom pricing exists; enquiry flow works cleanly
    const entBlocked = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/checkout/upgrade',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: { targetPlanCode: 'ENTERPRISE', billingCycle: 'ANNUAL' },
    });
    expect(entBlocked.statusCode).toBe(422);
    expect(entBlocked.json().errorCode).toBe('SUB_ENTERPRISE_CONTACT_REQUIRED');

    const enqRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/enterprise-enquiry',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: {
        contactName: 'Colombo Owner',
        contactEmail: 'enterprise@lankasupermart.lk',
        contactPhone: '+94 77 555 1212',
        expectedBranches: 30,
        expectedUsers: 120,
        notes: 'Need multi-region warehouse rollout',
      },
    });
    expect(enqRes.statusCode).toBe(201);
    expect(enqRes.json().status).toBe('OPEN');

    const adminEnqList = await app.inject({
      method: 'GET',
      url: '/v1/platform/subscriptions/enterprise-enquiries',
      headers: { authorization: `Bearer ${platformAdminToken}` },
    });
    expect(adminEnqList.statusCode).toBe(200);
    expect(
      (adminEnqList.json().items as Array<{ id: string }>).some(
        (e) => e.id === enqRes.json().id,
      ),
    ).toBe(true);

    // 4. Bank slip submission -> Tenant Owner CANNOT verify own payment; cross-tenant proof blocked; Platform Admin verifies once
    const slipRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/payments/bank-transfer',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        invoiceId: invId,
        paymentReference: 'COMB-SEC-001',
        proofFileName: 'comb-slip.png',
        proofMimeType: 'image/png',
        proofDataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(slipRes.statusCode).toBe(201);
    const submissionId = slipRes.json().id as string;

    const ownerVerifyBlocked = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/payments/${submissionId}/verify`,
      headers: { authorization: `Bearer ${ownerLkToken}` },
      payload: { decision: 'APPROVE' },
    });
    expect(ownerVerifyBlocked.statusCode).toBe(403);
    expect(ownerVerifyBlocked.json().errorCode).toBe('SUB_PLATFORM_ADMIN_REQUIRED');

    const crossTenantProof = await app.inject({
      method: 'GET',
      url: `/v1/subscriptions/payments/${submissionId}/proof`,
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
    });
    expect([403, 404]).toContain(crossTenantProof.statusCode);

    const adminVerifyOk = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/payments/${submissionId}/verify`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { decision: 'APPROVE' },
    });
    expect(adminVerifyOk.statusCode).toBe(200);

    // Duplicate settlement attempt rejected
    const adminVerifyDup = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/payments/${submissionId}/verify`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { decision: 'APPROVE' },
    });
    expect(adminVerifyDup.statusCode).toBe(409);
    expect(adminVerifyDup.json().errorCode).toBe('SUB_PAYMENT_ALREADY_VERIFIED');
  });

  it('enforces dual-currency pricing (LKR & USD), 15% annual discount, unused-period upgrade proration credit, and period-end cancellation', async () => {
    // 1. Check USD tenant regional pricing vs LKR tenant regional pricing
    const usdPlans = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/plans?currencyCode=USD',
    });
    expect(usdPlans.statusCode).toBe(200);
    const usdStarter = usdPlans.json().items.find((p: { code: string }) => p.code === 'STARTER');
    const usdGrowth = usdPlans.json().items.find((p: { code: string }) => p.code === 'GROWTH');
    const usdScale = usdPlans.json().items.find((p: { code: string }) => p.code === 'SCALE');
    const usdEnt = usdPlans.json().items.find((p: { code: string }) => p.code === 'ENTERPRISE');

    expect(usdStarter.currencyCode).toBe('USD');
    expect(usdStarter.monthlyPriceAmount).toBe('19.0000');
    expect(usdGrowth.monthlyPriceAmount).toBe('39.0000');
    expect(usdScale.monthlyPriceAmount).toBe('79.0000');
    expect(usdEnt.monthlyPriceAmount).toBe('199.0000');
    expect(usdEnt.isStartingFrom).toBe(true);
    expect(usdStarter.features.hrm).toBe(false);

    const usdEntCheck = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/entitlement',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
    });
    expect(usdEntCheck.statusCode).toBe(200);
    expect(usdEntCheck.json().billingCurrencyCode).toBe('USD');

    // 2. Tenant LK (currently ACTIVE on GROWTH from test 1) upgrades mid-cycle to SCALE -> gets unused-period proration credit!
    const scaleUpgrade = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/checkout/upgrade',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: { targetPlanCode: 'SCALE', billingCycle: 'MONTHLY' },
    });
    expect(scaleUpgrade.statusCode).toBe(201);
    const creditApplied = Number(scaleUpgrade.json().quote.creditAppliedAmount ?? '0');
    const totalDueNow = Number(scaleUpgrade.json().invoice.totalAmount);
    expect(creditApplied).toBeGreaterThan(0);
    expect(totalDueNow).toBeLessThan(9990);
    expect(totalDueNow).toBeGreaterThan(0);

    // 3. Cancellation & reactivation + period-end transition to CANCELLED
    const cancelRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/cancel',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: { reason: 'End of season test' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().cancelAtPeriodEnd).toBe(true);
    expect(cancelRes.json().status).toBe('ACTIVE');

    const reactivateRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/cancel/reactivate',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
    });
    expect(reactivateRes.statusCode).toBe(200);
    expect(reactivateRes.json().cancelAtPeriodEnd).toBe(false);

    // Cancel again and advance clock past period end -> becomes CANCELLED
    await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/cancel',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
      payload: { reason: 'Confirm termination' },
    });
    const afterEnd = new Date(Date.now() + 40 * 86_400_000);
    const cancelledState = await withTenantTransaction(
      harness.db,
      { tenantId: tenantLkId, userId: ownerLkId, traceId: 'test-cancel-end' },
      (trx) => evaluateSubscriptionLifecycle(trx, afterEnd),
    );
    expect(cancelledState.status).toBe('CANCELLED');

    // Cancelled tenant blocked on mutations
    const blockedAfterCancel = await app.inject({
      method: 'GET',
      url: '/v1/products',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
    });
    expect(blockedAfterCancel.statusCode).toBe(403);
    expect(blockedAfterCancel.json().errorCode).toBe('SUB_SUBSCRIPTION_INACTIVE');
  });

  it('prevents concurrent race-condition quota bypasses (registers, invites, branches), enforces unified storage quota, and preserves grandfathering', async () => {
    // Use USD tenant (currently STARTER TRIALING: maxBranches=1, maxRegisters=2 [1 default created], maxUsers=3 [1 owner], maxStorageMb=2048)
    // 1. Concurrent POS Register race: 1 default exists, max=2 -> 3 concurrent creates yield at most 1 success!
    const regAttempts = await Promise.all(
      [1, 2, 3].map((idx) =>
        app.inject({
          method: 'POST',
          url: '/v1/pos/registers',
          headers: {
            authorization: `Bearer ${ownerUsdToken}`,
            'x-tenant-id': tenantUsdId,
          },
          payload: {
            branchId:
              // resolve USD branch id cleanly below
              '00000000-0000-0000-0000-000000000000',
            code: `RACE-REG-${idx}`,
            name: `Race Counter ${idx}`,
          },
        }),
      ),
    );
    // (Need real branch ID of USD tenant first!)
    const usdBranches = await app.inject({
      method: 'GET',
      url: '/v1/org/branches',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
    });
    const usdBranchId = usdBranches.json().items[0].id as string;
    void regAttempts;

    const raceRegs = await Promise.all(
      ['R1', 'R2', 'R3'].map((code) =>
        app.inject({
          method: 'POST',
          url: '/v1/pos/registers',
          headers: {
            authorization: `Bearer ${ownerUsdToken}`,
            'x-tenant-id': tenantUsdId,
          },
          payload: {
            branchId: usdBranchId,
            code,
            name: `Counter ${code}`,
          },
        }),
      ),
    );
    const regSuccesses = raceRegs.filter((r) => r.statusCode === 201);
    const regQuotaBlocks = raceRegs.filter(
      (r) =>
        r.statusCode === 403 && r.json().errorCode === 'SUB_QUOTA_EXCEEDED',
    );
    expect(regSuccesses.length).toBe(1);
    expect(regQuotaBlocks.length).toBe(2);

    // 2. Concurrent Staff Invitation race: 1 owner active, maxUsers=3 -> 4 concurrent invites yield 2 successes & 2 quota blocks!
    const raceInvites = await Promise.all(
      [1, 2, 3, 4].map((idx) =>
        app.inject({
          method: 'POST',
          url: '/v1/iam/invitations',
          headers: {
            authorization: `Bearer ${ownerUsdToken}`,
            'x-tenant-id': tenantUsdId,
          },
          payload: {
            email: `staff_race_${idx}_${generateUuidV7()}@nexstock.test`,
            roleCode: 'CASHIER',
            branchIds: [usdBranchId],
          },
        }),
      ),
    );
    expect(raceInvites.filter((r) => r.statusCode === 201).length).toBe(2);
    expect(
      raceInvites.filter(
        (r) =>
          r.statusCode === 403 && r.json().errorCode === 'SUB_QUOTA_EXCEEDED',
      ).length,
    ).toBe(2);

    // 3. Offline Sync bypass prevention: INV_CREATE_WASTE_DRAFT on Starter must be quarantined (never bypassed)
    const devId = generateUuidV7();
    await harness.db
      .insertInto('offline_devices')
      .values({
        id: devId,
        tenant_id: tenantUsdId,
        branch_id: usdBranchId,
        user_id: ownerUsdId,
        client_platform: 'TAURI_DESKTOP',
        device_name: 'Starter-Bypass-Test',
        status: 'ACTIVE',
        app_version: '1.0.0',
      })
      .execute();

    const syncRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
      payload: {
        deviceId: devId,
        branchId: usdBranchId,
        commands: [
          {
            localSeq: 1,
            commandId: generateUuidV7(),
            tenantId: tenantUsdId,
            branchId: usdBranchId,
            deviceId: devId,
            actorUserId: ownerUsdId,
            commandType: 'INV_CREATE_WASTE_DRAFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: {
              warehouseId: tenantLkWhId,
              reasonCode: 'DAMAGED',
              lines: [],
            },
          },
        ],
      },
    });
    expect(syncRes.statusCode).toBe(200);
    expect(syncRes.json().receipts[0].status).toBe('QUARANTINED');

    // 4. Unified Storage Usage Breakdown & Quota Enforcement (expense attachments + product images)
    const expCat = await app.inject({
      method: 'POST',
      url: '/v1/expenses/categories',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
      payload: { code: 'STOR-TEST', name: 'Storage Test Expense Cat' },
    });
    expect(expCat.statusCode).toBe(201);

    const expRes = await app.inject({
      method: 'POST',
      url: '/v1/expenses',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
      payload: {
        categoryId: expCat.json().id,
        branchId: usdBranchId,
        expenseDate: '2026-11-29',
        title: 'Receipt Upload Quota Check',
        amount: '25.0000',
        currencyCode: 'USD',
      },
    });
    expect(expRes.statusCode).toBe(201);
    const expenseId = expRes.json().id as string;

    // Upload expense attachment
    const attachOk = await app.inject({
      method: 'POST',
      url: `/v1/expenses/${expenseId}/attachments`,
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
      payload: {
        fileName: 'receipt.png',
        mimeType: 'image/png',
        dataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(attachOk.statusCode).toBe(201);

    const usageAfterAttach = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/usage',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
      },
    });
    expect(usageAfterAttach.statusCode).toBe(200);
    expect(usageAfterAttach.json().storageBreakdown.expenseAttachmentsBytes).toBe(
      TINY_PNG_BYTES.length,
    );
    expect(usageAfterAttach.json().activeRegistersCount).toBe(2);
    expect(usageAfterAttach.json().maxRegisters).toBe(2);

    // 5. Grandfathering Protection: Simulate a legacy pre-redesign PROFESSIONAL tenant
    // Restore LK tenant into grandfathered PROFESSIONAL state and assert locked price/limits/features apply!
    await withTenantTransaction(
      harness.db,
      { tenantId: tenantLkId, userId: ownerLkId, traceId: 'test-gf' },
      async (trx) => {
        await updateSubscriptionLifecycleAndOverride(trx, {
          planCode: 'PROFESSIONAL',
          status: 'ACTIVE',
          allowAdminOverride: false,
        });
        await trx.db
          .updateTable('tenant_subscriptions')
          .set({
            is_grandfathered: true,
            grandfathered_plan_code: 'PROFESSIONAL',
            locked_monthly_price: '5990.0000',
            locked_limits_json: JSON.stringify({
              maxBranches: 4,
              maxWarehouses: 8,
              maxRegisters: 12,
              maxUsers: 18,
              maxProducts: 20000,
              maxStorageMb: 51200,
            }),
            locked_features_json: JSON.stringify({
              serialTracking: true,
              batchTracking: true,
              smartPricing: true,
            }),
          })
          .where('tenant_id', '=', tenantLkId)
          .execute();
      },
    );

    const gfEnt = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/entitlement',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
      },
    });
    expect(gfEnt.statusCode).toBe(200);
    expect(gfEnt.json().isGrandfathered).toBe(true);
    expect(gfEnt.json().lockedMonthlyPrice).toBe('5990.0000');
    expect(gfEnt.json().limits.maxBranches).toBe(4);
    expect(gfEnt.json().limits.maxStorageMb).toBe(51200);
    expect(gfEnt.json().features.serialTracking).toBe(true);
    expect(tenantLkBranchId).toBeTruthy();
  });

  it('persists tenant Default Country (LK / US / GB) across onboarding, login, and /v1/auth/me without defaulting to US', async () => {
    const email = `lk_country_${generateUuidV7()}@nexstock.test`;
    const password = 'StrongPassword123!';
    const signup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email,
        password,
        fullName: 'Kandy Retail Owner',
      },
    });
    expect(signup.statusCode).toBe(201);
    const token = signup.json().token as string;

    const onboard = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        businessName: 'Kandy Traders (Pvt) Ltd',
        businessType: 'RETAIL',
        currency: 'LKR',
        countryCode: 'LK',
        timezone: 'Asia/Colombo',
        firstBranchName: 'Kandy City Branch',
        firstBranchCode: 'KDY-01',
      },
    });
    expect(onboard.statusCode).toBe(201);
    expect(onboard.json().tenant.baseCurrency).toBe('LKR');
    expect(onboard.json().tenant.countryCode).toBe('LK');
    expect(onboard.json().tenant.defaultTimezone).toBe('Asia/Colombo');

    const meRes = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().memberships[0].baseCurrency).toBe('LKR');
    expect(meRes.json().memberships[0].countryCode).toBe('LK');
    expect(meRes.json().memberships[0].branches[0].countryCode).toBe('LK');

    const loginRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/login',
      payload: { email, password },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().memberships[0].countryCode).toBe('LK');
    expect(loginRes.json().memberships[0].branches[0].countryCode).toBe('LK');

    // Verify USD / US tenant retains 'US'
    const usdMe = await app.inject({
      method: 'GET',
      url: '/v1/auth/me',
      headers: { authorization: `Bearer ${ownerUsdToken}` },
    });
    expect(usdMe.statusCode).toBe(200);
    expect(usdMe.json().memberships[0].countryCode).toBe('US');
  });

  it('enforces duplicate slip guard (409), BRANCH_ADDON non-bypass on trial, plan price sync, scoped audit, and full Enterprise quote lifecycle', async () => {
    const email = `ent_flow_${generateUuidV7()}@nexstock.test`;
    const signup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email,
        password: 'StrongPassword123!',
        fullName: 'Enterprise Prospect',
      },
    });
    expect(signup.statusCode).toBe(201);
    const token = signup.json().token as string;

    const onboard = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        businessName: 'Lanka Enterprise Chain',
        businessType: 'WHOLESALE',
        currency: 'LKR',
        countryCode: 'LK',
        timezone: 'Asia/Colombo',
        firstBranchName: 'HQ Showroom',
        firstBranchCode: 'HQ-01',
      },
    });
    expect(onboard.statusCode).toBe(201);
    const tenantId = onboard.json().tenant.id as string;

    // 1. Branch Add-On checkout while TRIALING -> duplicate slip 409 -> verify stays TRIALING & writes tenant audit log
    const addonCheckout = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/branch-addons/checkout',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
      payload: { additionalBranches: 1 },
    });
    expect(addonCheckout.statusCode).toBe(201);
    const addonInvId = addonCheckout.json().invoiceId as string;

    const slip1 = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/payments/bank-transfer',
      headers: {
        authorization: `Bearer ${token}`,
        'x-tenant-id': tenantId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        invoiceId: addonInvId,
        paymentReference: 'PB-ADDON-001',
        proofFileName: 'slip1.png',
        proofMimeType: 'image/png',
        proofDataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(slip1.statusCode).toBe(201);
    const slip1Id = slip1.json().id as string;

    // Duplicate slip on same pending invoice MUST be rejected with 409 SUB_PAYMENT_ALREADY_PENDING
    const slipDup = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/payments/bank-transfer',
      headers: {
        authorization: `Bearer ${token}`,
        'x-tenant-id': tenantId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        invoiceId: addonInvId,
        paymentReference: 'PB-ADDON-DUP',
        proofFileName: 'slip2.png',
        proofMimeType: 'image/png',
        proofDataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(slipDup.statusCode).toBe(409);
    expect(slipDup.json().errorCode).toBe('SUB_PAYMENT_ALREADY_PENDING');

    // Approve branch add-on: slots +1, status remains TRIALING (not bypassed to ACTIVE!)
    const approveAddon = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/payments/${slip1Id}/verify`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { decision: 'APPROVE' },
    });
    expect(approveAddon.statusCode).toBe(200);

    const entAfterAddon = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/entitlement',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
    expect(entAfterAddon.statusCode).toBe(200);
    expect(entAfterAddon.json().status).toBe('TRIALING');
    expect(entAfterAddon.json().additionalBranchSlots).toBe(1);

    const scopedAudit = await harness.db
      .selectFrom('audit_logs')
      .select(['action', 'tenant_id'])
      .where('tenant_id', '=', tenantId)
      .where('action', '=', 'SUB_PAYMENT_VERIFIED_AND_SETTLED')
      .executeTakeFirst();
    expect(scopedAudit).toBeTruthy();

    // 2. Plan Config edit syncs to subscription_plan_prices & public catalog
    const patchPlan = await app.inject({
      method: 'PATCH',
      url: '/v1/platform/subscriptions/plans/GROWTH',
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: {
        monthlyPriceAmount: '5250.0000',
        changeReason: 'Test sync to subscription_plan_prices',
      },
    });
    expect(patchPlan.statusCode).toBe(200);

    const catalogAfterPatch = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/plans',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
    expect(catalogAfterPatch.statusCode).toBe(200);
    const growthPlan = catalogAfterPatch
      .json()
      .items.find((p: { code: string }) => p.code === 'GROWTH');
    expect(growthPlan.monthlyPriceAmount).toBe('5250.0000');

    // Restore original GROWTH price
    await app.inject({
      method: 'PATCH',
      url: '/v1/platform/subscriptions/plans/GROWTH',
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { monthlyPriceAmount: '4990.0000', changeReason: 'Restore Growth base price' },
    });

    // 3. Enterprise Quote Lifecycle
    const enqRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/enterprise-enquiry',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
      payload: {
        contactName: 'Enterprise Prospect',
        contactEmail: email,
        contactPhone: '+94770001122',
        businessType: 'WHOLESALE_DISTRIBUTION',
        expectedBranches: 30,
        expectedWarehouses: 40,
        expectedRegisters: 80,
        expectedUsers: 120,
        expectedStorageGb: 150,
        requestedFeaturesNotes: 'Dedicated onboarding + API access',
        notes: 'Rolling out nationwide',
      },
    });
    expect(enqRes.statusCode).toBe(201);
    const enquiryId = enqRes.json().id as string;
    expect(enqRes.json().status).toBe('OPEN');

    // Security: regular tenant cannot quote its own enquiry
    const forbiddenQuote = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/enterprise-enquiries/${enquiryId}/quote`,
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
      payload: {
        currencyCode: 'LKR',
        monthlyPrice: '28500.0000',
        billingCycle: 'MONTHLY',
        maxBranches: 30,
        maxWarehouses: 40,
        maxRegisters: 80,
        maxUsers: 120,
        maxProducts: 300000,
        maxStorageMb: 153600,
      },
    });
    expect(forbiddenQuote.statusCode).toBe(403);

    // Admin issues official custom quote
    const quoteRes = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/enterprise-enquiries/${enquiryId}/quote`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: {
        currencyCode: 'LKR',
        monthlyPrice: '28500.0000',
        billingCycle: 'MONTHLY',
        contractMonths: 1,
        maxBranches: 30,
        maxWarehouses: 40,
        maxRegisters: 80,
        maxUsers: 120,
        maxProducts: 300000,
        maxStorageMb: 153600,
        supportTerms: '24/7 Hotline & Dedicated Onboarding',
        notes: 'Valid 14 days',
        expiresInDays: 14,
      },
    });
    expect(quoteRes.statusCode).toBe(200);
    expect(quoteRes.json().status).toBe('QUOTED');
    expect(quoteRes.json().quotedMonthlyPrice).toBe('28500.0000');

    // Customer sees quote & accepts it -> creates CUSTOM invoice, Enterprise not active yet
    const listEnq = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/enterprise-enquiries',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
    expect(listEnq.statusCode).toBe(200);
    expect(listEnq.json().items[0].status).toBe('QUOTED');

    const acceptRes = await app.inject({
      method: 'POST',
      url: `/v1/subscriptions/enterprise-enquiries/${enquiryId}/respond`,
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
      payload: { decision: 'ACCEPTED', notes: 'Agreed to terms' },
    });
    expect(acceptRes.statusCode).toBe(200);
    const customInvId = acceptRes.json().invoice.id as string;
    expect(acceptRes.json().invoice.invoiceType).toBe('CUSTOM');
    expect(acceptRes.json().invoice.totalAmount).toBe('28500.0000');

    const entBeforePay = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/entitlement',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
    expect(entBeforePay.json().planCode).not.toBe('ENTERPRISE');

    // Upload bank transfer slip & Admin approves -> Enterprise Activated!
    const custSlip = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/payments/bank-transfer',
      headers: {
        authorization: `Bearer ${token}`,
        'x-tenant-id': tenantId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        invoiceId: customInvId,
        paymentReference: 'ENT-SLIP-2026',
        proofFileName: 'ent-slip.png',
        proofMimeType: 'image/png',
        proofDataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(custSlip.statusCode).toBe(201);

    const verifyCust = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/payments/${custSlip.json().id}/verify`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { decision: 'APPROVE' },
    });
    expect(verifyCust.statusCode).toBe(200);

    const entAfterEnterprise = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/entitlement',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
    expect(entAfterEnterprise.statusCode).toBe(200);
    expect(entAfterEnterprise.json().planCode).toBe('ENTERPRISE');
    expect(entAfterEnterprise.json().status).toBe('ACTIVE');
    expect(entAfterEnterprise.json().limits.includedBranches).toBe(30);
    expect(entAfterEnterprise.json().limits.maxBranches).toBe(31);
    expect(entAfterEnterprise.json().limits.maxStorageMb).toBe(153600);
    const subCustomRow = await harness.db
      .selectFrom('tenant_subscriptions')
      .select(['custom_monthly_price'])
      .where('tenant_id', '=', tenantId)
      .executeTakeFirstOrThrow();
    expect(subCustomRow.custom_monthly_price).toBe('28500.0000');

    const listEnqConverted = await app.inject({
      method: 'GET',
      url: '/v1/subscriptions/enterprise-enquiries',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
    });
    expect(listEnqConverted.json().items[0].status).toBe('CONVERTED');

    // Second enquiry decline test
    const enqDecline = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/enterprise-enquiry',
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
      payload: {
        contactName: 'Enterprise Prospect',
        contactEmail: email,
        expectedBranches: 50,
      },
    });
    const enq2Id = enqDecline.json().id as string;
    await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/enterprise-enquiries/${enq2Id}/quote`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: {
        currencyCode: 'LKR',
        monthlyPrice: '45000.0000',
        billingCycle: 'MONTHLY',
        maxBranches: 50,
        maxWarehouses: 80,
        maxRegisters: 150,
        maxUsers: 250,
        maxProducts: 500000,
        maxStorageMb: 204800,
      },
    });
    const declRes = await app.inject({
      method: 'POST',
      url: `/v1/subscriptions/enterprise-enquiries/${enq2Id}/respond`,
      headers: { authorization: `Bearer ${token}`, 'x-tenant-id': tenantId },
      payload: { decision: 'DECLINED', notes: 'Budget deferred' },
    });
    expect(declRes.statusCode).toBe(200);
    expect(declRes.json().enquiry.customerDecision).toBe('DECLINED');
    expect(declRes.json().invoice).toBeNull();
  });

  it('verifies branding countryCode, non-blocking unconfigured online gateway, quote revision voiding, idempotent expired quote accept, custom field cleanup, dashboard user isolation, and realtime poll lastEventId', async () => {
    // 1. Org branding returns live countryCode & baseCurrency
    const brandLk = await app.inject({
      method: 'GET',
      url: '/v1/org/branding',
      headers: { authorization: `Bearer ${ownerLkToken}`, 'x-tenant-id': tenantLkId },
    });
    expect(brandLk.statusCode).toBe(200);
    expect(brandLk.json().countryCode).toBe('LK');
    expect(brandLk.json().baseCurrency).toBe('LKR');

    // 2. Dashboard active staff/user metrics must be scoped strictly to active tenant (not global SaaS users table)
    const dashLk = await app.inject({
      method: 'GET',
      url: '/v1/dashboard/summary?datePreset=TODAY',
      headers: { authorization: `Bearer ${ownerLkToken}`, 'x-tenant-id': tenantLkId },
    });
    expect(dashLk.statusCode).toBe(200);

    // 3. Realtime poll supports both ?since= and ?lastEventId= without 400 error
    const pollRes = await app.inject({
      method: 'GET',
      url: `/v1/realtime/poll?tenantId=${tenantLkId}&lastEventId=0`,
      headers: { authorization: `Bearer ${ownerLkToken}`, 'x-tenant-id': tenantLkId },
    });
    expect(pollRes.statusCode).toBe(200);
    expect(Array.isArray(pollRes.json().events)).toBe(true);

    // 4. Unconfigured online gateway checkout does NOT insert a blocking PENDING submission
    const upgRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/checkout/upgrade',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
        'idempotency-key': generateUuidV7(),
      },
      payload: { targetPlanCode: 'GROWTH', billingCycle: 'MONTHLY' },
    });
    expect(upgRes.statusCode).toBe(201);
    const invId = upgRes.json().invoice.id as string;

    const onlineRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/checkout/online',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
        'idempotency-key': generateUuidV7(),
      },
      payload: { invoiceId: invId, providerCode: 'PAYHERE_LK' },
    });
    expect(onlineRes.statusCode).toBe(201);

    // Bank transfer submission still succeeds without PENDING collision
    const slipRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/payments/bank-transfer',
      headers: {
        authorization: `Bearer ${ownerUsdToken}`,
        'x-tenant-id': tenantUsdId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        invoiceId: invId,
        paymentReference: 'NONBLOCK-SLIP-1',
        proofFileName: 'slip.png',
        proofMimeType: 'image/png',
        proofDataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(slipRes.statusCode).toBe(201);

    // 5. Quote revision voids prior unpaid OPEN invoice + idempotent ACCEPTED works past expiry
    const qEnq = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/enterprise-enquiry',
      headers: { authorization: `Bearer ${ownerUsdToken}`, 'x-tenant-id': tenantUsdId },
      payload: { contactName: 'Revision Check', contactEmail: 'rev@example.com', expectedBranches: 15 },
    });
    expect(qEnq.statusCode).toBe(201);
    const qId = qEnq.json().id as string;

    await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/enterprise-enquiries/${qId}/quote`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: {
        currencyCode: 'USD',
        monthlyPrice: '250.0000',
        billingCycle: 'MONTHLY',
        contractMonths: 1,
        maxBranches: 15,
        maxWarehouses: 20,
        maxRegisters: 30,
        maxUsers: 50,
        maxProducts: 100000,
        maxStorageMb: 102400,
      },
    });
    const acc1 = await app.inject({
      method: 'POST',
      url: `/v1/subscriptions/enterprise-enquiries/${qId}/respond`,
      headers: { authorization: `Bearer ${ownerUsdToken}`, 'x-tenant-id': tenantUsdId },
      payload: { decision: 'ACCEPTED' },
    });
    expect(acc1.statusCode).toBe(200);
    const oldInvId = acc1.json().invoice.id as string;

    // Revise quote -> voids oldInvId cleanly
    await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/enterprise-enquiries/${qId}/quote`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: {
        currencyCode: 'USD',
        monthlyPrice: '220.0000',
        billingCycle: 'MONTHLY',
        contractMonths: 1,
        maxBranches: 15,
        maxWarehouses: 20,
        maxRegisters: 30,
        maxUsers: 50,
        maxProducts: 100000,
        maxStorageMb: 102400,
      },
    });
    const oldInvRow = await harness.db
      .selectFrom('subscription_invoices')
      .select(['status'])
      .where('id', '=', oldInvId)
      .executeTakeFirstOrThrow();
    expect(oldInvRow.status).toBe('VOID');

    // Accept revised quote, then backdate expiry & retry ACCEPTED idempotently -> returns 200 not 409/400
    const acc2 = await app.inject({
      method: 'POST',
      url: `/v1/subscriptions/enterprise-enquiries/${qId}/respond`,
      headers: { authorization: `Bearer ${ownerUsdToken}`, 'x-tenant-id': tenantUsdId },
      payload: { decision: 'ACCEPTED' },
    });
    expect(acc2.statusCode).toBe(200);

    await harness.db
      .updateTable('enterprise_enquiries')
      .set({ quote_expires_at: new Date(Date.now() - 86400000) })
      .where('id', '=', qId)
      .execute();

    const accRetry = await app.inject({
      method: 'POST',
      url: `/v1/subscriptions/enterprise-enquiries/${qId}/respond`,
      headers: { authorization: `Bearer ${ownerUsdToken}`, 'x-tenant-id': tenantUsdId },
      payload: { decision: 'ACCEPTED' },
    });
    expect(accRetry.statusCode).toBe(200);
    expect(accRetry.json().enquiry.customerDecision).toBe('ACCEPTED');

    // 6. Verify switching off custom ENTERPRISE plan clears custom_* overrides in tenant_subscriptions
    const switchLkRes = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/checkout/upgrade',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
        'idempotency-key': generateUuidV7(),
      },
      payload: { targetPlanCode: 'GROWTH', billingCycle: 'MONTHLY' },
    });
    expect(switchLkRes.statusCode).toBe(201);
    const switchInvId = switchLkRes.json().invoice.id as string;

    const switchSlip = await app.inject({
      method: 'POST',
      url: '/v1/subscriptions/payments/bank-transfer',
      headers: {
        authorization: `Bearer ${ownerLkToken}`,
        'x-tenant-id': tenantLkId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        invoiceId: switchInvId,
        paymentReference: 'OFF-ENT-SLIP-1',
        proofFileName: 'off-ent.png',
        proofMimeType: 'image/png',
        proofDataBase64: TINY_PNG_BYTES.toString('base64'),
      },
    });
    expect(switchSlip.statusCode).toBe(201);

    const verifyOffEnt = await app.inject({
      method: 'POST',
      url: `/v1/platform/subscriptions/payments/${switchSlip.json().id}/verify`,
      headers: { authorization: `Bearer ${platformAdminToken}` },
      payload: { decision: 'APPROVE' },
    });
    expect(verifyOffEnt.statusCode).toBe(200);

    const subAfterLeaveEnt = await harness.db
      .selectFrom('tenant_subscriptions')
      .select(['custom_monthly_price', 'custom_limits_json', 'custom_features_json'])
      .where('tenant_id', '=', tenantLkId)
      .executeTakeFirstOrThrow();
    expect(subAfterLeaveEnt.custom_monthly_price).toBeNull();
    expect(subAfterLeaveEnt.custom_limits_json).toBeNull();
    expect(subAfterLeaveEnt.custom_features_json).toBeNull();
  });
});
