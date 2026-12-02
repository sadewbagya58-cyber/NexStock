import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  CURRENT_LEGAL_DOCUMENT_VERSIONS,
  NEXSTOCK_LEGAL_CENTER_VERSION,
} from '@nexstock/contracts';
import {
  buildApp,
  generateUuidV7,
  getOrCreateDevKeyMaterial,
  signDevJwt,
  StaticJwksProvider,
} from '../src/index.js';
import {
  type TestPostgresHarness,
  createTestPostgresHarness,
} from './helpers/pglite-kysely.js';

describe('Legal & Compliance Center — Consents & Account/Workspace Deletion API', () => {
  let harness: TestPostgresHarness;
  let devJwksProvider: StaticJwksProvider;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    harness = await createTestPostgresHarness();
    const devKeys = getOrCreateDevKeyMaterial();
    devJwksProvider = new StaticJwksProvider({
      keys: [devKeys.publicJwk],
    });
    app = await buildApp({
      db: harness.db,
      jwksProvider: devJwksProvider,
    });
  });

  afterAll(async () => {
    await app.close();
    await harness.db.destroy();
  });

  it('1. Records legal acceptance on signup, blocks false legal acceptance, and satisfies consent status check', async () => {
    const emailBad = `bad_legal_${generateUuidV7()}@example.lk`;
    const badSignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: emailBad,
        password: 'StrongPassword123!',
        fullName: 'Unaccepted User',
        acceptedLegal: {
          termsAccepted: false,
          privacyAccepted: true,
          termsVersion: NEXSTOCK_LEGAL_CENTER_VERSION,
          privacyVersion: NEXSTOCK_LEGAL_CENTER_VERSION,
          languageCode: 'si',
          platformSource: 'WEB',
        },
      },
    });
    expect(badSignup.statusCode).toBe(400);

    const emailGood = `good_legal_${generateUuidV7()}@example.lk`;
    const goodSignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: emailGood,
        password: 'StrongPassword123!',
        fullName: 'Agreed Founder',
        acceptedLegal: {
          termsAccepted: true,
          privacyAccepted: true,
          termsVersion: NEXSTOCK_LEGAL_CENTER_VERSION,
          privacyVersion: NEXSTOCK_LEGAL_CENTER_VERSION,
          languageCode: 'si',
          platformSource: 'MOBILE_WEB',
        },
      },
    });
    expect(goodSignup.statusCode).toBe(201);
    const { token, userId } = goodSignup.json();

    const statusRes = await app.inject({
      method: 'GET',
      url: '/v1/legal/consents',
      headers: {
        authorization: `Bearer ${token}`,
      },
    });
    expect(statusRes.statusCode).toBe(200);
    const statusBody = statusRes.json();
    expect(statusBody.requiresReacceptance).toBe(false);
    expect(statusBody.missingDocuments).toEqual([]);
    expect(statusBody.consents.length).toBeGreaterThanOrEqual(2);
    expect(statusBody.consents[0].userId).toBe(userId);
    expect(statusBody.consents[0].languageCode).toBe('si');
    expect(statusBody.consents[0].platformSource).toBe('MOBILE_WEB');
  });

  it('2. Flags legacy users lacking current version for re-acceptance and clears after POST /v1/legal/consents', async () => {
    const legacyEmail = `legacy_${generateUuidV7()}@example.lk`;
    const legacySignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: legacyEmail,
        password: 'StrongPassword123!',
        fullName: 'Legacy Account',
      },
    });
    expect(legacySignup.statusCode).toBe(201);
    const { token } = legacySignup.json();

    const beforeRes = await app.inject({
      method: 'GET',
      url: '/v1/legal/consents',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(beforeRes.statusCode).toBe(200);
    expect(beforeRes.json().requiresReacceptance).toBe(true);
    expect(beforeRes.json().missingDocuments).toEqual([
      'TERMS_OF_SERVICE',
      'PRIVACY_POLICY',
    ]);

    const acceptRes = await app.inject({
      method: 'POST',
      url: '/v1/legal/consents',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        platformSource: 'WEB',
        consents: [
          {
            documentType: 'TERMS_OF_SERVICE',
            documentVersion: CURRENT_LEGAL_DOCUMENT_VERSIONS.TERMS_OF_SERVICE,
            languageCode: 'en',
          },
          {
            documentType: 'PRIVACY_POLICY',
            documentVersion: CURRENT_LEGAL_DOCUMENT_VERSIONS.PRIVACY_POLICY,
            languageCode: 'en',
          },
        ],
      },
    });
    expect(acceptRes.statusCode).toBe(200);
    expect(acceptRes.json().requiresReacceptance).toBe(false);
    expect(acceptRes.json().missingDocuments).toEqual([]);
  });

  it('3. Enforces USER_ACCOUNT deletion lifecycle, prevents duplicate pending requests, and permits cancellation', async () => {
    const email = `del_user_${generateUuidV7()}@example.lk`;
    const signup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email,
        password: 'StrongPassword123!',
        fullName: 'Self Deletion Tester',
      },
    });
    expect(signup.statusCode).toBe(201);
    const { token } = signup.json();

    const createRes = await app.inject({
      method: 'POST',
      url: '/v1/legal/deletion-requests',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        requestScope: 'USER_ACCOUNT',
        reason: 'Closing personal account cleanly',
        acknowledgedConsequences: true,
        platformSource: 'WEB',
      },
    });
    expect(createRes.statusCode).toBe(201);
    const created = createRes.json();
    expect(created.requestScope).toBe('USER_ACCOUNT');
    expect(created.status).toBe('SUBMITTED');
    expect(created.requesterEmail).toBe(email.toLowerCase());

    // Duplicate open USER_ACCOUNT request blocked
    const dupRes = await app.inject({
      method: 'POST',
      url: '/v1/legal/deletion-requests',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        requestScope: 'USER_ACCOUNT',
        acknowledgedConsequences: true,
      },
    });
    expect(dupRes.statusCode).toBe(409);

    // Cancel request
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/v1/legal/deletion-requests/${created.id}/cancel`,
      headers: { authorization: `Bearer ${token}` },
      payload: {},
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().status).toBe('CANCELLED');
  });

  it('4. Restricts BUSINESS_WORKSPACE deletion strictly to TENANT_OWNER, enforces cross-tenant isolation, and supports Platform Admin review', async () => {
    // Owner signs up & onboards business
    const ownerEmail = `owner_legal_${generateUuidV7()}@example.lk`;
    const ownerSignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: ownerEmail,
        password: 'StrongPassword123!',
        fullName: 'Business Owner',
      },
    });
    expect(ownerSignup.statusCode).toBe(201);
    const ownerToken = ownerSignup.json().token;

    const onboardRes = await app.inject({
      method: 'POST',
      url: '/v1/org/onboard',
      headers: { authorization: `Bearer ${ownerToken}` },
      payload: {
        businessName: 'Lanka Legal Test Store',
        businessType: 'RETAIL',
        currency: 'LKR',
        countryCode: 'LK',
        firstBranchName: 'Main Branch',
      },
    });
    expect(onboardRes.statusCode).toBe(201);
    const tenantId = onboardRes.json().tenant.id;

    // Owner invites staff member
    const staffEmail = `staff_legal_${generateUuidV7()}@example.lk`;
    const inviteRes = await app.inject({
      method: 'POST',
      url: '/v1/iam/invitations',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        email: staffEmail,
        roleCode: 'CASHIER',
        allLocationsAccess: true,
      },
    });
    expect(inviteRes.statusCode).toBe(201);
    const inviteCode = inviteRes.json().invitationCode;

    // Staff accepts invitation with legal acceptance
    const acceptInvRes = await app.inject({
      method: 'POST',
      url: '/v1/auth/invitations/accept',
      payload: {
        code: inviteCode,
        email: staffEmail,
        password: 'StaffPassword123!',
        fullName: 'Staff Cashier',
        acceptedLegal: {
          termsAccepted: true,
          privacyAccepted: true,
          termsVersion: NEXSTOCK_LEGAL_CENTER_VERSION,
          privacyVersion: NEXSTOCK_LEGAL_CENTER_VERSION,
          languageCode: 'si',
          platformSource: 'MOBILE_WEB',
        },
      },
    });
    expect(acceptInvRes.statusCode).toBe(200);
    const staffToken = acceptInvRes.json().token;

    // Staff consents saved
    const staffConsentCheck = await app.inject({
      method: 'GET',
      url: '/v1/legal/consents',
      headers: { authorization: `Bearer ${staffToken}` },
    });
    expect(staffConsentCheck.statusCode).toBe(200);
    expect(staffConsentCheck.json().requiresReacceptance).toBe(false);

    // Non-owner staff CANNOT request BUSINESS_WORKSPACE deletion
    const forbiddenDel = await app.inject({
      method: 'POST',
      url: '/v1/legal/deletion-requests',
      headers: {
        authorization: `Bearer ${staffToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        requestScope: 'BUSINESS_WORKSPACE',
        reason: 'Unauthorized staff attempt',
        acknowledgedConsequences: true,
      },
    });
    expect(forbiddenDel.statusCode).toBe(403);

    // TENANT_OWNER succeeds in requesting BUSINESS_WORKSPACE deletion
    const ownerDelRes = await app.inject({
      method: 'POST',
      url: '/v1/legal/deletion-requests',
      headers: {
        authorization: `Bearer ${ownerToken}`,
        'x-tenant-id': tenantId,
      },
      payload: {
        requestScope: 'BUSINESS_WORKSPACE',
        reason: 'Closing shop operations after export',
        acknowledgedConsequences: true,
        platformSource: 'WEB',
      },
    });
    expect(ownerDelRes.statusCode).toBe(201);
    const bizDelRequest = ownerDelRes.json();
    expect(bizDelRequest.requestScope).toBe('BUSINESS_WORKSPACE');
    expect(bizDelRequest.businessName).toBe('Lanka Legal Test Store');

    // Cross-tenant isolation check: unrelated Tenant B owner cannot see Tenant A's deletion request
    const otherOwnerSignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: `other_owner_${generateUuidV7()}@example.lk`,
        password: 'StrongPassword123!',
        fullName: 'Other Owner',
      },
    });
    expect(otherOwnerSignup.statusCode).toBe(201);
    const otherToken = otherOwnerSignup.json().token;
    const otherList = await app.inject({
      method: 'GET',
      url: '/v1/legal/deletion-requests',
      headers: { authorization: `Bearer ${otherToken}` },
    });
    expect(otherList.statusCode).toBe(200);
    expect(
      otherList.json().items.some((r: { id: string }) => r.id === bizDelRequest.id),
    ).toBe(false);

    // Platform Admin setup & review flow
    const adminEmail = `admin_legal_${generateUuidV7()}@example.lk`;
    const adminSignup = await app.inject({
      method: 'POST',
      url: '/v1/auth/signup',
      payload: {
        email: adminEmail,
        password: 'AdminPassword123!',
        fullName: 'Platform Admin',
      },
    });
    expect(adminSignup.statusCode).toBe(201);
    const adminId = adminSignup.json().userId;

    await harness.db
      .updateTable('users')
      .set({ is_platform_admin: true })
      .where('id', '=', adminId)
      .execute();

    await harness.db
      .insertInto('platform_admin_accounts')
      .values({
        user_id: adminId,
        email: adminEmail,
        platform_role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        mfa_enforced: false,
        totp_enabled: false,
        pin_verified_until: new Date(Date.now() + 3600_000),
      })
      .onConflict((oc) => oc.column('user_id').doNothing())
      .execute();

    const adminMfaToken = signDevJwt({
      userId: adminId,
      email: adminEmail,
      aal: 'aal2',
      amr: ['totp'],
    });

    const paList = await app.inject({
      method: 'GET',
      url: '/v1/platform/legal/deletion-requests',
      headers: { authorization: `Bearer ${adminMfaToken}` },
    });
    expect(paList.statusCode).toBe(200);
    expect(
      paList.json().items.some((r: { id: string }) => r.id === bizDelRequest.id),
    ).toBe(true);

    const paReview = await app.inject({
      method: 'PATCH',
      url: `/v1/platform/legal/deletion-requests/${bizDelRequest.id}`,
      headers: { authorization: `Bearer ${adminMfaToken}` },
      payload: {
        status: 'UNDER_REVIEW',
        resolutionNotes: 'Verifying export completion with owner.',
      },
    });
    expect(paReview.statusCode).toBe(200);
    expect(paReview.json().status).toBe('UNDER_REVIEW');
    expect(paReview.json().resolutionNotes).toBe('Verifying export completion with owner.');

    // Regular user cannot hit Platform Admin endpoint
    const unauthPa = await app.inject({
      method: 'GET',
      url: '/v1/platform/legal/deletion-requests',
      headers: { authorization: `Bearer ${ownerToken}` },
    });
    expect(unauthPa.statusCode).toBe(403);
  });
});
