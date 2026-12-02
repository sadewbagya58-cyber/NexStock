import * as crypto from 'node:crypto';

export interface VapidRuntimeConfig {
  readonly publicKey: string;
  readonly privateKey: string;
  readonly subject: string;
}

export interface WebPushSubscriptionTarget {
  readonly endpoint: string;
  readonly p256dhKey: string;
  readonly authKey: string;
}

export interface WebPushSendResult {
  readonly status: 'DELIVERED' | 'FAILED' | 'EXPIRED_SUBSCRIPTION' | 'SKIPPED_UNCONFIGURED';
  readonly statusCode: number | null;
  readonly errorMessage: string | null;
}

export function getVapidRuntimeConfig(
  env: Readonly<Record<string, string | undefined>> = process.env,
): VapidRuntimeConfig | null {
  const publicKey = env['VAPID_PUBLIC_KEY']?.trim() || '';
  const privateKey = env['VAPID_PRIVATE_KEY']?.trim() || '';
  const subject = env['VAPID_SUBJECT']?.trim() || 'mailto:sadewbagya58@gmail.com';
  if (!publicKey || !privateKey) {
    return null;
  }
  return { publicKey, privateKey, subject };
}

function normalizeBase64UrlToBuffer(input: string): Buffer {
  return Buffer.from(input.replace(/=+$/, ''), 'base64url');
}

function createVapidAuthHeader(
  endpointUrl: string,
  config: VapidRuntimeConfig,
): string {
  const parsed = new URL(endpointUrl);
  const audience = `${parsed.protocol}//${parsed.host}`;
  const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
  const headerB64 = Buffer.from(
    JSON.stringify({ typ: 'JWT', alg: 'ES256' }),
    'utf8',
  ).toString('base64url');
  const payloadB64 = Buffer.from(
    JSON.stringify({ aud: audience, exp, sub: config.subject }),
    'utf8',
  ).toString('base64url');
  const signingInput = `${headerB64}.${payloadB64}`;

  let keyObj: crypto.KeyObject;
  if (config.privateKey.includes('BEGIN ')) {
    keyObj = crypto.createPrivateKey(config.privateKey);
  } else {
    const pubRaw = normalizeBase64UrlToBuffer(config.publicKey);
    if (pubRaw.length !== 65 || pubRaw[0] !== 0x04) {
      throw new Error('Invalid VAPID_PUBLIC_KEY format (expected 65-byte uncompressed P-256 point).');
    }
    const x = pubRaw.subarray(1, 33).toString('base64url');
    const y = pubRaw.subarray(33, 65).toString('base64url');
    keyObj = crypto.createPrivateKey({
      key: {
        kty: 'EC',
        crv: 'P-256',
        x,
        y,
        d: config.privateKey,
      },
      format: 'jwk',
    });
  }

  const sig = crypto.sign('sha256', Buffer.from(signingInput, 'utf8'), {
    key: keyObj,
    dsaEncoding: 'ieee-p1363',
  });
  const jwt = `${signingInput}.${sig.toString('base64url')}`;
  return `vapid t=${jwt}, k=${config.publicKey}`;
}

export function encryptWebPushPayloadAes128Gcm(
  payloadText: string,
  p256dhKey: string,
  authKey: string,
): Buffer {
  const uaPublic = normalizeBase64UrlToBuffer(p256dhKey);
  const authSecret = normalizeBase64UrlToBuffer(authKey);
  if (uaPublic.length !== 65 || uaPublic[0] !== 0x04) {
    throw new Error('Invalid browser subscription p256dh key.');
  }
  if (authSecret.length < 16) {
    throw new Error('Invalid browser subscription auth secret.');
  }

  const ecdh = crypto.createECDH('prime256v1');
  const asPublic = ecdh.generateKeys();
  const sharedSecret = ecdh.computeSecret(uaPublic);
  const salt = crypto.randomBytes(16);

  const keyInfo = Buffer.concat([
    Buffer.from('WebPush: info\0', 'utf8'),
    uaPublic,
    asPublic,
  ]);
  const ikm = Buffer.from(
    crypto.hkdfSync('sha256', sharedSecret, authSecret, keyInfo, 32),
  );
  const cek = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: aes128gcm\0', 'utf8'),
      16,
    ),
  );
  const nonce = Buffer.from(
    crypto.hkdfSync(
      'sha256',
      ikm,
      salt,
      Buffer.from('Content-Encoding: nonce\0', 'utf8'),
      12,
    ),
  );

  const plaintext = Buffer.concat([
    Buffer.from(payloadText, 'utf8'),
    Buffer.from([0x02]),
  ]);
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const ciphertext = Buffer.concat([
    cipher.update(plaintext),
    cipher.final(),
    cipher.getAuthTag(),
  ]);

  const recordSizeBuf = Buffer.alloc(4);
  recordSizeBuf.writeUInt32BE(4096, 0);
  const idLenBuf = Buffer.from([asPublic.length]);

  return Buffer.concat([salt, recordSizeBuf, idLenBuf, asPublic, ciphertext]);
}

export function isValidPushEndpointUrl(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (u.protocol === 'https:') return true;
    // Allow loopback HTTP only for automated local tests
    if (
      u.protocol === 'http:' &&
      (u.hostname === '127.0.0.1' || u.hostname === 'localhost')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

export async function sendWebPushNotification(
  target: WebPushSubscriptionTarget,
  payload: Record<string, unknown>,
  config: VapidRuntimeConfig | null = getVapidRuntimeConfig(),
): Promise<WebPushSendResult> {
  if (!config) {
    return {
      status: 'SKIPPED_UNCONFIGURED',
      statusCode: null,
      errorMessage: 'VAPID keys are not configured; delivered in-app only.',
    };
  }
  if (!isValidPushEndpointUrl(target.endpoint)) {
    return {
      status: 'FAILED',
      statusCode: null,
      errorMessage: 'Invalid push endpoint URL scheme.',
    };
  }

  try {
    const encryptedBody = encryptWebPushPayloadAes128Gcm(
      JSON.stringify(payload),
      target.p256dhKey,
      target.authKey,
    );
    const authorization = createVapidAuthHeader(target.endpoint, config);

    const resp = await fetch(target.endpoint, {
      method: 'POST',
      headers: {
        Authorization: authorization,
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: '86400',
        Urgency: payload['severity'] === 'CRITICAL' ? 'high' : 'normal',
      },
      body: encryptedBody,
      signal: AbortSignal.timeout(8000),
    });

    if (resp.status >= 200 && resp.status < 300) {
      return { status: 'DELIVERED', statusCode: resp.status, errorMessage: null };
    }
    if (resp.status === 404 || resp.status === 410) {
      return {
        status: 'EXPIRED_SUBSCRIPTION',
        statusCode: resp.status,
        errorMessage: `Push endpoint gone (${resp.status}).`,
      };
    }
    const errText = await resp.text().catch(() => '');
    return {
      status: 'FAILED',
      statusCode: resp.status,
      errorMessage: errText ? errText.slice(0, 240) : `Push HTTP ${resp.status}`,
    };
  } catch (err) {
    return {
      status: 'FAILED',
      statusCode: null,
      errorMessage: (err instanceof Error ? err.message : String(err)).slice(0, 240),
    };
  }
}
