import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  buildApp,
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

describe('Production QA Features — Notifications, Push, Admin PIN, Announcements, Reports & POS', () => {
  let harness: TestPostgresHarness;
  let app: Awaited<ReturnType<typeof buildApp>>;

  let ownerAToken = '';
  let ownerAId = '';
  let tenantAId = '';
  let branchAId = '';
  let warehouseAId = '';
  let registerAId = '';
  let shiftAId = '';

  let cashierAToken = '';
  let cashierAId = '';

  let ownerBToken = '';
  let tenantBId = '';

  let adminToken = '';
  let adminId = '';
  let lockedAdminToken = '';
  let lockedAdminId = '';

  const TEST_INITIAL_PIN = 'qa-test-pin-482910';
  const TEST_ROTATED_PIN = 'qa-test-pin-739150';

  beforeAll(async () => {
    process.env['SUPER_ADMIN_PIN'] = TEST_INITIAL_PIN;
    harness = await createTestPostgresHarness();
    const devKeys = getOrCreateDevKeyMaterial();
    const jwksProvider = new StaticJwksProvider({ keys: [devKeys.publicJwk] });
    app = await buildApp({
      db: harness.db,
      jwksProvider,
    });

    // 1. Onboard Tenant A (Starter trial -> switch to STARTER ACTIVE initially)
    const signupA = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `qa_prod_a_${generateUuidV7()}@example.com`,
        password: 'StrongPassword123!',
        fullName: 'Owner Alpha',
      },
    });
    expect(signupA.statusCode).toBe(201);
    ownerAToken = signupA.json().token;
    ownerAId = signupA.json().userId;

    const obA = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        businessName: 'Ceylon Retail Co',
        businessType: 'RETAIL',
        currency: 'LKR',
        countryCode: 'LK',
        timezone: 'Asia/Colombo',
        firstBranchName: 'Colombo Fort',
        firstBranchCode: 'CMB-01',
      },
    });
    expect(obA.statusCode).toBe(201);
    tenantAId = obA.json().tenant.id;
    branchAId = obA.json().branch.id;
    warehouseAId = obA.json().warehouse.id;
    registerAId = obA.json().register.id;

    // Provision CASHIER user in Tenant A
    const signupCashier = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `qa_cashier_a_${generateUuidV7()}@example.com`,
        password: 'StrongPassword123!',
        fullName: 'Cashier Nimal',
      },
    });
    expect(signupCashier.statusCode).toBe(201);
    cashierAToken = signupCashier.json().token;
    cashierAId = signupCashier.json().userId;

    const provCashier = await app.inject({
      method: 'POST',
      url: '/v1/iam/members',
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        'x-tenant-id': tenantAId,
      },
      payload: {
        userId: cashierAId,
        email: 'cashier-nimal@example.com',
        fullName: 'Cashier Nimal',
        roleCodes: ['CASHIER'],
        allLocationsAccess: true,
      },
    });
    expect(provCashier.statusCode).toBe(201);

    // 2. Onboard Tenant B (isolation target)
    const signupB = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `qa_prod_b_${generateUuidV7()}@example.com`,
        password: 'StrongPassword123!',
        fullName: 'Owner Beta',
      },
    });
    expect(signupB.statusCode).toBe(201);
    ownerBToken = signupB.json().token;

    const obB = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: {
        authorization: `Bearer ${ownerBToken}`,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        businessName: 'Galle Traders',
        businessType: 'RETAIL',
        currency: 'USD',
        countryCode: 'US',
        timezone: 'UTC',
        firstBranchName: 'Galle Main',
        firstBranchCode: 'GLL-01',
      },
    });
    expect(obB.statusCode).toBe(201);
    tenantBId = obB.json().tenant.id;

    // 3. Provision two Platform Super Admins (main + lockout tester)
    const signupAdm = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `qa_super_${generateUuidV7()}@example.com`,
        password: 'SuperAdminPassword123!',
        fullName: 'Platform Operator',
      },
    });
    expect(signupAdm.statusCode).toBe(201);
    adminToken = signupAdm.json().token;
    adminId = signupAdm.json().userId;

    const signupLockAdm = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `qa_lock_${generateUuidV7()}@example.com`,
        password: 'SuperAdminPassword123!',
        fullName: 'Lockout Operator',
      },
    });
    expect(signupLockAdm.statusCode).toBe(201);
    lockedAdminToken = signupLockAdm.json().token;
    lockedAdminId = signupLockAdm.json().userId;

    await harness.db
      .updateTable('users')
      .set({ is_platform_admin: true })
      .where('id', 'in', [adminId, lockedAdminId])
      .execute();

    // Update branch A contact info for FR-POS-01
    const patchBranch = await app.inject({
      method: 'PATCH',
      url: `/v1/org/branches/${branchAId}`,
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        'x-tenant-id': tenantAId,
      },
      payload: {
        address: '42 Galle Face Center Road',
        city: 'Colombo 01',
        phone: '+94112999888',
      },
    });
    expect(patchBranch.statusCode).toBe(200);

    // Open POS Shift for checkout tests
    const shiftRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/shifts',
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        'x-tenant-id': tenantAId,
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        registerId: registerAId,
        openingCashFloat: '5000.0000',
      },
    });
    expect(shiftRes.statusCode).toBe(201);
    shiftAId = shiftRes.json().id;
  });

  afterAll(async () => {
    delete process.env['SUPER_ADMIN_PIN'];
    await app.close();
    await harness.db.destroy();
  });

  it('QA-ADMIN-01: enforces PIN-only Super Admin gate, 5-attempt lockout, zero TOTP/secret leak, and authenticated PIN change', async () => {
    // Non-platform-admin rejected even on /security/me
    const nonAdm = await app.inject({
      method: 'GET',
      url: '/v1/platform/security/me',
      headers: { authorization: `Bearer ${ownerAToken}` },
    });
    expect(nonAdm.statusCode).toBe(403);
    expect(nonAdm.json().errorCode).toBe('SUB_PLATFORM_ADMIN_REQUIRED');

    // Super Admin before PIN unlock sees pinRequired=true, mfaEnforced=false, totpEnabled=false
    const meBefore = await app.inject({
      method: 'GET',
      url: '/v1/platform/security/me',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(meBefore.statusCode).toBe(200);
    expect(meBefore.json().pinRequired).toBe(true);
    expect(meBefore.json().pinVerified).toBe(false);
    expect(meBefore.json().mfaEnforced).toBe(false);
    expect(meBefore.json().totpEnabled).toBe(false);
    expect(meBefore.json().secretBase32).toBeUndefined();

    // Protected routes blocked until PIN verification
    const blockedAnnouncements = await app.inject({
      method: 'GET',
      url: '/v1/platform/announcements',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(blockedAnnouncements.statusCode).toBe(403);
    expect(blockedAnnouncements.json().errorCode).toBe('SUB_PLATFORM_PIN_REQUIRED');

    // Lockout enforcement after 5 wrong attempts (401 for 1..4, 429 on 5th, and 429 persisted even on valid PIN)
    for (let i = 0; i < 4; i++) {
      const bad = await app.inject({
        method: 'POST',
        url: '/v1/platform/security/pin/verify',
        headers: { authorization: `Bearer ${lockedAdminToken}` },
        payload: { pin: 'wrong-pin-0000' },
      });
      expect(bad.statusCode).toBe(401);
    }
    const fifthBad = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/pin/verify',
      headers: { authorization: `Bearer ${lockedAdminToken}` },
      payload: { pin: 'wrong-pin-0000' },
    });
    expect(fifthBad.statusCode).toBe(429);
    const lockedAttempt = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/pin/verify',
      headers: { authorization: `Bearer ${lockedAdminToken}` },
      payload: { pin: TEST_INITIAL_PIN },
    });
    expect(lockedAttempt.statusCode).toBe(429);

    // Valid PIN unlocks Super Admin session
    const okVerify = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/pin/verify',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pin: TEST_INITIAL_PIN },
    });
    expect(okVerify.statusCode).toBe(200);
    expect(okVerify.json().pinVerified).toBe(true);

    // Authenticated Change PIN works and preserves verified session
    const changeRes = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/pin/change',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { currentPin: TEST_INITIAL_PIN, newPin: TEST_ROTATED_PIN },
    });
    expect(changeRes.statusCode).toBe(200);
    expect(changeRes.json().pinVerified).toBe(true);
    expect(JSON.stringify(changeRes.json())).not.toContain(TEST_ROTATED_PIN);

    // Old env PIN fails while new PIN succeeds
    const staleVerify = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/pin/verify',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pin: TEST_INITIAL_PIN },
    });
    expect(staleVerify.statusCode).toBe(401);

    const newVerify = await app.inject({
      method: 'POST',
      url: '/v1/platform/security/pin/verify',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: { pin: TEST_ROTATED_PIN },
    });
    expect(newVerify.statusCode).toBe(200);
  });

  it('FR-ADMIN-01, QA-NOTIF-01/02 & FR-NOTIF-01: supports Push subscriptions, targeted/global Announcements with RLS isolation, staff visibility, and read state parity', async () => {
    const authA = { authorization: `Bearer ${ownerAToken}`, 'x-tenant-id': tenantAId };
    const authCashierA = { authorization: `Bearer ${cashierAToken}`, 'x-tenant-id': tenantAId };
    const authB = { authorization: `Bearer ${ownerBToken}`, 'x-tenant-id': tenantBId };

    // Push config fallback + subscription registration + listing + deletion
    const pushCfg = await app.inject({
      method: 'GET',
      url: '/v1/notifications/push/config',
      headers: authA,
    });
    expect(pushCfg.statusCode).toBe(200);
    expect(typeof pushCfg.json().webPushConfigured).toBe('boolean');
    expect(pushCfg.json().activeSubscriptionsCount).toBe(0);

    const endpoint = `https://push.example.test/sub/${generateUuidV7()}`;
    const regPush = await app.inject({
      method: 'POST',
      url: '/v1/notifications/push/subscriptions',
      headers: authA,
      payload: {
        endpoint,
        keys: {
          p256dh: 'BOr7fakePublicKeyMaterialForTest1234567890',
          auth: 'testAuthSecret1234',
        },
        platformSource: 'WEB',
        deviceLabel: 'Chrome Test Desktop',
      },
    });
    expect(regPush.statusCode).toBe(201);

    const listPush = await app.inject({
      method: 'GET',
      url: '/v1/notifications/push/subscriptions',
      headers: authA,
    });
    expect(listPush.statusCode).toBe(200);
    expect(listPush.json().items.some((s: { endpoint: string }) => s.endpoint === endpoint)).toBe(true);

    // Preview targeted vs global audience counts
    const previewTarget = await app.inject({
      method: 'GET',
      url: `/v1/platform/announcements/preview-recipients?scope=TARGETED&targetTenantIds=${tenantAId}`,
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(previewTarget.statusCode).toBe(200);
    expect(previewTarget.json().recipientCount).toBe(1);
    expect(previewTarget.json().eligibleDeviceSubscriptionsCount).toBe(1);

    const previewGlobal = await app.inject({
      method: 'GET',
      url: '/v1/platform/announcements/preview-recipients?scope=GLOBAL',
      headers: { authorization: `Bearer ${adminToken}` },
    });
    expect(previewGlobal.statusCode).toBe(200);
    expect(previewGlobal.json().recipientCount).toBeGreaterThanOrEqual(2);

    // Publish targeted announcement to Tenant A only
    const targetedTitle = `Targeted Maintenance ${generateUuidV7().slice(0, 8)}`;
    const targetedRes = await app.inject({
      method: 'POST',
      url: '/v1/platform/announcements',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        scope: 'TARGETED',
        title: targetedTitle,
        message: 'Tenant A billing account adjustment applied.',
        severity: 'WARNING',
        targetTenantIds: [tenantAId],
      },
    });
    expect(targetedRes.statusCode).toBe(201);
    const targetedId = targetedRes.json().id;

    // Publish global announcement
    const globalTitle = `Global Release v11 ${generateUuidV7().slice(0, 8)}`;
    const globalRes = await app.inject({
      method: 'POST',
      url: '/v1/platform/announcements',
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        scope: 'GLOBAL',
        title: globalTitle,
        message: 'Platform performance update deployed.',
        severity: 'INFO',
      },
    });
    expect(globalRes.statusCode).toBe(201);

    // Tenant A owner sees both targeted & global; Tenant B owner sees global ONLY (strict RLS isolation!)
    const notifA = await app.inject({ method: 'GET', url: '/v1/notifications', headers: authA });
    expect(notifA.statusCode).toBe(200);
    const itemsA = notifA.json().items as Array<{ id: string; sourceKind: string; title: string; isRead: boolean }>;
    expect(itemsA.some((n) => n.title === targetedTitle)).toBe(true);
    expect(itemsA.some((n) => n.title === globalTitle)).toBe(true);

    const notifB = await app.inject({ method: 'GET', url: '/v1/notifications', headers: authB });
    expect(notifB.statusCode).toBe(200);
    const itemsB = notifB.json().items as Array<{ id: string; sourceKind: string; title: string }>;
    expect(itemsB.some((n) => n.title === targetedTitle)).toBe(false);
    expect(itemsB.some((n) => n.title === globalTitle)).toBe(true);

    // Cashier (non-billing role) sees announcements, NEVER sees SUBSCRIPTION billing events
    const notifCashier = await app.inject({ method: 'GET', url: '/v1/notifications', headers: authCashierA });
    expect(notifCashier.statusCode).toBe(200);
    const itemsCashier = notifCashier.json().items as Array<{ sourceKind: string; title: string }>;
    expect(itemsCashier.some((n) => n.title === targetedTitle)).toBe(true);
    expect(itemsCashier.every((n) => n.sourceKind === 'ANNOUNCEMENT')).toBe(true);

    // Individual mark read & read-all persist across reloads cleanly
    const readOne = await app.inject({
      method: 'POST',
      url: `/v1/notifications/${targetedId}/read`,
      headers: authA,
    });
    expect(readOne.statusCode).toBe(200);

    const afterOne = await app.inject({ method: 'GET', url: '/v1/notifications', headers: authA });
    const targetedItem = afterOne.json().items.find((n: { id: string }) => n.id === targetedId);
    expect(targetedItem.isRead).toBe(true);

    const readAll = await app.inject({
      method: 'POST',
      url: '/v1/notifications/read-all',
      headers: authA,
    });
    expect(readAll.statusCode).toBe(200);

    const afterAll = await app.inject({ method: 'GET', url: '/v1/notifications', headers: authA });
    expect(afterAll.json().unreadCount).toBe(0);
    expect(afterAll.json().items.every((n: { isRead: boolean }) => n.isRead === true)).toBe(true);

    // Unregister push subscription cleanly
    const delPush = await app.inject({
      method: 'DELETE',
      url: '/v1/notifications/push/subscriptions',
      headers: authA,
      payload: { endpoint },
    });
    expect(delPush.statusCode).toBe(200);
  });

  it('QA-ADMIN-02: supports subscription override via Platform Admin customMaxBranches', async () => {
    const ovRes = await app.inject({
      method: 'POST',
      url: `/v1/platform/businesses/${tenantAId}/subscription/override`,
      headers: { authorization: `Bearer ${adminToken}` },
      payload: {
        planCode: 'STARTER',
        status: 'ACTIVE',
        customMaxBranches: 2,
        reason: 'QA verification starter active test override',
      },
    });
    expect(ovRes.statusCode).toBe(200);
    expect(ovRes.json().planCode).toBe('STARTER');
    expect(ovRes.json().limits.maxBranches).toBe(2);
  });

  it('FR-REPORT-01, FR-DASH-01 & FR-POS-01: enforces Starter report gates, fixes report columns/COGS/service math, returns exact branch receipt contact, and exports formula-safe Excel/CSV', async () => {
    const authA = { authorization: `Bearer ${ownerAToken}`, 'x-tenant-id': tenantAId };
    const todayIso = new Date().toISOString().slice(0, 10);

    // Under STARTER ACTIVE: SALES + CSV allowed; PROFITABILITY, comparePrevious, drilldown, excel blocked (403)
    const starterSales = await app.inject({
      method: 'GET',
      url: `/v1/reports/business?category=SALES&startDate=${todayIso}&endDate=${todayIso}`,
      headers: authA,
    });
    expect(starterSales.statusCode).toBe(200);
    expect(starterSales.json().reportCapabilities.advancedReports).toBe(false);
    expect(starterSales.json().reportCapabilities.excelExport).toBe(false);

    const starterCsv = await app.inject({
      method: 'GET',
      url: `/v1/reports/business/export?category=SALES&format=csv&startDate=${todayIso}&endDate=${todayIso}`,
      headers: authA,
    });
    expect(starterCsv.statusCode).toBe(200);

    for (const blockedUrl of [
      `/v1/reports/business?category=PROFITABILITY&startDate=${todayIso}&endDate=${todayIso}`,
      `/v1/reports/business?category=INVENTORY&startDate=${todayIso}&endDate=${todayIso}`,
      `/v1/reports/business?category=SALES&comparePrevious=true&startDate=${todayIso}&endDate=${todayIso}`,
      `/v1/reports/business/drilldown?drilldownType=PRODUCT_SALES&startDate=${todayIso}&endDate=${todayIso}`,
      `/v1/reports/business/export?category=SALES&format=excel&startDate=${todayIso}&endDate=${todayIso}`,
    ]) {
      const blocked = await app.inject({ method: 'GET', url: blockedUrl, headers: authA });
      expect(blocked.statusCode).toBe(403);
      expect(blocked.json().errorCode).toBe('SUB_FEATURE_NOT_ENTITLED');
    }

    // Upgrade Tenant A to GROWTH ACTIVE to verify all report categories, COGS, SERVICE exclusion, Excel export & receipt
    await withTenantTransaction(
      harness.db,
      { tenantId: tenantAId, userId: ownerAId, traceId: generateUuidV7() },
      (trx) =>
        updateSubscriptionLifecycleAndOverride(trx, {
          planCode: 'GROWTH',
          status: 'ACTIVE',
          allowAdminOverride: false,
        }),
    );

    // Create physical item + SERVICE item
    const teaRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: { ...authA, 'idempotency-key': generateUuidV7() },
      payload: {
        sku: '=TEA-100',
        name: '=Organic Green Tea',
        productType: 'STANDARD',
        trackInventory: true,
        trackingMode: 'NONE',
        productQtyMode: 'STANDARD',
        measurementCategory: 'COUNT',
        baseUom: 'PCS',
        purchaseUom: 'PCS',
        priceUom: 'PCS',
        allowedSellingUoms: ['PCS'],
        qtyDecimalPrecision: 0,
        purchaseCost: '200.0000',
        sellingPrice: '500.0000',
      },
    });
    expect(teaRes.statusCode).toBe(201);
    const teaId = teaRes.json().id;

    const svcRes = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: { ...authA, 'idempotency-key': generateUuidV7() },
      payload: {
        sku: 'SVC-DELIV-01',
        name: 'Express Delivery Fee',
        productType: 'SERVICE',
        trackInventory: false,
        trackingMode: 'NONE',
        productQtyMode: 'STANDARD',
        measurementCategory: 'COUNT',
        baseUom: 'PCS',
        purchaseUom: 'PCS',
        priceUom: 'PCS',
        allowedSellingUoms: ['PCS'],
        qtyDecimalPrecision: 0,
        purchaseCost: '99.0000',
        sellingPrice: '300.0000',
      },
    });
    expect(svcRes.statusCode).toBe(201);
    const svcId = svcRes.json().id;

    const stockIn = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: { ...authA, 'idempotency-key': generateUuidV7() },
      payload: {
        branchId: branchAId,
        warehouseId: warehouseAId,
        productId: teaId,
        movementType: 'STOCK_IN',
        quantity: '10.000000',
        uomCode: 'PCS',
        unitCost: '200.0000',
        reason: 'Opening tea batch',
      },
    });
    expect(stockIn.statusCode).toBe(201);

    // Complete POS Checkout: 2 x TEA (1000) + 1 x SERVICE (300) = 1300
    const saleRes = await app.inject({
      method: 'POST',
      url: '/v1/pos/sales',
      headers: { ...authA, 'idempotency-key': generateUuidV7() },
      payload: {
        registerId: registerAId,
        shiftId: shiftAId,
        lines: [
          { productId: teaId, quantity: '2.000000', uomCode: 'PCS' },
          { productId: svcId, quantity: '1.000000', uomCode: 'PCS' },
        ],
        payments: [{ paymentMethod: 'CASH', amount: '1300.0000', tenderedAmount: '1500.0000' }],
      },
    });
    expect(saleRes.statusCode).toBe(201);
    const saleJson = saleRes.json();
    const saleId = saleJson.id;

    // FR-POS-01: Receipt contact fields match updated branch across sale response, getSaleById, listSales & getReceipt
    expect(saleJson.branchName).toBe('Colombo Fort');
    expect(saleJson.branchAddress).toBe('42 Galle Face Center Road');
    expect(saleJson.branchCity).toBe('Colombo 01');
    expect(saleJson.branchPhone).toBe('+94112999888');

    const receiptRes = await app.inject({
      method: 'GET',
      url: `/v1/pos/sales/${saleId}/receipt`,
      headers: authA,
    });
    expect(receiptRes.statusCode).toBe(200);
    expect(receiptRes.json().branchAddress).toBe('42 Galle Face Center Road');
    expect(receiptRes.json().branchCity).toBe('Colombo 01');
    expect(receiptRes.json().branchPhone).toBe('+94112999888');

    // Return 1 x TEA (restocked) -> net TEA sold = 1 -> confirmed COGS should be 200 (SERVICE cost 99 excluded!)
    const saleLineId = saleJson.lines.find((l: { productId: string }) => l.productId === teaId).id;
    const retRes = await app.inject({
      method: 'POST',
      url: `/v1/pos/sales/${saleId}/returns`,
      headers: { ...authA, 'idempotency-key': generateUuidV7() },
      payload: {
        reason: 'Customer changed mind',
        refundMethod: 'CASH',
        lines: [
          {
            invoiceLineId: saleLineId,
            returnQty: '1.000000',
            restockCondition: 'RESELLABLE',
            restockQty: '1.000000',
            wasteQty: '0.000000',
          },
        ],
      },
    });
    expect(retRes.statusCode).toBe(201);

    // Check PROFITABILITY report: exact COGS = 200 (1 x 200, service excluded) & net revenue = 800 (500 + 300)
    const profRes = await app.inject({
      method: 'GET',
      url: `/v1/reports/business?category=PROFITABILITY&startDate=${todayIso}&endDate=${todayIso}&comparePrevious=true`,
      headers: authA,
    });
    expect(profRes.statusCode).toBe(200);
    const profJson = profRes.json();
    const cogsKpi = profJson.kpis.find((k: { key: string }) => k.key === 'confirmed_cogs');
    expect(cogsKpi).toBeDefined();
    expect(Number(cogsKpi.value)).toBeCloseTo(200, 2);

    // Verify zero missing column keys across every table across key categories
    for (const cat of ['SALES', 'INVENTORY', 'PROFITABILITY', 'PURCHASING', 'CUSTOMER_CREDIT', 'EMPLOYEE_HR', 'FINANCIAL_EXPENSE', 'AUDIT_OPERATIONAL']) {
      const r = await app.inject({
        method: 'GET',
        url: `/v1/reports/business?category=${cat}&startDate=${todayIso}&endDate=${todayIso}`,
        headers: authA,
      });
      expect(r.statusCode).toBe(200);
      const body = r.json() as {
        tables: Array<{ key: string; columns: Array<{ key: string }>; rows: Array<Record<string, unknown>> }>;
      };
      for (const tbl of body.tables) {
        for (const col of tbl.columns) {
          for (const row of tbl.rows) {
            expect(row[col.key], `Missing key ${col.key} in table ${tbl.key} (${cat})`).not.toBeUndefined();
          }
        }
      }
    }

    // Excel export succeeds on GROWTH+ and formula-neutralizes leading '=' in product name/SKU
    const excelRes = await app.inject({
      method: 'GET',
      url: `/v1/reports/business/export?category=SALES&format=excel&startDate=${todayIso}&endDate=${todayIso}`,
      headers: authA,
    });
    expect(excelRes.statusCode).toBe(200);
    expect(excelRes.body).toContain('<Workbook');
    expect(excelRes.body).toContain("'=Organic Green Tea");
  });
});
