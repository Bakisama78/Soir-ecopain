// Web Push sans dépendance : chiffrement « aes128gcm » (RFC 8291) et
// signature VAPID (RFC 8292), avec la Web Crypto standard (Deno, navigateurs, Node).

const enc = new TextEncoder();
type Bytes = Uint8Array<ArrayBuffer>;

export function b64uToBytes(s: string): Bytes {
  const b64 = s.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64 + '='.repeat((4 - (b64.length % 4)) % 4));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64u(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function concat(...parts: Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let off = 0;
  for (const p of parts) { out.set(p, off); off += p.length; }
  return out;
}

async function hmac(key: Bytes, data: Bytes): Promise<Bytes> {
  const k = await crypto.subtle.importKey('raw', key, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return new Uint8Array(await crypto.subtle.sign('HMAC', k, data));
}

// Jeton court qui prouve « cette personne peut répondre à ce plan » (bouton de la notif)
export async function signToken(secret: string, message: string): Promise<string> {
  return bytesToB64u((await hmac(enc.encode(secret), enc.encode(message))).slice(0, 18));
}

// Comparaison à temps constant (évite de deviner un secret caractère par caractère)
export function safeEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export type Vapid = { publicKey: string; privateKey: string; subject: string };
export type Subscription = { endpoint: string; p256dh: string; auth: string };

// Une paire de clés VAPID : la publique va dans le navigateur, la privée reste au serveur
export async function generateVapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  const kp = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const pub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', kp.privateKey);
  return { publicKey: bytesToB64u(pub), privateKey: jwk.d as string };
}

const vapidKeyCache = new Map<string, CryptoKey>();
async function vapidSigningKey(v: Vapid): Promise<CryptoKey> {
  const hit = vapidKeyCache.get(v.privateKey);
  if (hit) return hit;
  const pub = b64uToBytes(v.publicKey); // 0x04 || x (32 octets) || y (32 octets)
  const jwk = { kty: 'EC', crv: 'P-256', x: bytesToB64u(pub.slice(1, 33)), y: bytesToB64u(pub.slice(33, 65)), d: v.privateKey, ext: true };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  vapidKeyCache.set(v.privateKey, key);
  return key;
}

export async function vapidAuthorization(endpoint: string, v: Vapid): Promise<string> {
  const header = bytesToB64u(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const claims = { aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: v.subject };
  const payload = bytesToB64u(enc.encode(JSON.stringify(claims)));
  const unsigned = header + '.' + payload;
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await vapidSigningKey(v), enc.encode(unsigned)));
  return `vapid t=${unsigned}.${bytesToB64u(sig)}, k=${v.publicKey}`;
}

// Chiffre le message pour un abonnement (seul le téléphone destinataire peut le lire)
export async function encryptPayload(sub: Subscription, plaintext: Uint8Array): Promise<Bytes> {
  const uaPublic = b64uToBytes(sub.p256dh);
  const authSecret = b64uToBytes(sub.auth);
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));

  const prkKey = await hmac(authSecret, shared);
  const keyInfo = concat(enc.encode('WebPush: info\0'), uaPublic, asPublic);
  const ikm = await hmac(prkKey, concat(keyInfo, new Uint8Array([1])));
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const prk = await hmac(salt, ikm);
  const cek = (await hmac(prk, concat(enc.encode('Content-Encoding: aes128gcm\0'), new Uint8Array([1])))).slice(0, 16);
  const nonce = (await hmac(prk, concat(enc.encode('Content-Encoding: nonce\0'), new Uint8Array([1])))).slice(0, 12);

  const aesKey = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const padded = concat(plaintext, new Uint8Array([2])); // 0x02 : dernier (et unique) bloc
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded));

  const head = new Uint8Array(16 + 4 + 1 + asPublic.length);
  head.set(salt, 0);
  new DataView(head.buffer).setUint32(16, 4096);
  head[20] = asPublic.length;
  head.set(asPublic, 21);
  return concat(head, cipher);
}

export type PushResult = { status: number; ok: boolean; gone: boolean; error?: string };

export async function sendWebPush(sub: Subscription, message: unknown, v: Vapid, opts: { ttl?: number; urgency?: string } = {}): Promise<PushResult> {
  try {
    const body = await encryptPayload(sub, enc.encode(typeof message === 'string' ? message : JSON.stringify(message)));
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      headers: {
        'Content-Encoding': 'aes128gcm',
        'Content-Type': 'application/octet-stream',
        TTL: String(opts.ttl ?? 12 * 3600),
        Urgency: opts.urgency ?? 'high',
        Authorization: await vapidAuthorization(sub.endpoint, v),
      },
      body,
    });
    const text = res.ok ? '' : (await res.text().catch(() => '')).slice(0, 200);
    return { status: res.status, ok: res.ok, gone: res.status === 404 || res.status === 410, error: text || undefined };
  } catch (e) {
    return { status: 0, ok: false, gone: false, error: String((e as Error)?.message || e).slice(0, 200) };
  }
}
