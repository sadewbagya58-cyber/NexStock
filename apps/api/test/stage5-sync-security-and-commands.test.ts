import { generateKeyPairSync, randomUUID, sign, type KeyObject } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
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
import { handleSyncCommand } from '../src/modules/sync/application/sync.service.js';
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
  const { publicKey, privateKey } = generateKeyPairSync('ec', { namedCurve: 'P-256' });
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

describe('@nexstock/api — Stage 5 Sync Security, Device Enrollment & Complete Command Coverage', () => {
  let harness: TestPostgresHarness;
  let app: Awaited<ReturnType<typeof buildApp>>;

  const keyMaterial = createTestEs256KeyMaterial('stage5-sync-key-1');
  const wrongKeyMaterial = createTestEs256KeyMaterial('stage5-wrong-key');
  const jwksProvider = new StaticJwksProvider({ keys: [keyMaterial.publicJwk] });

  const TENANT_A = '0192c100-1111-7000-8000-000000000010';
  const TENANT_B = '0192c100-2222-7000-8000-000000000020';
  const OWNER_A_ID = '0192c100-1111-7000-8000-000000000001';
  const OWNER_B_ID = '0192c100-2222-7000-8000-000000000001';
  const CASHIER_A_B1_ID = '0192c100-1111-7000-8000-000000000002';

  let ownerAToken: string;
  let ownerBToken: string;
  let cashierB1Token: string;
  let expiredToken: string;
  let invalidSigToken: string;

  let branch1Id: string;
  let wh1Id: string;
  let branch2Id: string;
  let wh2Id: string;
  let registerId: string;
  let productId: string;

  const enrolledDeviceId = generateUuidV7();
  const unenrolledDeviceId = generateUuidV7();
  const revocableDeviceId = generateUuidV7();

  const issueToken = (
    userId: string,
    email: string,
    options?: { readonly key?: TestEs256KeyMaterial; readonly expOffsetSec?: number },
  ) =>
    signEs256Jwt(options?.key ?? keyMaterial, {
      sub: userId,
      aud: DEFAULT_SUPABASE_JWT_AUDIENCE,
      iss: DEFAULT_SUPABASE_JWT_ISSUER,
      email,
      exp: Math.floor(Date.now() / 1000) + (options?.expOffsetSec ?? 3600),
    });

  const headers = (token: string, tenantId = TENANT_A) => ({
    authorization: `Bearer ${token}`,
    'x-tenant-id': tenantId,
    'content-type': 'application/json',
  });

  beforeAll(async () => {
    harness = await createTestPostgresHarness();
    ownerAToken = issueToken(OWNER_A_ID, 'owner-a@stage5.test');
    ownerBToken = issueToken(OWNER_B_ID, 'owner-b@stage5.test');
    cashierB1Token = issueToken(CASHIER_A_B1_ID, 'cashier-b1@stage5.test');
    expiredToken = issueToken(OWNER_A_ID, 'owner-a@stage5.test', { expOffsetSec: -120 });
    invalidSigToken = issueToken(OWNER_A_ID, 'owner-a@stage5.test', {
      key: wrongKeyMaterial,
    });

    app = await buildApp({ db: harness.db, jwksProvider });

    const onbA = await app.inject({
      method: 'POST',
      url: '/v1/org/tenants/onboard',
      headers: headers(ownerAToken, TENANT_A),
      payload: {
        slug: 'stage5-alpha',
        legalName: 'Stage 5 Alpha Retail Ltd',
        baseCurrency: 'USD',
        ownerEmail: 'owner-a@stage5.test',
        ownerFullName: 'Owner Alpha',
        planCode: 'ENTERPRISE',
      },
    });
    expect(onbA.statusCode).toBe(201);

    const onbB = await app.inject({
      method: 'POST',
      url: '/v1/org/tenants/onboard',
      headers: headers(ownerBToken, TENANT_B),
      payload: {
        slug: 'stage5-beta',
        legalName: 'Stage 5 Beta Retail Ltd',
        baseCurrency: 'USD',
        ownerEmail: 'owner-b@stage5.test',
        ownerFullName: 'Owner Beta',
        planCode: 'ENTERPRISE',
      },
    });
    expect(onbB.statusCode).toBe(201);

    const b1 = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: headers(ownerAToken),
      payload: { code: 'STG5-B1', name: 'Stage 5 Branch 1' },
    });
    expect(b1.statusCode).toBe(201);
    branch1Id = b1.json().id;
    wh1Id = b1.json().defaultWarehouseId;

    const b2 = await app.inject({
      method: 'POST',
      url: '/v1/org/branches',
      headers: headers(ownerAToken),
      payload: { code: 'STG5-B2', name: 'Stage 5 Branch 2' },
    });
    expect(b2.statusCode).toBe(201);
    branch2Id = b2.json().id;
    wh2Id = b2.json().defaultWarehouseId;

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_A, userId: OWNER_A_ID, traceId: 'seed-stage5-cashier' },
      async (trx) =>
        provisionTenantMember(trx, {
          userId: CASHIER_A_B1_ID,
          email: 'cashier-b1@stage5.test',
          fullName: 'Stage 5 Cashier B1',
          roleCodes: ['CASHIER'],
          allLocationsAccess: false,
          branchIds: [branch1Id],
          warehouseIds: [wh1Id],
        }),
    );

    const reg = await app.inject({
      method: 'POST',
      url: '/v1/pos/registers/ensure-default',
      headers: headers(ownerAToken),
      payload: { branchId: branch1Id },
    });
    expect(reg.statusCode).toBe(200);
    registerId = reg.json().id;

    const prod = await app.inject({
      method: 'POST',
      url: '/v1/products',
      headers: headers(ownerAToken),
      payload: {
        sku: 'STG5-ITEM-1',
        name: 'Stage 5 Sync Product',
        baseUom: 'PCS',
        purchaseCost: '25.0000',
        sellingPrice: '50.0000',
      },
    });
    expect(prod.statusCode).toBe(201);
    productId = prod.json().id;

    const openStock = await app.inject({
      method: 'POST',
      url: '/v1/inventory/movements',
      headers: {
        ...headers(ownerAToken),
        'idempotency-key': generateUuidV7(),
      },
      payload: {
        branchId: branch1Id,
        warehouseId: wh1Id,
        productId,
        movementType: 'OPENING_STOCK',
        quantity: '25.0000',
        uomCode: 'PCS',
        unitCost: '25.0000',
        referenceType: 'OPENING_BALANCE',
        referenceId: 'STG5-INIT',
        reason: 'Stage 5 test seed stock',
      },
    });
    expect(openStock.statusCode).toBe(201);

    const enrollMain = await app.inject({
      method: 'POST',
      url: '/v1/sync/devices/enroll',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        clientPlatform: 'TAURI_DESKTOP',
        deviceName: 'Stage 5 Main Desktop',
        appVersion: '0.1.0',
      },
    });
    expect(enrollMain.statusCode).toBe(200);

    const enrollRevocable = await app.inject({
      method: 'POST',
      url: '/v1/sync/devices/enroll',
      headers: headers(ownerAToken),
      payload: {
        deviceId: revocableDeviceId,
        branchId: branch1Id,
        clientPlatform: 'TAURI_DESKTOP',
        deviceName: 'Stage 5 Revocable Desktop',
        appVersion: '0.1.0',
      },
    });
    expect(enrollRevocable.statusCode).toBe(200);
  });

  afterAll(async () => {
    await app?.close();
    await harness?.pg.close();
  });

  it('rejects unauthenticated x-user-id fallback, invalid JWT, expired JWT, unauthorized tenant, unauthorized branch, unenrolled device, and revoked device', async () => {
    const sampleCommands = (devId = enrolledDeviceId, brId = branch1Id, tenId = TENANT_A) => [
      {
        localSeq: 1,
        commandId: generateUuidV7(),
        tenantId: tenId,
        branchId: brId,
        deviceId: devId,
        actorUserId: OWNER_A_ID,
        commandType: 'POS_OPEN_SHIFT' as const,
        schemaVersion: 1,
        occurredAt: new Date().toISOString(),
        payload: { registerId, openingCashFloat: '100.0000' },
      },
    ];

    // 1. x-user-id without Authorization Bearer -> 401
    const noAuthPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: {
        'x-tenant-id': TENANT_A,
        'x-user-id': OWNER_A_ID,
      },
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: sampleCommands(),
      },
    });
    expect(noAuthPush.statusCode).toBe(401);

    // 2. Invalid JWT signature -> 401
    const badSigPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(invalidSigToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: sampleCommands(),
      },
    });
    expect(badSigPush.statusCode).toBe(401);

    // 3. Expired JWT -> 401
    const expiredPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(expiredToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: sampleCommands(),
      },
    });
    expect(expiredPush.statusCode).toBe(401);

    // 4. Unauthorized tenant (Owner A accessing Tenant B) -> 403
    const crossTenantPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken, TENANT_B),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: sampleCommands(enrolledDeviceId, branch1Id, TENANT_B),
      },
    });
    expect(crossTenantPush.statusCode).toBe(403);

    // 5. Unauthorized branch (Cashier scoped to Branch 1 pushing or enrolling for Branch 2) -> 403
    const crossBranchEnroll = await app.inject({
      method: 'POST',
      url: '/v1/sync/devices/enroll',
      headers: headers(cashierB1Token),
      payload: {
        deviceId: randomUUID(),
        branchId: branch2Id,
        clientPlatform: 'TAURI_DESKTOP',
        deviceName: 'Unauthorized Branch Terminal',
      },
    });
    expect(crossBranchEnroll.statusCode).toBe(403);

    const crossBranchPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(cashierB1Token),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch2Id,
        commands: sampleCommands(enrolledDeviceId, branch2Id, TENANT_A),
      },
    });
    expect(crossBranchPush.statusCode).toBe(403);
    expect(crossBranchPush.json().errorCode).toBe('IAM_LOCATION_SCOPE_DENIED');

    // 6. Unenrolled device on /v1/sync/push -> 403 SYNC_DEVICE_NOT_ENROLLED
    const unenrolledPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: unenrolledDeviceId,
        branchId: branch1Id,
        commands: sampleCommands(unenrolledDeviceId),
      },
    });
    expect(unenrolledPush.statusCode).toBe(403);
    expect(unenrolledPush.json().errorCode).toBe('SYNC_DEVICE_NOT_ENROLLED');

    // 7. Device revocation blocks push & re-enrollment
    const revokeRes = await app.inject({
      method: 'POST',
      url: `/v1/sync/devices/${revocableDeviceId}/revoke`,
      headers: headers(ownerAToken),
      payload: { reason: 'Device stolen during Stage 5 QA audit' },
    });
    expect(revokeRes.statusCode).toBe(200);
    expect(revokeRes.json().status).toBe('REVOKED');

    const revokedPush = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: revocableDeviceId,
        branchId: branch1Id,
        commands: sampleCommands(revocableDeviceId),
      },
    });
    expect(revokedPush.statusCode).toBe(403);
    expect(revokedPush.json().errorCode).toBe('SYNC_DEVICE_REVOKED');

    const revokedReenroll = await app.inject({
      method: 'POST',
      url: '/v1/sync/devices/enroll',
      headers: headers(ownerAToken),
      payload: {
        deviceId: revocableDeviceId,
        branchId: branch1Id,
        clientPlatform: 'TAURI_DESKTOP',
        deviceName: 'Stage 5 Revocable Desktop',
      },
    });
    expect(revokedReenroll.statusCode).toBe(403);
    expect(revokedReenroll.json().errorCode).toBe('SYNC_DEVICE_REVOKED');
  });

  it('executes explicit handlers for POS_OPEN_SHIFT, POS_CLOSE_SHIFT, INV_RECEIVE_TRANSFER, INV_SUBMIT_STOCKTAKE_COUNT, quarantines malformed commands, and rejects unsupported types', async () => {
    // Prepare an IN_TRANSIT transfer (WH1 -> WH2) and a DRAFT stocktake session in WH1
    const trCreate = await app.inject({
      method: 'POST',
      url: '/v1/inventory/transfers',
      headers: headers(ownerAToken),
      payload: {
        sourceBranchId: branch1Id,
        sourceWarehouseId: wh1Id,
        destinationBranchId: branch2Id,
        destinationWarehouseId: wh2Id,
        notes: 'Stage 5 offline receive test',
        lines: [{ productId, quantity: '3.000000' }],
      },
    });
    expect(trCreate.statusCode).toBe(201);
    const transferId = trCreate.json().id as string;

    const trDispatch = await app.inject({
      method: 'POST',
      url: `/v1/inventory/transfers/${transferId}/dispatch`,
      headers: headers(ownerAToken),
      payload: {},
    });
    expect(trDispatch.statusCode).toBe(200);

    const stkCreate = await app.inject({
      method: 'POST',
      url: '/v1/inventory/stocktakes',
      headers: headers(ownerAToken),
      payload: {
        branchId: branch1Id,
        warehouseId: wh1Id,
        scope: 'FULL_WAREHOUSE',
        notes: 'Stage 5 offline submit count',
      },
    });
    expect(stkCreate.statusCode).toBe(201);
    const stocktakeSessionId = stkCreate.json().id as string;

    // 1. Open shift + malformed commands via /v1/sync/push
    const openShiftCmdId = generateUuidV7();
    const malformedShiftCmdId = generateUuidV7();
    const malformedTransferCmdId = generateUuidV7();
    const malformedStocktakeCmdId = generateUuidV7();

    const batch1 = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: [
          {
            localSeq: 10,
            commandId: openShiftCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'POS_OPEN_SHIFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { registerId, openingCashFloat: '250.0000', notes: 'Stage 5 shift open' },
          },
          {
            localSeq: 11,
            commandId: malformedShiftCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'POS_OPEN_SHIFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { notes: 'missing registerId and float' },
          },
          {
            localSeq: 12,
            commandId: malformedTransferCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'INV_RECEIVE_TRANSFER',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: {},
          },
          {
            localSeq: 13,
            commandId: malformedStocktakeCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'INV_SUBMIT_STOCKTAKE_COUNT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: {},
          },
        ],
      },
    });
    expect(batch1.statusCode).toBe(200);
    const receipts1 = batch1.json().receipts;
    expect(receipts1).toHaveLength(4);
    expect(receipts1[0].status).toBe('APPLIED');
    expect(receipts1[0].serverReferenceId).toBeTruthy();
    const openedShiftId = receipts1[0].serverReferenceId as string;

    expect(receipts1[1].status).toBe('QUARANTINED');
    expect(receipts1[1].conflictCode).toBe('INVALID_OFFLINE_COMMAND_PAYLOAD');
    expect(receipts1[2].status).toBe('QUARANTINED');
    expect(receipts1[2].conflictCode).toBe('INVALID_OFFLINE_COMMAND_PAYLOAD');
    expect(receipts1[3].status).toBe('QUARANTINED');
    expect(receipts1[3].conflictCode).toBe('INVALID_OFFLINE_COMMAND_PAYLOAD');

    // 2. Close shift, receive stock transfer, and submit stocktake session explicitly + test idempotent replay
    const closeShiftCmdId = generateUuidV7();
    const receiveTrCmdId = generateUuidV7();
    const submitStkCmdId = generateUuidV7();

    const batch2 = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: [
          {
            localSeq: 14,
            commandId: closeShiftCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'POS_CLOSE_SHIFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { shiftId: openedShiftId, countedClosingCash: '250.0000' },
          },
          {
            localSeq: 15,
            commandId: submitStkCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'INV_SUBMIT_STOCKTAKE_COUNT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { sessionId: stocktakeSessionId },
          },
        ],
      },
    });
    expect(batch2.statusCode).toBe(200);
    const receipts2 = batch2.json().receipts;
    expect(receipts2.map((r: { status: string }) => r.status)).toEqual([
      'APPLIED',
      'APPLIED',
    ]);
    expect(receipts2[1].serverReferenceId).toBe(stocktakeSessionId);

    // 2a-replay. Replaying an already-applied commandId returns DUPLICATE_IGNORED
    const replayShiftRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: [
          {
            localSeq: 10,
            commandId: openShiftCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'POS_OPEN_SHIFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { registerId, openingCashFloat: '250.0000' },
          },
        ],
      },
    });
    expect(replayShiftRes.statusCode).toBe(200);
    expect(replayShiftRes.json().receipts[0].status).toBe('DUPLICATE_IGNORED');

    // 2b. Receive stock transfer on destination branch 2 via its own branch push batch
    const batch2Transfer = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch2Id,
        commands: [
          {
            localSeq: 16,
            commandId: receiveTrCmdId,
            tenantId: TENANT_A,
            branchId: branch2Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'INV_RECEIVE_TRANSFER',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { transferId },
          },
        ],
      },
    });
    expect(batch2Transfer.statusCode).toBe(200);
    expect(batch2Transfer.json().receipts[0].status).toBe('APPLIED');
    expect(batch2Transfer.json().receipts[0].serverReferenceId).toBe(transferId);

    // 3. Unknown commandType rejected at HTTP schema boundary (400) AND rejects as SYNC_UNSUPPORTED_COMMAND in domain handler
    const unknownHttpRes = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: [
          {
            localSeq: 17,
            commandId: generateUuidV7(),
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'UNSUPPORTED_FUTURE_OP',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: {},
          },
        ],
      },
    });
    expect(unknownHttpRes.statusCode).toBe(400);

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_A, userId: OWNER_A_ID, traceId: 'stage5-unsupported-check' },
      async (trx) => {
        await expect(
          handleSyncCommand(trx, {
            localSeq: 99,
            commandId: generateUuidV7(),
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'UNSUPPORTED_FUTURE_OP' as never,
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: {},
          }),
        ).rejects.toMatchObject({ conflictCode: 'SYNC_UNSUPPORTED_COMMAND' });
      },
    );
  });

  it('quarantines offline sync pushes when tenant subscription enters READ_ONLY or SUSPENDED state without silently losing commands', async () => {
    const readOnlyCmdId = generateUuidV7();
    const suspendedCmdId = generateUuidV7();

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_A, userId: OWNER_A_ID, traceId: 'stage5-readonly-sub' },
      async (trx) => {
        await trx.db
          .updateTable('tenant_subscriptions')
          .set({ status: 'READ_ONLY' })
          .where('tenant_id', '=', TENANT_A)
          .execute();
      },
    );

    const enrollWhileReadOnly = await app.inject({
      method: 'POST',
      url: '/v1/sync/devices/enroll',
      headers: headers(ownerAToken),
      payload: {
        deviceId: generateUuidV7(),
        branchId: branch1Id,
        clientPlatform: 'TAURI_DESKTOP',
        deviceName: 'Blocked While ReadOnly',
      },
    });
    expect(enrollWhileReadOnly.statusCode).toBe(403);

    const pushWhileReadOnly = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: [
          {
            localSeq: 20,
            commandId: readOnlyCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'POS_OPEN_SHIFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { registerId, openingCashFloat: '50.0000' },
          },
        ],
      },
    });
    expect(pushWhileReadOnly.statusCode).toBe(200);
    expect(pushWhileReadOnly.json().receipts[0].status).toBe('QUARANTINED');

    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_A, userId: OWNER_A_ID, traceId: 'stage5-suspended-sub' },
      async (trx) => {
        await trx.db
          .updateTable('tenant_subscriptions')
          .set({ status: 'SUSPENDED' })
          .where('tenant_id', '=', TENANT_A)
          .execute();
      },
    );

    const pushWhileSuspended = await app.inject({
      method: 'POST',
      url: '/v1/sync/push',
      headers: headers(ownerAToken),
      payload: {
        deviceId: enrolledDeviceId,
        branchId: branch1Id,
        commands: [
          {
            localSeq: 21,
            commandId: suspendedCmdId,
            tenantId: TENANT_A,
            branchId: branch1Id,
            deviceId: enrolledDeviceId,
            actorUserId: OWNER_A_ID,
            commandType: 'POS_OPEN_SHIFT',
            schemaVersion: 1,
            occurredAt: new Date().toISOString(),
            payload: { registerId, openingCashFloat: '50.0000' },
          },
        ],
      },
    });
    expect(pushWhileSuspended.statusCode).toBe(200);
    expect(pushWhileSuspended.json().receipts[0].status).toBe('QUARANTINED');

    // Restore tenant A to ACTIVE cleanly
    await withTenantTransaction(
      harness.db,
      { tenantId: TENANT_A, userId: OWNER_A_ID, traceId: 'stage5-restore-active' },
      async (trx) => {
        await trx.db
          .updateTable('tenant_subscriptions')
          .set({ status: 'ACTIVE' })
          .where('tenant_id', '=', TENANT_A)
          .execute();
      },
    );
  });
});
