/// <reference types="@cloudflare/workers-types" />
import { DurableObject } from 'cloudflare:workers';
import type {
  UserProfile,
  UserPermissionSnapshot,
  Conversation,
  ChatMessage,
  CallRecord,
  StatusPost,
  DeviceSession,
} from './src/types.ts';

export interface Env {
  ASSETS: Fetcher;
  BAATCHEET_HUB: DurableObjectNamespace<BaatCheetHub>;
  ADMIN_KEY?: string;
}

interface AdminSettings {
  autoDiscoverable: boolean;
  allowRegistrations: boolean;
}

interface ActivityLog {
  id: string;
  time: number;
  type: string;
  actor: string;
  detail: string;
}

interface StoreData {
  users: Record<string, UserProfile>;
  conversations: Record<string, Conversation>;
  messages: Record<string, ChatMessage[]>;
  calls: CallRecord[];
  statuses: StatusPost[];
}

interface WsAttachment {
  userId: string | null;
  deviceId?: string;
  deviceName?: string;
}

interface PushSubRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
  updatedAt: number;
}

interface VapidKeyPairStore {
  publicKeyB64: string;
  privateJwk: JsonWebKey;
}

function toB64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromB64Url(str: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (str.length % 4)) % 4);
  const b64 = (str + pad).replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(b64);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function concatBytes(...arrays: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = arrays.reduce((acc, a) => acc + a.length, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const a of arrays) {
    out.set(a, offset);
    offset += a.length;
  }
  return out;
}

async function hkdfDerive(
  salt: Uint8Array<ArrayBuffer>,
  ikm: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  length: number
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    length * 8
  );
  return new Uint8Array(bits);
}

const AVATAR_COLORS = [
  '#00A884',
  '#027EB5',
  '#7C3AED',
  '#D97706',
  '#DC2626',
  '#0F766E',
  '#2563EB',
  '#BE185D',
];

function randomInt(min: number, max: number): number {
  const range = max - min;
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return min + (buf[0] % range);
}

function randomHex(bytesLen: number): string {
  const buf = new Uint8Array(bytesLen);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

function generateShortCode(prefix: string): string {
  return `${prefix}-${randomInt(1000, 9999)}`;
}

function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, '').replace(/\s+/g, '').slice(0, 30);
}

function formatDisplayCode(handle: string): string {
  if (/^\+?\d{7,15}$/.test(handle)) return handle;
  return `@${handle}`;
}

function getDmConversationId(idA: string, idB: string): string {
  if (idA === idB) return `self:${idA}`;
  const [first, second] = [idA, idB].sort();
  return `dm:${first}:${second}`;
}

async function hashPin(userId: string, pin: string): Promise<string> {
  const data = new TextEncoder().encode(`baatcheet:${userId}:${pin}`);
  const digest = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

const UNSAFE_OBJECT_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function isSafeObjectKey(key: string): boolean {
  return Boolean(key) && !UNSAFE_OBJECT_KEYS.has(key);
}

async function timingSafeEqualStr(a: string, b: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [da, db] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const ba = new Uint8Array(da);
  const bb = new Uint8Array(db);
  let diff = a.length ^ b.length;
  for (let i = 0; i < ba.length; i++) {
    diff |= ba[i] ^ bb[i];
  }
  return diff === 0;
}

function isSafePushEndpoint(raw: string): boolean {
  if (!raw || raw.length > 1000) return false;
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.protocol !== 'https:') return false;
  if (parsed.username || parsed.password) return false;
  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    return false;
  }
  if (host.startsWith('[') || host.includes(':')) return false;
  const ipv4Match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4Match) {
    const a = Number(ipv4Match[1]);
    const b = Number(ipv4Match[2]);
    if (
      a === 0 ||
      a === 10 ||
      a === 127 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      a >= 224
    ) {
      return false;
    }
  }
  return true;
}

const MAX_MEDIA_URL_LEN = 1_150_000;
const DANGEROUS_DATA_MIME_RE =
  /^(text\/html|application\/xhtml\+xml|image\/svg\+xml|text\/javascript|application\/(x-)?javascript|application\/ecmascript|text\/xml|application\/xml)$/i;
const SAFE_MEDIA_MIME_RE =
  /^(image\/(png|jpeg|jpg|webp|gif|avif|bmp)|video\/(mp4|webm|quicktime|ogg|3gpp|x-matroska)|audio\/(webm|ogg|mpeg|mp3|mp4|wav|aac|x-m4a|m4a|flac))$/i;

function isSafeMediaUrl(raw: string, allowDocumentData = false): boolean {
  if (!raw || typeof raw !== 'string' || raw.length > MAX_MEDIA_URL_LEN) return false;
  const trimmed = raw.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/src/assets/') || trimmed.startsWith('/assets/')) {
    return (
      trimmed.length <= 512 &&
      !trimmed.includes('..') &&
      !/[\x00-\x1f]/.test(trimmed)
    );
  }
  if (/^https:\/\//i.test(trimmed)) {
    try {
      const u = new URL(trimmed);
      return u.protocol === 'https:' && trimmed.length <= 2048;
    } catch {
      return false;
    }
  }
  if (/^data:/i.test(trimmed)) {
    const lower = trimmed.slice(0, 200).toLowerCase();
    const b64Idx = lower.indexOf(';base64,');
    if (b64Idx === -1) return false;
    const mimeAndParams = lower.slice(5, b64Idx);
    const mime = mimeAndParams.split(';')[0].trim();
    if (!mime || !/^[a-z0-9.+-]+\/[a-z0-9.+-]+$/.test(mime)) return false;
    if (DANGEROUS_DATA_MIME_RE.test(mime)) return false;
    if (!allowDocumentData && !SAFE_MEDIA_MIME_RE.test(mime)) return false;
    if (
      allowDocumentData &&
      (mime.includes('html') ||
        mime.includes('svg') ||
        mime.includes('script') ||
        mime === 'text/xml' ||
        mime === 'application/xml')
    ) {
      return false;
    }
    const b64Payload = trimmed.slice(b64Idx + 8);
    return b64Payload.length > 0 && /^[A-Za-z0-9+/=]+$/.test(b64Payload);
  }
  return false;
}

function sanitizePublicUser(u: UserProfile): UserProfile {
  return {
    id: u.id,
    handle: u.handle,
    code: u.code,
    name: u.name,
    about: u.about,
    avatarUrl: u.avatarUrl && isSafeMediaUrl(u.avatarUrl) ? u.avatarUrl : undefined,
    avatarColor: u.avatarColor,
    online: u.online,
    lastSeen: u.lastSeen,
    suspended: u.suspended,
    hiddenFromDirectory: u.hiddenFromDirectory,
  };
}

export class BaatCheetHub extends DurableObject<Env> {
  private store: StoreData = {
    users: {},
    conversations: {},
    messages: {},
    calls: [],
    statuses: [],
  };
  private pinHashes: Record<string, string> = {};
  private sessionTokens: Record<string, string> = {};
  private deviceTokens: Record<string, Record<string, string>> = {};
  private activeSessions: Record<
    string,
    { deviceId: string; deviceName: string; token: string; loginAt: number }
  > = {};
  private deviceSessions: Record<string, DeviceSession[]> = {};
  private pushSubscriptions: Record<string, Record<string, PushSubRecord>> = {};
  private vapidKeys: VapidKeyPairStore | null = null;
  private lastNudgeAt = new Map<string, number>();
  private lastMsgPushAt = new Map<string, number>();
  private adminTokens: Record<string, number> = {};
  private adminSettings: AdminSettings = {
    autoDiscoverable: true,
    allowRegistrations: true,
  };
  private activityLogs: ActivityLog[] = [];
  private activeCalls = new Map<string, CallRecord>();
  private authFailures = new Map<string, { count: number; resetAt: number; lockedUntil: number }>();
  private initialized = false;

  private checkAuthRateLimit(key: string): number {
    const now = Date.now();
    const rec = this.authFailures.get(key);
    if (!rec) return 0;
    if (rec.lockedUntil > now) {
      return Math.ceil((rec.lockedUntil - now) / 1000);
    }
    if (rec.resetAt <= now) {
      this.authFailures.delete(key);
      return 0;
    }
    return 0;
  }

  private recordAuthFailure(key: string, maxAttempts = 8): number {
    const now = Date.now();
    const windowMs = 15 * 60 * 1000;
    if (this.authFailures.size > 2000) {
      const firstKey = this.authFailures.keys().next().value;
      if (firstKey) this.authFailures.delete(firstKey);
    }
    const existing = this.authFailures.get(key);
    const rec =
      existing && existing.resetAt > now
        ? existing
        : { count: 0, resetAt: now + windowMs, lockedUntil: 0 };
    rec.count += 1;
    if (rec.count >= maxAttempts) {
      rec.lockedUntil = now + windowMs;
    }
    this.authFailures.set(key, rec);
    return rec.lockedUntil > now ? Math.ceil((rec.lockedUntil - now) / 1000) : 0;
  }

  private clearAuthFailure(key: string) {
    this.authFailures.delete(key);
  }

  private ensureInit() {
    if (this.initialized) return;
    this.ctx.storage.sql.exec(
      'CREATE TABLE IF NOT EXISTS kv_store (k TEXT PRIMARY KEY, v TEXT NOT NULL)'
    );

    const loadKey = <T>(key: string, fallback: T): T => {
      const rows = this.ctx.storage.sql
        .exec<{ v: string }>('SELECT v FROM kv_store WHERE k = ?', key)
        .toArray();
      if (rows.length === 0) return fallback;
      try {
        return JSON.parse(rows[0].v) as T;
      } catch {
        return fallback;
      }
    };

    const users = loadKey<Record<string, UserProfile>>('users', {});
    for (const user of Object.values(users)) {
      user.online = this.isUserOnline(user.id);
      if (!user.handle) {
        user.handle = normalizeHandle(user.name) || user.code;
      }
    }

    const conversations = loadKey<Record<string, Conversation>>('conversations', {});
    const messages: Record<string, ChatMessage[]> = {};
    const msgRows = this.ctx.storage.sql
      .exec<{ k: string; v: string }>("SELECT k, v FROM kv_store WHERE k LIKE 'msg:%'")
      .toArray();
    for (const row of msgRows) {
      const convId = row.k.slice(4);
      try {
        messages[convId] = JSON.parse(row.v) as ChatMessage[];
      } catch {
        messages[convId] = [];
      }
    }

    const calls = loadKey<CallRecord[]>('calls', []);
    const now = Date.now();
    const statuses = loadKey<StatusPost[]>('statuses', []).filter((s) => s.expiresAt > now);
    const activeCallList = loadKey<CallRecord[]>('activeCalls', []);
    this.activeCalls = new Map(activeCallList.map((c) => [c.id, c]));
    this.pinHashes = loadKey<Record<string, string>>('pinHashes', {});
    this.sessionTokens = loadKey<Record<string, string>>('sessionTokens', {});
    this.deviceTokens = loadKey<Record<string, Record<string, string>>>('deviceTokens', {});
    this.activeSessions = loadKey<
      Record<string, { deviceId: string; deviceName: string; token: string; loginAt: number }>
    >('activeSessions', {});
    this.deviceSessions = loadKey<Record<string, DeviceSession[]>>('deviceSessions', {});
    this.pushSubscriptions = loadKey<Record<string, Record<string, PushSubRecord>>>('pushSubscriptions', {});
    this.vapidKeys = loadKey<VapidKeyPairStore | null>('vapidKeys', null);
    this.adminTokens = loadKey<Record<string, number>>('adminTokens', {});
    this.adminSettings = loadKey<AdminSettings>('adminSettings', {
      autoDiscoverable: true,
      allowRegistrations: true,
    });
    this.activityLogs = loadKey<ActivityLog[]>('activityLogs', []);

    this.store = { users, conversations, messages, calls, statuses };
    this.initialized = true;
  }

  private saveKey(key: string, value: unknown) {
    this.ctx.storage.sql.exec(
      'INSERT OR REPLACE INTO kv_store (k, v) VALUES (?, ?)',
      key,
      JSON.stringify(value)
    );
  }

  private deleteKey(key: string) {
    this.ctx.storage.sql.exec('DELETE FROM kv_store WHERE k = ?', key);
  }

  private saveUsers() {
    this.saveKey('users', this.store.users);
  }

  private saveConversations() {
    this.saveKey('conversations', this.store.conversations);
  }

  private saveMessages(convId: string) {
    const list = this.store.messages[convId];
    if (list) {
      this.saveKey(`msg:${convId}`, list);
    } else {
      this.deleteKey(`msg:${convId}`);
    }
  }

  private saveCalls() {
    this.saveKey('calls', this.store.calls);
  }

  private saveStatuses() {
    this.saveKey('statuses', this.store.statuses);
  }

  private saveActiveCalls() {
    this.saveKey('activeCalls', Array.from(this.activeCalls.values()));
  }

  private savePinHashes() {
    this.saveKey('pinHashes', this.pinHashes);
  }

  private saveSessionTokens() {
    this.saveKey('sessionTokens', this.sessionTokens);
  }

  private saveDeviceTokens() {
    this.saveKey('deviceTokens', this.deviceTokens);
  }

  private saveActiveSessions() {
    this.saveKey('activeSessions', this.activeSessions);
  }

  private saveDeviceSessions() {
    this.saveKey('deviceSessions', this.deviceSessions);
  }

  private savePushSubscriptions() {
    this.saveKey('pushSubscriptions', this.pushSubscriptions);
  }

  private async getOrCreateVapidKeys(): Promise<VapidKeyPairStore> {
    if (this.vapidKeys) return this.vapidKeys;
    const kp = (await crypto.subtle.generateKey(
      { name: 'ECDSA', namedCurve: 'P-256' },
      true,
      ['sign', 'verify']
    )) as CryptoKeyPair;
    const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', kp.publicKey));
    const privateJwk = (await crypto.subtle.exportKey('jwk', kp.privateKey)) as JsonWebKey;
    this.vapidKeys = {
      publicKeyB64: toB64Url(rawPub),
      privateJwk,
    };
    this.saveKey('vapidKeys', this.vapidKeys);
    return this.vapidKeys;
  }

  private async sendEncryptedWebPush(
    sub: PushSubRecord,
    payload: Record<string, unknown>
  ): Promise<'ok' | 'gone' | 'error'> {
    try {
      if (!isSafePushEndpoint(sub.endpoint)) return 'gone';
      const vapid = await this.getOrCreateVapidKeys();
      const endpointUrl = new URL(sub.endpoint);
      const aud = endpointUrl.origin;
      const exp = Math.floor(Date.now() / 1000) + 12 * 3600;
      const enc = new TextEncoder();
      const jwtHeader = toB64Url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
      const jwtBody = toB64Url(
        enc.encode(
          JSON.stringify({
            aud,
            exp,
            sub: 'mailto:push@baat-cheet.proedithouse.workers.dev',
          })
        )
      );
      const signingInput = `${jwtHeader}.${jwtBody}`;
      const signingKey = await crypto.subtle.importKey(
        'jwk',
        vapid.privateJwk,
        { name: 'ECDSA', namedCurve: 'P-256' },
        false,
        ['sign']
      );
      const sig = new Uint8Array(
        await crypto.subtle.sign(
          { name: 'ECDSA', hash: 'SHA-256' },
          signingKey,
          enc.encode(signingInput)
        )
      );
      const jwt = `${signingInput}.${toB64Url(sig)}`;

      // RFC 8291 aes128gcm encryption
      const uaPublic = fromB64Url(sub.p256dh);
      const authSecret = fromB64Url(sub.auth);
      const asKeys = (await crypto.subtle.generateKey(
        { name: 'ECDH', namedCurve: 'P-256' },
        true,
        ['deriveBits']
      )) as CryptoKeyPair;
      const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', asKeys.publicKey));
      const uaKey = await crypto.subtle.importKey(
        'raw',
        uaPublic,
        { name: 'ECDH', namedCurve: 'P-256' },
        false,
        []
      );
      const sharedSecret = new Uint8Array(
        await crypto.subtle.deriveBits(
          { name: 'ECDH', public: uaKey },
          asKeys.privateKey,
          256
        )
      );
      const ikm = await hkdfDerive(
        authSecret,
        sharedSecret,
        concatBytes(enc.encode('WebPush: info\0'), uaPublic, asPublic),
        32
      );
      const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
      const cek = await hkdfDerive(salt, ikm, concatBytes(enc.encode('Content-Encoding: aes128gcm\0')), 16);
      const nonce = await hkdfDerive(salt, ikm, concatBytes(enc.encode('Content-Encoding: nonce\0')), 12);

      const plaintext = enc.encode(JSON.stringify(payload));
      const padded = new Uint8Array(new ArrayBuffer(plaintext.length + 1));
      padded.set(plaintext);
      padded[plaintext.length] = 2;

      const aesKey = await crypto.subtle.importKey('raw', cek, { name: 'AES-GCM' }, false, ['encrypt']);
      const ciphertext = new Uint8Array(
        await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aesKey, padded)
      );
      const header = new Uint8Array(21 + asPublic.length);
      header.set(salt, 0);
      // rs = 4096 big-endian
      header[16] = 0;
      header[17] = 0;
      header[18] = 16;
      header[19] = 0;
      header[20] = asPublic.length;
      header.set(asPublic, 21);

      const body = concatBytes(header, ciphertext);
      const res = await fetch(sub.endpoint, {
        method: 'POST',
        redirect: 'manual',
        headers: {
          Authorization: `vapid t=${jwt}, k=${vapid.publicKeyB64}`,
          'Content-Encoding': 'aes128gcm',
          'Content-Type': 'application/octet-stream',
          TTL: '60',
          Urgency: 'high',
        },
        body,
      });
      if (res.status === 404 || res.status === 410) return 'gone';
      if (!res.ok) {
        console.error('Web Push rejected by gateway:', res.status, endpointUrl.origin);
        return 'error';
      }
      return 'ok';
    } catch (err) {
      console.error('sendEncryptedWebPush error:', err);
      return 'error';
    }
  }

  private async sendPushToUser(userId: string, payload: Record<string, unknown>): Promise<number> {
    const subs = this.pushSubscriptions[userId];
    if (!subs) return 0;
    const entries = Object.entries(subs);
    if (entries.length === 0) return 0;
    let sent = 0;
    let changed = false;
    await Promise.all(
      entries.map(async ([devId, sub]) => {
        const status = await this.sendEncryptedWebPush(sub, payload);
        if (status === 'ok') sent += 1;
        if (status === 'gone') {
          delete this.pushSubscriptions[userId][devId];
          changed = true;
        }
      })
    );
    if (changed) this.savePushSubscriptions();
    return sent;
  }

  private hasPushSubscriptions(userId: string): boolean {
    const subs = this.pushSubscriptions[userId];
    return Boolean(subs && Object.keys(subs).length > 0);
  }

  private getPendingIncomingCallsFor(userId: string) {
    const now = Date.now();
    const out: Array<{ call: CallRecord; fromUser: UserProfile; conversation: Conversation }> = [];
    let changed = false;
    for (const [callId, call] of this.activeCalls.entries()) {
      if (call.status !== 'ringing') continue;
      if (now - call.startedAt > 60000) {
        call.status = 'missed';
        call.endedAt = now;
        this.activeCalls.delete(callId);
        this.appendCallLogMessage(call);
        changed = true;
        continue;
      }
      if (!call.calleeIds.includes(userId)) continue;
      const fromUser = this.store.users[call.callerId];
      const conversation = this.store.conversations[call.conversationId];
      if (fromUser && conversation) {
        out.push({ call, fromUser: sanitizePublicUser(fromUser), conversation });
      }
    }
    if (changed) this.saveActiveCalls();
    return out;
  }

  private isValidSessionToken(userId: string, token: string, deviceId?: string): boolean {
    if (!token) return false;
    const active = this.activeSessions[userId];
    if (active) {
      if (token !== active.token) return false;
      if (deviceId && active.deviceId && deviceId !== active.deviceId) return false;
      return true;
    }
    const perDevice = this.deviceTokens[userId];
    if (perDevice && deviceId && isSafeObjectKey(deviceId) && Object.prototype.hasOwnProperty.call(perDevice, deviceId)) {
      return token === perDevice[deviceId];
    }
    if (perDevice && Object.values(perDevice).includes(token)) {
      return true;
    }
    const legacy = this.sessionTokens[userId];
    return Boolean(legacy && token === legacy);
  }

  private getWsAttachment(ws: WebSocket): WsAttachment {
    return (ws.deserializeAttachment() as WsAttachment | null) || { userId: null };
  }

  private getDevicesForUser(userId: string): DeviceSession[] {
    const liveIds = new Set<string>();
    for (const sock of this.ctx.getWebSockets()) {
      if (sock.readyState !== WebSocket.OPEN) continue;
      const att = this.getWsAttachment(sock);
      if (att.userId === userId && att.deviceId) {
        liveIds.add(att.deviceId);
      }
    }
    const list = this.deviceSessions[userId] || [];
    return list
      .map((d) => ({ ...d, online: liveIds.has(d.id) }))
      .sort((a, b) => b.lastActiveAt - a.lastActiveAt);
  }

  private upsertDeviceSession(userId: string, deviceId: string, deviceName: string, online: boolean) {
    const list = this.deviceSessions[userId] || [];
    const now = Date.now();
    const idx = list.findIndex((d) => d.id === deviceId);
    if (idx >= 0) {
      list[idx] = {
        ...list[idx],
        deviceName: deviceName || list[idx].deviceName,
        online,
        lastActiveAt: now,
      };
    } else {
      list.unshift({
        id: deviceId,
        deviceName: deviceName || 'Unknown Device',
        online,
        loginAt: now,
        lastActiveAt: now,
      });
      if (list.length > 15) list.length = 15;
    }
    this.deviceSessions[userId] = list;
    this.saveDeviceSessions();
  }

  private saveAdminTokens() {
    this.saveKey('adminTokens', this.adminTokens);
  }

  private saveAdminSettings() {
    this.saveKey('adminSettings', this.adminSettings);
  }

  private logActivity(type: string, actor: string, detail: string) {
    this.activityLogs.unshift({
      id: crypto.randomUUID(),
      time: Date.now(),
      type,
      actor,
      detail,
    });
    if (this.activityLogs.length > 200) {
      this.activityLogs.length = 200;
    }
    this.saveKey('activityLogs', this.activityLogs);
  }

  private getVisibleUsersFor(userId: string): UserProfile[] {
    const convPartnerIds = new Set<string>();
    for (const conv of Object.values(this.store.conversations)) {
      if (conv.memberIds.includes(userId)) {
        for (const mid of conv.memberIds) convPartnerIds.add(mid);
      }
    }
    return Object.values(this.store.users)
      .filter((u) => u.id === userId || !u.hiddenFromDirectory || convPartnerIds.has(u.id))
      .map((u) => (u.id === userId ? u : sanitizePublicUser(u)));
  }

  private verifyAdminAuth(request: Request): boolean {
    const auth = request.headers.get('Authorization') || '';
    const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
    if (!token) return false;
    const exp = this.adminTokens[token];
    if (!exp || exp < Date.now()) {
      if (exp) {
        delete this.adminTokens[token];
        this.saveAdminTokens();
      }
      return false;
    }
    return true;
  }

  private getWsUserId(ws: WebSocket): string | null {
    const att = ws.deserializeAttachment() as WsAttachment | null;
    return att?.userId ?? null;
  }

  private isUserOnline(userId: string): boolean {
    for (const ws of this.ctx.getWebSockets()) {
      if (this.getWsUserId(ws) === userId && ws.readyState === WebSocket.OPEN) {
        return true;
      }
    }
    return false;
  }

  private sendToUser(userId: string, event: string, payload: unknown) {
    const serialized = JSON.stringify({ event, payload });
    for (const ws of this.ctx.getWebSockets()) {
      if (this.getWsUserId(ws) === userId && ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(serialized);
        } catch {
          // Ignore closed socket
        }
      }
    }
  }

  private broadcastAll(event: string, payload: unknown, excludeUserId?: string) {
    const serialized = JSON.stringify({ event, payload });
    for (const ws of this.ctx.getWebSockets()) {
      const uid = this.getWsUserId(ws);
      if (!uid || (excludeUserId && uid === excludeUserId)) continue;
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(serialized);
        } catch {
          // Ignore closed socket
        }
      }
    }
  }

  private getUserConversations(userId: string): Conversation[] {
    const user = this.store.users[userId];
    const hiddenConvs = new Set(user?.hiddenConvIds || []);
    return Object.values(this.store.conversations)
      .filter((c) => c.memberIds.includes(userId) && !hiddenConvs.has(c.id))
      .sort((a, b) => b.updatedAt - a.updatedAt);
  }

  private getMessagesForUser(userId: string): Record<string, ChatMessage[]> {
    const result: Record<string, ChatMessage[]> = {};
    const now = Date.now();
    for (const conv of this.getUserConversations(userId)) {
      const clearedAt = conv.clearedAt?.[userId] || 0;
      const visible = (this.store.messages[conv.id] || []).filter(
        (m) =>
          m.createdAt > clearedAt &&
          !(m.deletedFor || []).includes(userId) &&
          (!m.expiresAt || m.expiresAt > now)
      );
      result[conv.id] = visible.slice(-20);
    }
    return result;
  }

  private getCallsForUser(userId: string): CallRecord[] {
    return this.store.calls
      .filter((c) => c.callerId === userId || c.calleeIds.includes(userId))
      .slice(-100)
      .reverse();
  }

  private getActiveStatuses(): StatusPost[] {
    const now = Date.now();
    const filtered = this.store.statuses.filter((s) => s.expiresAt > now);
    if (filtered.length !== this.store.statuses.length) {
      this.store.statuses = filtered;
      this.saveStatuses();
    }
    return this.store.statuses;
  }

  private ensureUniqueCode(prefix: string, existingCodes: Set<string>): string {
    for (let i = 0; i < 30; i++) {
      const code = generateShortCode(prefix);
      if (!existingCodes.has(code)) return code;
    }
    return `${prefix}-${randomHex(3).toUpperCase()}`;
  }

  private ensureUniqueHandle(baseRaw: string, excludeUserId?: string): string {
    const base = normalizeHandle(baseRaw).toLowerCase() || `user${randomInt(100, 999)}`;
    const taken = new Set(
      Object.values(this.store.users)
        .filter((u) => u.id !== excludeUserId)
        .map((u) => u.handle.toLowerCase())
    );
    if (!taken.has(base)) return base;
    for (let i = 0; i < 30; i++) {
      const candidate = `${base}${randomInt(10, 999)}`;
      if (!taken.has(candidate)) return candidate;
    }
    return `${base}_${randomHex(2)}`;
  }

  private findUserByHandleOrCode(queryRaw: string): UserProfile | undefined {
    const cleaned = normalizeHandle(queryRaw).toLowerCase();
    const rawUpper = queryRaw.trim().toUpperCase();
    return Object.values(this.store.users).find(
      (u) =>
        (u.handle || '').toLowerCase() === cleaned ||
        (u.code || '').toUpperCase() === rawUpper ||
        (u.code || '').replace(/^@/, '').toLowerCase() === cleaned
    );
  }

  private appendCallLogMessage(call: CallRecord) {
    const conv = this.store.conversations[call.conversationId];
    if (!conv) return;
    const caller = this.store.users[call.callerId];
    const msgId = `callmsg_${call.id}`;
    const list = this.store.messages[conv.id] || [];
    if (list.some((m) => m.id === msgId)) return;

    const statusMap: Record<CallRecord['status'], 'completed' | 'missed' | 'declined' | 'cancelled'> = {
      ringing: 'missed',
      active: 'completed',
      completed: 'completed',
      missed: 'missed',
      declined: 'declined',
      cancelled: 'cancelled',
    };

    const msg: ChatMessage = {
      id: msgId,
      conversationId: conv.id,
      senderId: call.callerId,
      senderName: caller?.name || 'User',
      kind: 'call',
      callMeta: {
        callId: call.id,
        callType: call.callType,
        status: statusMap[call.status],
        durationSec: call.durationSec,
      },
      deliveredTo: [...conv.memberIds],
      readBy: [call.callerId],
      createdAt: call.endedAt || Date.now(),
    };

    list.push(msg);
    if (list.length > 500) list.splice(0, list.length - 500);
    this.store.messages[conv.id] = list;
    conv.updatedAt = msg.createdAt;

    this.store.calls.push(call);
    if (this.store.calls.length > 500) this.store.calls.splice(0, this.store.calls.length - 500);

    this.saveMessages(conv.id);
    this.saveConversations();
    this.saveCalls();

    for (const memberId of conv.memberIds) {
      this.sendToUser(memberId, 'msg:new', { message: msg });
      this.sendToUser(memberId, 'call:logged', { call });
    }
  }

  private isBlockedBetween(userA: string, userB: string): boolean {
    const a = this.store.users[userA];
    const b = this.store.users[userB];
    return Boolean(a?.blockedUserIds?.includes(userB) || b?.blockedUserIds?.includes(userA));
  }

  private permanentlyDeleteUser(targetUserId: string) {
    if (!this.store.users[targetUserId]) return;
    delete this.store.users[targetUserId];

    for (const ws of this.ctx.getWebSockets()) {
      if (this.getWsUserId(ws) === targetUserId) {
        try {
          ws.send(JSON.stringify({ event: 'account:deleted', payload: { userId: targetUserId } }));
          ws.serializeAttachment({ userId: null });
          ws.close(1000, 'Account deleted');
        } catch {
          // Ignore
        }
      }
    }

    for (const [convId, conv] of Object.entries(this.store.conversations)) {
      if (!conv.memberIds.includes(targetUserId)) continue;
      if (conv.type === 'self' || conv.type === 'dm') {
        delete this.store.conversations[convId];
        delete this.store.messages[convId];
        this.saveMessages(convId);
      } else if (conv.type === 'group') {
        conv.memberIds = conv.memberIds.filter((id) => id !== targetUserId);
        if (conv.adminId === targetUserId) {
          conv.adminId = conv.memberIds[0];
        }
        if (conv.memberIds.length === 0) {
          delete this.store.conversations[convId];
          delete this.store.messages[convId];
          this.saveMessages(convId);
        } else {
          for (const memberId of conv.memberIds) {
            this.sendToUser(memberId, 'conv:updated', { conversation: conv });
          }
        }
      }
    }

    this.store.statuses = this.store.statuses.filter((s) => s.userId !== targetUserId);
    delete this.pinHashes[targetUserId];
    delete this.sessionTokens[targetUserId];
    delete this.deviceTokens[targetUserId];
    delete this.activeSessions[targetUserId];
    delete this.deviceSessions[targetUserId];
    delete this.pushSubscriptions[targetUserId];
    this.saveUsers();
    this.saveConversations();
    this.saveStatuses();
    this.savePinHashes();
    this.saveSessionTokens();
    this.saveDeviceTokens();
    this.saveActiveSessions();
    this.saveDeviceSessions();
    this.savePushSubscriptions();
    this.broadcastAll('user:deleted', { userId: targetUserId });
  }

  private async authenticateUser(
    payload: Record<string, unknown>
  ): Promise<
    | {
        ok: true;
        user: UserProfile;
        sessionToken: string;
        deviceId: string;
        deviceName: string;
        readyPayload: {
          user: UserProfile;
          sessionToken: string;
          vapidPublicKey: string;
          pendingIncomingCalls: Array<{
            call: CallRecord;
            fromUser: UserProfile;
            conversation: Conversation;
          }>;
          devices: DeviceSession[];
          users: UserProfile[];
          conversations: Conversation[];
          messagesByConv: Record<string, ChatMessage[]>;
          calls: CallRecord[];
          statuses: StatusPost[];
        };
        broadcastNewOrOnline: boolean;
      }
    | { ok: false; message: string; status: number; code?: string; activeDeviceName?: string }
  > {
    try {
      const mode =
        payload.mode === 'login'
          ? 'login'
          : payload.mode === 'reconnect'
          ? 'reconnect'
          : 'register';
      const rawHandle = typeof payload.handle === 'string' ? normalizeHandle(payload.handle) : '';
      const rawPin = typeof payload.pin === 'string' ? payload.pin.trim() : '';

      let user: UserProfile | undefined;

      if (mode === 'login') {
        if (!rawHandle) {
          return { ok: false, message: 'Please enter your username or mobile number.', status: 400 };
        }
        const rawHandleKey = `pin:${rawHandle.toLowerCase()}`;
        if (this.checkAuthRateLimit(rawHandleKey) > 0) {
          return {
            ok: false,
            message: 'Too many failed PIN attempts. Please wait a few minutes and try again.',
            status: 429,
          };
        }
        const found = this.findUserByHandleOrCode(rawHandle);
        if (!found) {
          this.recordAuthFailure(rawHandleKey, 8);
          return {
            ok: false,
            message: 'No account found with that username or mobile number.',
            status: 404,
          };
        }
        const userLockKey = `pin:${found.id}`;
        if (this.checkAuthRateLimit(userLockKey) > 0) {
          return {
            ok: false,
            message: 'Too many failed PIN attempts. Please wait a few minutes and try again.',
            status: 429,
          };
        }
        const storedHash = this.pinHashes[found.id];
        if (storedHash) {
          const candidateHash = await hashPin(found.id, rawPin);
          const matched = await timingSafeEqualStr(candidateHash, storedHash);
          if (!matched) {
            this.recordAuthFailure(rawHandleKey, 8);
            this.recordAuthFailure(userLockKey, 8);
            return {
              ok: false,
              message: 'Incorrect PIN / Password. Please try again.',
              status: 401,
            };
          }
          this.clearAuthFailure(rawHandleKey);
          this.clearAuthFailure(userLockKey);
        } else {
          return {
            ok: false,
            message: 'PIN is not configured for this account. Please contact Admin to reset your PIN.',
            status: 403,
          };
        }
        if (found.suspended) {
          return {
            ok: false,
            message: 'Your account has been suspended by the Admin.',
            status: 403,
          };
        }

        const incomingDeviceId =
          typeof payload.deviceId === 'string' && payload.deviceId.trim()
            ? payload.deviceId.trim()
            : crypto.randomUUID();
        const incomingDeviceName =
          typeof payload.deviceName === 'string' && payload.deviceName.trim()
            ? payload.deviceName.trim().slice(0, 60)
            : 'Web Browser';

        const otherSockets = this.ctx.getWebSockets().filter((sock) => {
          if (sock.readyState !== WebSocket.OPEN) return false;
          const att = this.getWsAttachment(sock);
          return att.userId === found.id && att.deviceId !== incomingDeviceId;
        });

        const existingActive = this.activeSessions[found.id];
        const hasOtherActiveDevice =
          otherSockets.length > 0 ||
          Boolean(existingActive && existingActive.deviceId && existingActive.deviceId !== incomingDeviceId);

        const forceLogin = Boolean(payload.forceLogin);
        if (hasOtherActiveDevice && !forceLogin) {
          const activeNames = Array.from(
            new Set(
              [
                ...otherSockets.map((s) => this.getWsAttachment(s).deviceName || 'Another Device'),
                ...(existingActive && existingActive.deviceId !== incomingDeviceId
                  ? [existingActive.deviceName || 'Another Device']
                  : []),
              ].filter(Boolean)
            )
          );
          const activeDeviceName = activeNames.join(', ') || 'Another Device';
          this.sendToUser(found.id, 'auth:login-attempt', {
            time: Date.now(),
            deviceName: incomingDeviceName,
          });
          this.logActivity(
            'user:login-blocked',
            `${found.name} (${found.code})`,
            `Blocked login attempt from ${incomingDeviceName} (active on ${activeDeviceName})`
          );
          return {
            ok: false,
            code: 'ACTIVE_ON_OTHER_DEVICE',
            activeDeviceName,
            message: `This ID is currently active on "${activeDeviceName}". Tap Continue & Logout Other Device to log it out and log in here.`,
            status: 409,
          };
        }

        if (hasOtherActiveDevice && forceLogin) {
          for (const sock of otherSockets) {
            try {
              if (sock.readyState === WebSocket.OPEN) {
                sock.send(
                  JSON.stringify({
                    event: 'auth:force-logout',
                    payload: {
                      message: `You were logged out because this ID was logged in on "${incomingDeviceName}". Your chats remain saved.`,
                    },
                  })
                );
              }
              sock.serializeAttachment({ userId: null } satisfies WsAttachment);
              sock.close(4001, 'Logged in on another device');
            } catch {
              // Ignore closed socket
            }
          }
          // Strictly remove all other device sessions, tokens & push subscriptions
          if (this.deviceSessions[found.id]) {
            this.deviceSessions[found.id] = this.deviceSessions[found.id].filter(
              (d) => d.id === incomingDeviceId
            );
            this.saveDeviceSessions();
          }
          this.logActivity(
            'user:force-logout',
            `${found.name} (${found.code})`,
            `Force-logged out other device(s) from ${incomingDeviceName}`
          );
        }

        found.online = true;
        found.lastSeen = Date.now();
        user = found;
        this.logActivity('user:login', `${found.name} (${found.code})`, 'Logged into account');
      } else if (mode === 'reconnect') {
        const requestedId = typeof payload.userId === 'string' ? payload.userId.trim() : '';
        const existingUser = requestedId ? this.store.users[requestedId] : undefined;
        if (!existingUser) {
          return {
            ok: false,
            message: 'Account not found. Please log in or create an account.',
            status: 404,
          };
        }
        if (existingUser.suspended) {
          return {
            ok: false,
            message: 'Your account has been suspended by the Admin.',
            status: 403,
          };
        }
        const incomingDeviceId =
          typeof payload.deviceId === 'string' && payload.deviceId.trim()
            ? payload.deviceId.trim()
            : undefined;
        const providedToken = typeof payload.sessionToken === 'string' ? payload.sessionToken : '';
        if (!this.isValidSessionToken(existingUser.id, providedToken, incomingDeviceId)) {
          const active = this.activeSessions[existingUser.id];
          if (active && (!incomingDeviceId || active.deviceId !== incomingDeviceId)) {
            return {
              ok: false,
              code: 'LOGGED_IN_ELSEWHERE',
              activeDeviceName: active.deviceName,
              message: `You were logged out because this ID is active on "${active.deviceName}".`,
              status: 401,
            };
          }
          return {
            ok: false,
            message: 'Session expired. Please log in with your username/mobile and PIN.',
            status: 401,
          };
        }
        existingUser.online = true;
        existingUser.lastSeen = Date.now();
        user = existingUser;
      } else {
        if (!this.adminSettings.allowRegistrations) {
          return {
            ok: false,
            message: 'New registrations are currently paused by the Admin.',
            status: 403,
          };
        }
        if (rawHandle.length < 3) {
          return {
            ok: false,
            message: 'Enter a username or mobile number (at least 3 characters).',
            status: 400,
          };
        }
        if (rawPin.length < 4) {
          return {
            ok: false,
            message: 'Please set a PIN / Password (at least 4 characters).',
            status: 400,
          };
        }
        const collision = Object.values(this.store.users).find(
          (u) => (u.handle || '').toLowerCase() === rawHandle.toLowerCase()
        );
        if (collision) {
          return {
            ok: false,
            message: `"${formatDisplayCode(rawHandle)}" is already registered. Switch to Login to access your saved chats.`,
            status: 409,
          };
        }

        const rawNewId = typeof payload.userId === 'string' ? payload.userId.trim() : '';
        const newId =
          rawNewId &&
          isSafeObjectKey(rawNewId) &&
          /^[a-zA-Z0-9_-]{6,64}$/.test(rawNewId) &&
          !this.store.users[rawNewId]
            ? rawNewId
            : crypto.randomUUID();
        const name =
          typeof payload.name === 'string' && payload.name.trim()
            ? payload.name.trim().slice(0, 40)
            : 'Guest';
        const about =
          typeof payload.about === 'string' && payload.about.trim()
            ? payload.about.trim().slice(0, 120)
            : 'Hey there! I am using BaatCheet.';
        const avatarUrl =
          typeof payload.avatarUrl === 'string' && isSafeMediaUrl(payload.avatarUrl)
            ? payload.avatarUrl.trim()
            : undefined;
        const avatarColor =
          typeof payload.avatarColor === 'string'
            ? payload.avatarColor
            : AVATAR_COLORS[Math.abs(newId.charCodeAt(0)) % AVATAR_COLORS.length];

        user = {
          id: newId,
          handle: rawHandle,
          code: formatDisplayCode(rawHandle),
          name,
          about,
          avatarUrl,
          avatarColor,
          online: true,
          lastSeen: Date.now(),
          hiddenFromDirectory: !this.adminSettings.autoDiscoverable,
          blockedUserIds: [],
          hiddenContactIds: [],
          hiddenConvIds: [],
        };
        this.pinHashes[user.id] = await hashPin(user.id, rawPin);
        this.savePinHashes();
        this.logActivity('user:register', `${user.name} (${user.code})`, 'Created new account');
      }

      const rawDevId = typeof payload.deviceId === 'string' ? payload.deviceId.trim().slice(0, 80) : '';
      const deviceId = rawDevId && isSafeObjectKey(rawDevId) ? rawDevId : crypto.randomUUID();
      const deviceName =
        typeof payload.deviceName === 'string' && payload.deviceName.trim()
          ? payload.deviceName.trim().slice(0, 60)
          : 'Web Browser';

      const providedToken = typeof payload.sessionToken === 'string' ? payload.sessionToken : '';
      const sessionToken =
        mode === 'reconnect' && providedToken
          ? providedToken
          : crypto.randomUUID();
      this.sessionTokens[user.id] = sessionToken;
      this.saveSessionTokens();

      // Strictly keep ONLY one active session / token / device / push sub on fresh login or register
      if (mode !== 'reconnect') {
        this.deviceTokens[user.id] = { [deviceId]: sessionToken };
        this.activeSessions[user.id] = {
          deviceId,
          deviceName,
          token: sessionToken,
          loginAt: Date.now(),
        };
        if (this.deviceSessions[user.id]) {
          this.deviceSessions[user.id] = this.deviceSessions[user.id].filter((d) => d.id === deviceId);
        }
        if (this.pushSubscriptions[user.id]) {
          const kept = this.pushSubscriptions[user.id][deviceId];
          this.pushSubscriptions[user.id] = kept ? { [deviceId]: kept } : {};
          this.savePushSubscriptions();
        }
      } else {
        this.deviceTokens[user.id] = { [deviceId]: sessionToken };
        if (!this.activeSessions[user.id]) {
          this.activeSessions[user.id] = {
            deviceId,
            deviceName,
            token: sessionToken,
            loginAt: Date.now(),
          };
        } else {
          this.activeSessions[user.id].deviceName = deviceName;
        }
      }
      this.saveDeviceTokens();
      this.saveActiveSessions();

      this.upsertDeviceSession(user.id, deviceId, deviceName, true);

      this.store.users[user.id] = user;

      const selfId = `self:${user.id}`;
      let convsChanged = false;
      if (!this.store.conversations[selfId]) {
        this.store.conversations[selfId] = {
          id: selfId,
          type: 'self',
          name: 'Saved Messages',
          memberIds: [user.id],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        this.store.messages[selfId] = [];
        this.saveMessages(selfId);
        convsChanged = true;
      }

      for (const conv of this.getUserConversations(user.id)) {
        const msgs = this.store.messages[conv.id] || [];
        let updated = false;
        for (const m of msgs) {
          if (!m.deliveredTo.includes(user.id)) {
            m.deliveredTo.push(user.id);
            updated = true;
            this.sendToUser(m.senderId, 'msg:status', {
              conversationId: conv.id,
              messageIds: [m.id],
              deliveredBy: user.id,
            });
          }
        }
        if (updated) this.saveMessages(conv.id);
      }

      this.saveUsers();
      if (convsChanged) this.saveConversations();

      const vapid = await this.getOrCreateVapidKeys();
      return {
        ok: true,
        user,
        sessionToken,
        deviceId,
        deviceName,
        readyPayload: {
          user,
          sessionToken,
          vapidPublicKey: vapid.publicKeyB64,
          pendingIncomingCalls: this.getPendingIncomingCallsFor(user.id),
          devices: this.getDevicesForUser(user.id),
          users: this.getVisibleUsersFor(user.id),
          conversations: this.getUserConversations(user.id),
          messagesByConv: this.getMessagesForUser(user.id),
          calls: this.getCallsForUser(user.id),
          statuses: this.getActiveStatuses(),
        },
        broadcastNewOrOnline: !user.hiddenFromDirectory,
      };
    } catch (err) {
      console.error('authenticateUser error:', err);
      return {
        ok: false,
        message: 'Could not complete sign-in. Please try again.',
        status: 500,
      };
    }
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureInit();
    const url = new URL(request.url);

    if (url.pathname === '/api/health') {
      return Response.json({
        ok: true,
        runtime: 'cloudflare-workers',
        usersCount: Object.keys(this.store.users).length,
      });
    }

    if (url.pathname === '/api/sync' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        userId?: string;
        sessionToken?: string;
        deviceId?: string;
      };
      const uid = typeof body.userId === 'string' ? body.userId.trim() : '';
      const tok = typeof body.sessionToken === 'string' ? body.sessionToken : '';
      const devId = typeof body.deviceId === 'string' ? body.deviceId.trim() : undefined;
      const user = uid ? this.store.users[uid] : undefined;
      if (!user || user.suspended) {
        return Response.json({ ok: false }, { status: 401 });
      }
      const hasAnyToken = Boolean(
        this.sessionTokens[uid] || this.deviceTokens[uid] || this.activeSessions[uid]
      );
      if (hasAnyToken && !this.isValidSessionToken(uid, tok, devId)) {
        const active = this.activeSessions[uid];
        if (active && (!devId || active.deviceId !== devId)) {
          return Response.json(
            {
              ok: false,
              code: 'LOGGED_IN_ELSEWHERE',
              message: `You were logged out because this ID is active on "${active.deviceName}".`,
            },
            { status: 401 }
          );
        }
        return Response.json({ ok: false }, { status: 401 });
      }
      const vapid = await this.getOrCreateVapidKeys();
      return Response.json({
        ok: true,
        user,
        vapidPublicKey: vapid.publicKeyB64,
        pendingIncomingCalls: this.getPendingIncomingCallsFor(uid),
        devices: this.getDevicesForUser(uid),
        users: this.getVisibleUsersFor(uid),
        conversations: this.getUserConversations(uid),
        messagesByConv: this.getMessagesForUser(uid),
        calls: this.getCallsForUser(uid),
        statuses: this.getActiveStatuses(),
      });
    }

    if (url.pathname === '/api/push/vapid-public-key' && request.method === 'GET') {
      const vapid = await this.getOrCreateVapidKeys();
      return Response.json({ ok: true, publicKey: vapid.publicKeyB64 });
    }

    if (url.pathname === '/api/push/subscribe' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        userId?: string;
        sessionToken?: string;
        deviceId?: string;
        subscription?: {
          endpoint?: string;
          keys?: { p256dh?: string; auth?: string };
        };
      };
      const uid = typeof body.userId === 'string' ? body.userId.trim() : '';
      const tok = typeof body.sessionToken === 'string' ? body.sessionToken : '';
      const rawDevId = typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim().slice(0, 80) : 'default';
      const devId = isSafeObjectKey(rawDevId) ? rawDevId : '';
      if (!devId || !uid || !this.store.users[uid] || !this.isValidSessionToken(uid, tok, devId)) {
        return Response.json({ ok: false }, { status: 401 });
      }
      const endpoint = typeof body.subscription?.endpoint === 'string' ? body.subscription.endpoint.trim() : '';
      const p256dh = typeof body.subscription?.keys?.p256dh === 'string' ? body.subscription.keys.p256dh.trim() : '';
      const auth = typeof body.subscription?.keys?.auth === 'string' ? body.subscription.keys.auth.trim() : '';
      if (!endpoint || !p256dh || !auth || !isSafePushEndpoint(endpoint) || p256dh.length > 256 || auth.length > 128) {
        return Response.json({ ok: false, error: 'Invalid push subscription' }, { status: 400 });
      }
      if (!this.pushSubscriptions[uid]) this.pushSubscriptions[uid] = {};
      this.pushSubscriptions[uid][devId] = {
        endpoint,
        p256dh,
        auth,
        updatedAt: Date.now(),
      };
      this.savePushSubscriptions();
      return Response.json({ ok: true });
    }

    if (url.pathname === '/api/push/unsubscribe' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        userId?: string;
        sessionToken?: string;
        deviceId?: string;
      };
      const uid = typeof body.userId === 'string' ? body.userId.trim() : '';
      const tok = typeof body.sessionToken === 'string' ? body.sessionToken : '';
      const devId = typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : 'default';
      if (!uid || !this.isValidSessionToken(uid, tok, devId)) {
        return Response.json({ ok: false }, { status: 401 });
      }
      if (this.pushSubscriptions[uid]) {
        delete this.pushSubscriptions[uid][devId];
        this.savePushSubscriptions();
      }
      return Response.json({ ok: true });
    }

    if (url.pathname === '/api/push/test' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as {
        userId?: string;
        sessionToken?: string;
        deviceId?: string;
      };
      const uid = typeof body.userId === 'string' ? body.userId.trim() : '';
      const tok = typeof body.sessionToken === 'string' ? body.sessionToken : '';
      const devId = typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : undefined;
      if (!uid || !this.store.users[uid] || !this.isValidSessionToken(uid, tok, devId)) {
        return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }
      const sent = await this.sendPushToUser(uid, {
        type: 'nudge',
        title: 'BaatCheet',
        body: 'Tap to open',
        senderId: uid,
        time: Date.now(),
      });
      return Response.json({
        ok: sent > 0,
        sent,
        subscribedDevices: Object.keys(this.pushSubscriptions[uid] || {}).length,
      });
    }

    if (url.pathname === '/api/admin/login' && request.method === 'POST') {
      const ipKey = request.headers.get('CF-Connecting-IP') || 'global';
      const adminRateKey = `admin:${ipKey}`;
      if (this.checkAuthRateLimit(adminRateKey) > 0) {
        return Response.json(
          { ok: false, error: 'Too many failed attempts. Please wait a few minutes.' },
          { status: 429 }
        );
      }
      const body = (await request.json().catch(() => ({}))) as { password?: string };
      const adminKey = this.env.ADMIN_KEY?.trim();
      if (!adminKey) {
        return Response.json({ ok: false, error: 'ADMIN_KEY secret is not configured.' }, { status: 500 });
      }
      const provided = typeof body.password === 'string' ? body.password : '';
      const matched = Boolean(provided) && (await timingSafeEqualStr(provided, adminKey));
      if (!matched) {
        this.recordAuthFailure(adminRateKey, 6);
        return Response.json({ ok: false, error: 'Invalid Admin Password.' }, { status: 401 });
      }
      this.clearAuthFailure(adminRateKey);
      const token = crypto.randomUUID();
      this.adminTokens[token] = Date.now() + 24 * 60 * 60 * 1000;
      this.saveAdminTokens();
      this.logActivity('admin:login', 'Admin', 'Admin logged into control panel');
      return Response.json({ ok: true, token });
    }

    if (url.pathname.startsWith('/api/admin/')) {
      if (!this.verifyAdminAuth(request)) {
        return Response.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }

      if (url.pathname === '/api/admin/dashboard' && request.method === 'GET') {
        const usersList = Object.values(this.store.users).map((u) => {
          const msgCount = Object.values(this.store.messages).reduce(
            (acc, list) => acc + list.filter((m) => m.senderId === u.id).length,
            0
          );
          const pushSubCount = Object.keys(this.pushSubscriptions[u.id] || {}).length;
          return {
            ...u,
            online: this.isUserOnline(u.id),
            messageCount: msgCount,
            pushSubCount,
          };
        });

        const isPermMissing = (u: (typeof usersList)[number]) => {
          const p = u.permissions;
          if (!p) return true;
          return p.notifications !== 'granted' || p.microphone !== 'granted' || p.camera !== 'granted';
        };

        const convsList = Object.values(this.store.conversations)
          .filter((c) => c.type !== 'self')
          .map((c) => ({
            ...c,
            messageCount: (this.store.messages[c.id] || []).length,
            memberNames: c.memberIds.map((id) => this.store.users[id]?.name || id),
          }))
          .sort((a, b) => b.updatedAt - a.updatedAt);

        const totalMessages = Object.values(this.store.messages).reduce((acc, l) => acc + l.length, 0);

        return Response.json({
          ok: true,
          stats: {
            totalUsers: usersList.length,
            onlineUsers: usersList.filter((u) => u.online).length,
            missingPermissions: usersList.filter(isPermMissing).length,
            suspendedUsers: usersList.filter((u) => u.suspended).length,
            hiddenUsers: usersList.filter((u) => u.hiddenFromDirectory).length,
            totalConversations: convsList.length,
            totalMessages,
            activeCalls: this.activeCalls.size,
            activeStatuses: this.getActiveStatuses().length,
          },
          settings: this.adminSettings,
          users: usersList,
          conversations: convsList,
          statuses: this.getActiveStatuses(),
          activityLogs: this.activityLogs,
        });
      }

      if (url.pathname === '/api/admin/user/request-permissions' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as {
          userId?: string;
          message?: string;
        };
        const targetId = typeof body.userId === 'string' ? body.userId.trim() : '';
        const customMessage =
          typeof body.message === 'string' && body.message.trim()
            ? body.message.trim().slice(0, 160)
            : 'Please allow Camera, Microphone & Notifications so Audio/Video calls & alerts work smoothly.';
        const now = Date.now();
        const targets =
          targetId === 'all'
            ? Object.values(this.store.users).filter((u) => {
                const p = u.permissions;
                return !p || p.notifications !== 'granted' || p.microphone !== 'granted' || p.camera !== 'granted';
              })
            : targetId && this.store.users[targetId]
            ? [this.store.users[targetId]]
            : [];

        if (targets.length === 0) {
          return Response.json(
            { ok: false, error: targetId === 'all' ? 'All users already granted permissions.' : 'User not found' },
            { status: targetId === 'all' ? 200 : 404 }
          );
        }

        let onlineSent = 0;
        let pushSent = 0;
        for (const u of targets) {
          u.forcePermissionPromptAt = now;
          if (this.isUserOnline(u.id)) {
            onlineSent += 1;
          }
          this.sendToUser(u.id, 'admin:request-permissions', {
            requestedAt: now,
            message: customMessage,
          });
          if (this.hasPushSubscriptions(u.id)) {
            pushSent += await this.sendPushToUser(u.id, {
              type: 'nudge',
              title: 'BaatCheet',
              body: 'Tap to open',
              senderId: 'admin',
              time: now,
            });
          }
        }
        this.saveUsers();
        this.logActivity(
          'admin:request-permissions',
          'Admin',
          targetId === 'all'
            ? `Forced permission popup for ${targets.length} users (${onlineSent} online)`
            : `Forced permission popup for ${targets[0].name} (${targets[0].code})`
        );
        return Response.json({
          ok: true,
          count: targets.length,
          onlineSent,
          pushSent,
        });
      }

      if (url.pathname === '/api/admin/user/toggle-directory' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { userId?: string; hiddenFromDirectory?: boolean };
        const user = body.userId ? this.store.users[body.userId] : undefined;
        if (!user) return Response.json({ ok: false, error: 'User not found' }, { status: 404 });

        user.hiddenFromDirectory = Boolean(body.hiddenFromDirectory);
        this.saveUsers();
        this.sendToUser(user.id, 'user:updated', { user });
        if (user.hiddenFromDirectory) {
          this.broadcastAll('user:hidden', { userId: user.id }, user.id);
        } else {
          this.broadcastAll('user:updated', { user: sanitizePublicUser(user) }, user.id);
        }
        this.logActivity(
          'admin:directory',
          'Admin',
          `${user.name} (${user.code}) ${user.hiddenFromDirectory ? 'hidden from' : 'shown in'} contacts`
        );
        return Response.json({ ok: true, user });
      }

      if (url.pathname === '/api/admin/user/toggle-suspend' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { userId?: string; suspended?: boolean };
        const user = body.userId ? this.store.users[body.userId] : undefined;
        if (!user) return Response.json({ ok: false, error: 'User not found' }, { status: 404 });

        user.suspended = Boolean(body.suspended);
        this.saveUsers();
        if (user.suspended) {
          for (const ws of this.ctx.getWebSockets()) {
            if (this.getWsUserId(ws) === user.id) {
              try {
                ws.send(JSON.stringify({ event: 'account:suspended', payload: { message: 'Your account was suspended by Admin.' } }));
                ws.serializeAttachment({ userId: null } satisfies WsAttachment);
                ws.close(1008, 'Suspended');
              } catch {
                // Ignore
              }
            }
          }
          user.online = false;
          this.saveUsers();
        }
        this.sendToUser(user.id, 'user:updated', { user });
        this.broadcastAll('user:updated', { user: sanitizePublicUser(user) }, user.id);
        this.logActivity(
          'admin:suspend',
          'Admin',
          `${user.name} (${user.code}) ${user.suspended ? 'suspended' : 'unsuspended'}`
        );
        return Response.json({ ok: true, user });
      }

      if (url.pathname === '/api/admin/user/reset-pin' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { userId?: string; newPin?: string };
        const user = body.userId ? this.store.users[body.userId] : undefined;
        if (!user) return Response.json({ ok: false, error: 'User not found' }, { status: 404 });
        const pin = (body.newPin || '').trim();
        if (pin.length < 4) return Response.json({ ok: false, error: 'PIN must be at least 4 characters' }, { status: 400 });

        this.pinHashes[user.id] = await hashPin(user.id, pin);
        delete this.sessionTokens[user.id];
        delete this.deviceTokens[user.id];
        delete this.activeSessions[user.id];
        this.savePinHashes();
        this.saveSessionTokens();
        this.saveDeviceTokens();
        this.saveActiveSessions();
        this.logActivity('admin:reset-pin', 'Admin', `Reset PIN for ${user.name} (${user.code})`);
        return Response.json({ ok: true });
      }

      if (url.pathname === '/api/admin/user/delete' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { userId?: string };
        const user = body.userId ? this.store.users[body.userId] : undefined;
        if (!user) return Response.json({ ok: false, error: 'User not found' }, { status: 404 });
        const label = `${user.name} (${user.code})`;
        this.permanentlyDeleteUser(user.id);
        this.logActivity('admin:delete-user', 'Admin', `Permanently deleted ${label}`);
        return Response.json({ ok: true });
      }

      if (url.pathname === '/api/admin/settings' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as Partial<AdminSettings>;
        if (typeof body.autoDiscoverable === 'boolean') {
          this.adminSettings.autoDiscoverable = body.autoDiscoverable;
        }
        if (typeof body.allowRegistrations === 'boolean') {
          this.adminSettings.allowRegistrations = body.allowRegistrations;
        }
        this.saveAdminSettings();
        this.logActivity(
          'admin:settings',
          'Admin',
          `Updated settings: autoDiscoverable=${this.adminSettings.autoDiscoverable}, allowRegistrations=${this.adminSettings.allowRegistrations}`
        );
        return Response.json({ ok: true, settings: this.adminSettings });
      }

      if (url.pathname === '/api/admin/conversation/messages' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { conversationId?: string };
        const convId = body.conversationId || '';
        const msgs = (this.store.messages[convId] || []).slice(-50);
        return Response.json({ ok: true, messages: msgs });
      }

      if (url.pathname === '/api/admin/conversation/delete' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { conversationId?: string };
        const convId = body.conversationId || '';
        const conv = this.store.conversations[convId];
        if (!conv) return Response.json({ ok: false, error: 'Conversation not found' }, { status: 404 });
        for (const mid of conv.memberIds) {
          this.sendToUser(mid, 'conv:removed', { conversationId: convId });
        }
        delete this.store.conversations[convId];
        delete this.store.messages[convId];
        this.saveConversations();
        this.saveMessages(convId);
        this.logActivity('admin:delete-conv', 'Admin', `Deleted conversation ${conv.name || convId}`);
        return Response.json({ ok: true });
      }

      if (url.pathname === '/api/admin/status/delete' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { statusId?: string };
        const idx = this.store.statuses.findIndex((s) => s.id === body.statusId);
        if (idx === -1) return Response.json({ ok: false, error: 'Status not found' }, { status: 404 });
        const removed = this.store.statuses.splice(idx, 1)[0];
        this.saveStatuses();
        this.broadcastAll('status:deleted', { statusId: removed.id });
        this.logActivity('admin:delete-status', 'Admin', `Deleted status ${removed.id}`);
        return Response.json({ ok: true });
      }

      if (url.pathname === '/api/admin/broadcast' && request.method === 'POST') {
        const body = (await request.json().catch(() => ({}))) as { message?: string };
        const msg = (body.message || '').trim();
        if (!msg) return Response.json({ ok: false, error: 'Message required' }, { status: 400 });
        this.broadcastAll('admin:announcement', { message: msg });
        this.logActivity('admin:broadcast', 'Admin', `Broadcast: "${msg.slice(0, 80)}"`);
        return Response.json({ ok: true });
      }

      return Response.json({ ok: false, error: 'Unknown admin endpoint' }, { status: 404 });
    }

    if (url.pathname === '/api/auth' && request.method === 'POST') {
      const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
      const result = await this.authenticateUser(body);
      if (!result.ok) {
        return Response.json(
          { ok: false, code: result.code, message: result.message },
          { status: result.status }
        );
      }
      if (result.broadcastNewOrOnline) {
        this.broadcastAll('user:updated', { user: sanitizePublicUser(result.user) }, result.user.id);
      }
      return Response.json({ ok: true, ...result.readyPayload });
    }

    if (url.pathname === '/ws') {
      if (request.headers.get('Upgrade') !== 'websocket') {
        return new Response('Expected WebSocket upgrade', { status: 426 });
      }
      const pair = new WebSocketPair();
      const [client, server] = Object.values(pair);
      this.ctx.acceptWebSocket(server);
      server.serializeAttachment({ userId: null } satisfies WsAttachment);
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Not found', { status: 404 });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer) {
    this.ensureInit();
    const byteLen = typeof message === 'string' ? message.length : message.byteLength;
    if (byteLen > 1_500_000) {
      return;
    }
    const rawText = typeof message === 'string' ? message : new TextDecoder().decode(message);

    let parsed: { event?: unknown; payload?: unknown };
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return;
    }

    if (!parsed || typeof parsed !== 'object' || typeof parsed.event !== 'string') {
      return;
    }
    const event = parsed.event;
    const payload: Record<string, unknown> =
      parsed.payload && typeof parsed.payload === 'object' && !Array.isArray(parsed.payload)
        ? (parsed.payload as Record<string, unknown>)
        : {};
    const preAtt = this.getWsAttachment(ws);
    if (preAtt.userId && event !== 'auth:register') {
      const active = this.activeSessions[preAtt.userId];
      if (active && preAtt.deviceId && active.deviceId !== preAtt.deviceId) {
        try {
          ws.send(
            JSON.stringify({
              event: 'auth:force-logout',
              payload: {
                message: `You were logged out because this ID is active on "${active.deviceName}".`,
              },
            })
          );
          ws.serializeAttachment({ userId: null } satisfies WsAttachment);
          ws.close(4001, 'Logged in on another device');
        } catch {
          // Ignore
        }
        return;
      }
    }

    if (event === 'ping') {
      ws.send('{"event":"pong"}');
      return;
    }
    let currentUserId = this.getWsUserId(ws);

    if (event === 'auth:register') {
      const result = await this.authenticateUser(payload);
      if (!result.ok) {
        ws.send(
          JSON.stringify({
            event: 'auth:error',
            payload: {
              message: result.message,
              code: result.code,
              activeDeviceName: result.activeDeviceName,
            },
          })
        );
        return;
      }

      currentUserId = result.user.id;
      ws.serializeAttachment({
        userId: result.user.id,
        deviceId: result.deviceId,
        deviceName: result.deviceName,
      } satisfies WsAttachment);

      const readyJson = JSON.stringify({
        event: 'auth:ready',
        payload: result.readyPayload,
      });

      // Cloudflare Workers WebSocket frames have a 1 MiB limit; if a heavy account exceeds 750 KB,
      // send a lightweight auth:ready immediately and let the client hydrate full media via HTTP /api/sync.
      if (readyJson.length <= 750_000) {
        try {
          ws.send(readyJson);
        } catch {
          ws.send(
            JSON.stringify({
              event: 'auth:ready',
              payload: {
                ...result.readyPayload,
                messagesByConv: {},
                needsHttpSync: true,
              },
            })
          );
        }
      } else {
        ws.send(
          JSON.stringify({
            event: 'auth:ready',
            payload: {
              ...result.readyPayload,
              messagesByConv: {},
              needsHttpSync: true,
            },
          })
        );
      }

      this.sendToUser(result.user.id, 'devices:updated', {
        devices: this.getDevicesForUser(result.user.id),
      });

      if (result.broadcastNewOrOnline) {
        this.broadcastAll('user:updated', { user: sanitizePublicUser(result.user) }, result.user.id);
      }
      return;
    }

    if (!currentUserId) return;
    const me = this.store.users[currentUserId];
    if (!me) return;

    if (event === 'devices:list') {
      ws.send(
        JSON.stringify({
          event: 'devices:updated',
          payload: { devices: this.getDevicesForUser(currentUserId) },
        })
      );
      return;
    }

    if (event === 'devices:logout') {
      const targetDeviceId = String(payload.deviceId || '');
      const currentAtt = this.getWsAttachment(ws);
      if (!targetDeviceId) return;

      for (const sock of this.ctx.getWebSockets()) {
        const att = this.getWsAttachment(sock);
        if (att.userId !== currentUserId) continue;
        const shouldKick =
          targetDeviceId === 'others'
            ? att.deviceId !== currentAtt.deviceId
            : att.deviceId === targetDeviceId;
        if (!shouldKick) continue;

        try {
          if (sock.readyState === WebSocket.OPEN) {
            sock.send(
              JSON.stringify({
                event: 'auth:force-logout',
                payload: {
                  message: 'You were logged out from Linked Devices in Settings.',
                },
              })
            );
          }
          sock.serializeAttachment({ userId: null } satisfies WsAttachment);
          sock.close(4001, 'Logged out remotely');
        } catch {
          // Ignore
        }
      }

      const existingList = this.deviceSessions[currentUserId] || [];
      if (targetDeviceId === 'others') {
        this.deviceSessions[currentUserId] = existingList.filter(
          (d) => d.id === currentAtt.deviceId
        );
        if (this.deviceTokens[currentUserId] && currentAtt.deviceId) {
          const keep = this.deviceTokens[currentUserId][currentAtt.deviceId];
          this.deviceTokens[currentUserId] = keep ? { [currentAtt.deviceId]: keep } : {};
          this.saveDeviceTokens();
        }
      } else {
        this.deviceSessions[currentUserId] = existingList.filter(
          (d) => d.id !== targetDeviceId
        );
        if (this.deviceTokens[currentUserId]) {
          delete this.deviceTokens[currentUserId][targetDeviceId];
          this.saveDeviceTokens();
        }
        if (this.pushSubscriptions[currentUserId]) {
          delete this.pushSubscriptions[currentUserId][targetDeviceId];
          this.savePushSubscriptions();
        }
        if (this.activeSessions[currentUserId]?.deviceId === targetDeviceId) {
          delete this.activeSessions[currentUserId];
          this.saveActiveSessions();
        }
      }
      this.saveDeviceSessions();

      this.sendToUser(currentUserId, 'devices:updated', {
        devices: this.getDevicesForUser(currentUserId),
      });
      return;
    }

    if (event === 'auth:logout') {
      const currentAtt = this.getWsAttachment(ws);
      const devId = currentAtt.deviceId;
      if (devId && this.deviceSessions[currentUserId]) {
        this.deviceSessions[currentUserId] = this.deviceSessions[currentUserId].filter(
          (d) => d.id !== devId
        );
        this.saveDeviceSessions();
      }
      if (devId && this.deviceTokens[currentUserId]) {
        delete this.deviceTokens[currentUserId][devId];
        this.saveDeviceTokens();
      }
      if (devId && this.pushSubscriptions[currentUserId]) {
        delete this.pushSubscriptions[currentUserId][devId];
        this.savePushSubscriptions();
      }
      if (this.activeSessions[currentUserId] && (!devId || this.activeSessions[currentUserId].deviceId === devId)) {
        delete this.activeSessions[currentUserId];
        this.saveActiveSessions();
      }
      ws.serializeAttachment({ userId: null } satisfies WsAttachment);
      const stillConnected = this.ctx
        .getWebSockets()
        .some((s) => s !== ws && s.readyState === WebSocket.OPEN && this.getWsUserId(s) === currentUserId);
      if (!stillConnected) {
        me.online = false;
        me.lastSeen = Date.now();
        this.saveUsers();
        this.broadcastAll('user:updated', { user: sanitizePublicUser(me) }, currentUserId);
      } else {
        this.sendToUser(currentUserId, 'devices:updated', {
          devices: this.getDevicesForUser(currentUserId),
        });
      }
      try {
        ws.close(1000, 'User logged out');
      } catch {
        // Ignore
      }
      return;
    }

    if (event === 'user:permissions-report') {
      const raw = (payload.permissions || {}) as Partial<UserPermissionSnapshot>;
      const validNotif = ['granted', 'denied', 'default', 'unsupported'];
      const validMedia = ['granted', 'denied', 'prompt', 'unknown'];
      const snapshot: UserPermissionSnapshot = {
        notifications: validNotif.includes(String(raw.notifications))
          ? (raw.notifications as UserPermissionSnapshot['notifications'])
          : 'default',
        microphone: validMedia.includes(String(raw.microphone))
          ? (raw.microphone as UserPermissionSnapshot['microphone'])
          : 'unknown',
        camera: validMedia.includes(String(raw.camera))
          ? (raw.camera as UserPermissionSnapshot['camera'])
          : 'unknown',
        pushSubscribed: Boolean(raw.pushSubscribed) || this.hasPushSubscriptions(currentUserId),
        updatedAt: Date.now(),
      };
      me.permissions = snapshot;
      this.saveUsers();
      return;
    }

    if (event === 'profile:update') {
      if (typeof payload.handle === 'string') {
        const nextHandle = normalizeHandle(payload.handle);
        if (nextHandle.length >= 3) {
          const collision = Object.values(this.store.users).find(
            (u) => u.id !== currentUserId && u.handle.toLowerCase() === nextHandle.toLowerCase()
          );
          if (collision) {
            this.sendToUser(currentUserId, 'profile:error', {
              message: `"${formatDisplayCode(nextHandle)}" is already in use.`,
            });
            return;
          }
          me.handle = nextHandle;
          me.code = formatDisplayCode(nextHandle);
        }
      }
      if (typeof payload.name === 'string' && payload.name.trim()) {
        me.name = payload.name.trim().slice(0, 40);
      }
      if (typeof payload.about === 'string') {
        me.about = payload.about.trim().slice(0, 120) || 'Hey there! I am using BaatCheet.';
      }
      if (payload.avatarUrl !== undefined) {
        if (payload.avatarUrl === '' || payload.avatarUrl === null) {
          me.avatarUrl = undefined;
        } else if (typeof payload.avatarUrl === 'string' && isSafeMediaUrl(payload.avatarUrl)) {
          me.avatarUrl = payload.avatarUrl.trim();
        }
      }
      if (typeof payload.avatarColor === 'string') {
        me.avatarColor = payload.avatarColor;
      }
      if (typeof payload.newPin === 'string' && payload.newPin.trim().length >= 4) {
        this.pinHashes[currentUserId] = await hashPin(currentUserId, payload.newPin.trim());
        this.savePinHashes();
      }
      this.saveUsers();
      this.sendToUser(currentUserId, 'user:updated', { user: me });
      this.broadcastAll('user:updated', { user: sanitizePublicUser(me) }, currentUserId);
      this.sendToUser(currentUserId, 'profile:saved', { user: me });
      return;
    }

    if (event === 'account:delete') {
      this.permanentlyDeleteUser(currentUserId);
      return;
    }

    if (event === 'contact:remove') {
      const targetUserId = String(payload.targetUserId || '');
      const mode = String(payload.mode || 'hide');
      if (!targetUserId || targetUserId === currentUserId) return;
      const target = this.store.users[targetUserId];
      if (!target) return;

      me.hiddenContactIds = Array.from(new Set([...(me.hiddenContactIds || []), targetUserId]));
      const dmId = getDmConversationId(currentUserId, targetUserId);
      me.hiddenConvIds = Array.from(new Set([...(me.hiddenConvIds || []), dmId]));
      const dmConv = this.store.conversations[dmId];
      if (dmConv) {
        dmConv.clearedAt = dmConv.clearedAt || {};
        dmConv.clearedAt[currentUserId] = Date.now();
        this.saveConversations();
      }

      if (mode === 'block') {
        me.blockedUserIds = Array.from(new Set([...(me.blockedUserIds || []), targetUserId]));
      }

      this.saveUsers();
      this.sendToUser(currentUserId, 'user:updated', { user: me });
      this.sendToUser(currentUserId, 'conv:removed', { conversationId: dmId });
      return;
    }

    if (event === 'user:toggle-block') {
      const targetUserId = String(payload.targetUserId || '');
      if (!targetUserId || targetUserId === currentUserId || !this.store.users[targetUserId]) return;
      const currentBlocked = new Set(me.blockedUserIds || []);
      if (currentBlocked.has(targetUserId)) {
        currentBlocked.delete(targetUserId);
      } else {
        currentBlocked.add(targetUserId);
      }
      me.blockedUserIds = Array.from(currentBlocked);
      this.saveUsers();
      this.sendToUser(currentUserId, 'user:updated', { user: me });
      return;
    }

    if (event === 'conv:open-dm') {
      const targetUserId = String(payload.targetUserId || '');
      if (!this.store.users[targetUserId]) return;

      me.hiddenContactIds = (me.hiddenContactIds || []).filter((id) => id !== targetUserId);
      const convId = getDmConversationId(currentUserId, targetUserId);
      me.hiddenConvIds = (me.hiddenConvIds || []).filter((id) => id !== convId);

      let conv = this.store.conversations[convId];
      if (!conv) {
        conv = {
          id: convId,
          type: targetUserId === currentUserId ? 'self' : 'dm',
          name: targetUserId === currentUserId ? 'Saved Messages' : undefined,
          memberIds: targetUserId === currentUserId ? [currentUserId] : [currentUserId, targetUserId],
          createdAt: Date.now(),
          updatedAt: Date.now(),
        };
        this.store.conversations[convId] = conv;
        this.store.messages[convId] = [];
        this.saveConversations();
        this.saveMessages(convId);
      }
      this.saveUsers();
      this.sendToUser(currentUserId, 'user:updated', { user: me });

      for (const memberId of conv.memberIds) {
        const member = this.store.users[memberId];
        if (memberId !== currentUserId && member?.hiddenConvIds?.includes(convId)) continue;
        const clearedAt = conv.clearedAt?.[memberId] || 0;
        const visibleMsgs = (this.store.messages[conv.id] || []).filter(
          (m) => m.createdAt > clearedAt && !(m.deletedFor || []).includes(memberId)
        );
        this.sendToUser(memberId, 'conv:created', {
          conversation: conv,
          messages: visibleMsgs,
        });
      }
      return;
    }

    if (event === 'conv:create-group') {
      const name =
        typeof payload.name === 'string' && payload.name.trim()
          ? payload.name.trim().slice(0, 50)
          : 'New Group';
      const rawMembers = Array.isArray(payload.memberIds) ? payload.memberIds.map(String) : [];
      const memberSet = new Set<string>([
        currentUserId,
        ...rawMembers.filter((id) => Boolean(this.store.users[id])),
      ]);
      const existingGroupCodes = new Set(
        Object.values(this.store.conversations)
          .map((c) => c.groupCode)
          .filter((x): x is string => Boolean(x))
      );

      const conv: Conversation = {
        id: `grp:${crypto.randomUUID()}`,
        type: 'group',
        name,
        groupCode: this.ensureUniqueCode('GRP', existingGroupCodes),
        adminId: currentUserId,
        memberIds: Array.from(memberSet),
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      this.store.conversations[conv.id] = conv;
      this.store.messages[conv.id] = [];
      this.saveConversations();
      this.saveMessages(conv.id);

      for (const memberId of conv.memberIds) {
        this.sendToUser(memberId, 'conv:created', {
          conversation: conv,
          messages: [],
        });
      }
      this.logActivity('conv:group', `${me.name} (${me.code})`, `Created group "${conv.name}" (${conv.groupCode})`);
      return;
    }

    if (event === 'conv:join-by-code') {
      const rawCode = String(payload.code || '').trim();
      if (!rawCode) return;

      const targetUser = this.findUserByHandleOrCode(rawCode);
      if (targetUser) {
        me.hiddenContactIds = (me.hiddenContactIds || []).filter((id) => id !== targetUser.id);
        const convId = getDmConversationId(currentUserId, targetUser.id);
        me.hiddenConvIds = (me.hiddenConvIds || []).filter((id) => id !== convId);

        let conv = this.store.conversations[convId];
        if (!conv) {
          conv = {
            id: convId,
            type: targetUser.id === currentUserId ? 'self' : 'dm',
            name: targetUser.id === currentUserId ? 'Saved Messages' : undefined,
            memberIds: targetUser.id === currentUserId ? [currentUserId] : [currentUserId, targetUser.id],
            createdAt: Date.now(),
            updatedAt: Date.now(),
          };
          this.store.conversations[convId] = conv;
          this.store.messages[convId] = [];
          this.saveConversations();
          this.saveMessages(convId);
        }
        this.saveUsers();
        this.sendToUser(currentUserId, 'user:updated', { user: me });

        for (const memberId of conv.memberIds) {
          const clearedAt = conv.clearedAt?.[memberId] || 0;
          const visibleMsgs = (this.store.messages[conv.id] || []).filter(
            (m) => m.createdAt > clearedAt && !(m.deletedFor || []).includes(memberId)
          );
          this.sendToUser(memberId, 'conv:created', {
            conversation: conv,
            messages: visibleMsgs,
          });
        }
        this.sendToUser(currentUserId, 'conv:join-result', { ok: true, conversationId: conv.id });
        return;
      }

      const group = Object.values(this.store.conversations).find(
        (c) => c.type === 'group' && c.groupCode?.toUpperCase() === rawCode.toUpperCase()
      );
      if (group) {
        me.hiddenConvIds = (me.hiddenConvIds || []).filter((id) => id !== group.id);
        if (!group.memberIds.includes(currentUserId)) {
          group.memberIds.push(currentUserId);
          group.updatedAt = Date.now();
          this.saveConversations();
        }
        this.saveUsers();
        this.sendToUser(currentUserId, 'user:updated', { user: me });
        this.sendToUser(currentUserId, 'conv:created', {
          conversation: group,
          messages: this.store.messages[group.id] || [],
        });
        for (const memberId of group.memberIds) {
          if (memberId !== currentUserId) {
            this.sendToUser(memberId, 'conv:updated', { conversation: group });
          }
        }
        this.sendToUser(currentUserId, 'conv:join-result', { ok: true, conversationId: group.id });
        return;
      }

      this.sendToUser(currentUserId, 'conv:join-result', {
        ok: false,
        error: 'No user or group found with that username, mobile number, or code.',
      });
      return;
    }

    if (event === 'conv:remove-member') {
      const conversationId = String(payload.conversationId || '');
      const targetUserId = String(payload.targetUserId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || conv.type !== 'group') return;
      const isSelfLeaving = targetUserId === currentUserId;
      const isAdmin = !conv.adminId || conv.adminId === currentUserId;
      if (!isSelfLeaving && !isAdmin) return;

      conv.memberIds = conv.memberIds.filter((id) => id !== targetUserId);
      if (conv.adminId === targetUserId) {
        conv.adminId = conv.memberIds[0];
      }
      this.sendToUser(targetUserId, 'conv:removed', { conversationId });

      if (conv.memberIds.length === 0) {
        delete this.store.conversations[conversationId];
        delete this.store.messages[conversationId];
        this.saveMessages(conversationId);
      } else {
        for (const memberId of conv.memberIds) {
          this.sendToUser(memberId, 'conv:updated', { conversation: conv });
        }
      }
      this.saveConversations();
      return;
    }

    if (event === 'conv:delete') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId) || conv.type === 'self') return;

      me.hiddenConvIds = Array.from(new Set([...(me.hiddenConvIds || []), conversationId]));
      conv.clearedAt = conv.clearedAt || {};
      conv.clearedAt[currentUserId] = Date.now();
      this.saveUsers();
      this.saveConversations();
      this.sendToUser(currentUserId, 'user:updated', { user: me });
      this.sendToUser(currentUserId, 'conv:removed', { conversationId });
      return;
    }

    if (event === 'conv:toggle-pin-chat') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;
      conv.pinnedBy = conv.pinnedBy || {};
      conv.pinnedBy[currentUserId] = !conv.pinnedBy[currentUserId];
      this.saveConversations();
      this.sendToUser(currentUserId, 'conv:updated', { conversation: conv });
      return;
    }

    if (event === 'conv:toggle-mute') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;
      conv.mutedBy = conv.mutedBy || {};
      conv.mutedBy[currentUserId] = !conv.mutedBy[currentUserId];
      this.saveConversations();
      this.sendToUser(currentUserId, 'conv:updated', { conversation: conv });
      return;
    }

    if (event === 'conv:clear') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;
      conv.clearedAt = conv.clearedAt || {};
      conv.clearedAt[currentUserId] = Date.now();
      this.saveConversations();
      this.sendToUser(currentUserId, 'conv:cleared', { conversationId });
      return;
    }

    if (event === 'conv:pin-message') {
      const conversationId = String(payload.conversationId || '');
      const messageId = payload.messageId ? String(payload.messageId) : undefined;
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;
      if (messageId) {
        const existsInConv = (this.store.messages[conversationId] || []).some(
          (m) => m.id === messageId
        );
        if (!existsInConv) return;
      }
      conv.pinnedMessageId = conv.pinnedMessageId === messageId ? undefined : messageId;
      this.saveConversations();
      for (const memberId of conv.memberIds) {
        this.sendToUser(memberId, 'conv:updated', { conversation: conv });
      }
      return;
    }

    if (event === 'msg:send') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      if (conv.type === 'dm') {
        const otherId = conv.memberIds.find((id) => id !== currentUserId);
        if (otherId && this.isBlockedBetween(currentUserId, otherId)) {
          this.sendToUser(currentUserId, 'msg:rejected', {
            id: payload.id,
            reason: 'Messaging is unavailable because this contact is blocked.',
          });
          return;
        }
      }

      const msgId =
        typeof payload.id === 'string' && payload.id.trim()
          ? payload.id.trim().slice(0, 80)
          : crypto.randomUUID();
      const existingList = this.store.messages[conversationId] || [];
      if (existingList.some((m) => m.id === msgId)) return;

      const allowedKinds = ['text', 'image', 'video', 'audio', 'file', 'poll', 'location', 'contact'];
      const kind = (allowedKinds.includes(String(payload.kind))
        ? payload.kind
        : 'text') as ChatMessage['kind'];

      let safeMediaUrl: string | undefined;
      if (typeof payload.mediaUrl === 'string' && payload.mediaUrl.trim()) {
        const candidateUrl = payload.mediaUrl.trim();
        if (!isSafeMediaUrl(candidateUrl, kind === 'file')) {
          this.sendToUser(currentUserId, 'msg:rejected', {
            id: msgId,
            reason: 'Unsupported or unsafe media attachment.',
          });
          return;
        }
        safeMediaUrl = candidateUrl;
      }

      let safeLocation: ChatMessage['location'] | undefined;
      if (payload.location && typeof payload.location === 'object') {
        const loc = payload.location as Record<string, unknown>;
        const lat = Number(loc.lat);
        const lng = Number(loc.lng);
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180) {
          safeLocation = {
            lat,
            lng,
            label: typeof loc.label === 'string' ? loc.label.trim().slice(0, 120) : undefined,
            address: typeof loc.address === 'string' ? loc.address.trim().slice(0, 240) : undefined,
          };
        }
      }
      if (kind === 'location' && !safeLocation) return;

      let safePoll: ChatMessage['poll'] | undefined;
      if (payload.poll && typeof payload.poll === 'object') {
        const p = payload.poll as Record<string, unknown>;
        if (typeof p.question === 'string' && Array.isArray(p.options)) {
          const cleanOptions = p.options
            .slice(0, 12)
            .filter((o): o is Record<string, unknown> => Boolean(o) && typeof o === 'object')
            .map((o, idx) => ({
              id: typeof o.id === 'string' && o.id.trim() ? o.id.trim().slice(0, 40) : `opt_${idx + 1}`,
              text: typeof o.text === 'string' ? o.text.trim().slice(0, 100) : '',
              voterIds: [],
            }))
            .filter((o) => o.text.length > 0);
          if (p.question.trim() && cleanOptions.length >= 2) {
            safePoll = {
              question: p.question.trim().slice(0, 200),
              allowMultiple: Boolean(p.allowMultiple),
              options: cleanOptions,
            };
          }
        }
      }
      if (kind === 'poll' && !safePoll) return;

      let safeContact: ChatMessage['contact'] | undefined;
      if (payload.contact && typeof payload.contact === 'object') {
        const c = payload.contact as Record<string, unknown>;
        const cAvatar = typeof c.avatarUrl === 'string' && isSafeMediaUrl(c.avatarUrl) ? c.avatarUrl.trim() : undefined;
        if (typeof c.name === 'string' && c.name.trim()) {
          safeContact = {
            userId: typeof c.userId === 'string' ? c.userId.trim().slice(0, 80) : undefined,
            name: c.name.trim().slice(0, 60),
            handle: typeof c.handle === 'string' ? c.handle.trim().slice(0, 60) : '',
            code: typeof c.code === 'string' ? c.code.trim().slice(0, 40) : '',
            about: typeof c.about === 'string' ? c.about.trim().slice(0, 120) : undefined,
            avatarUrl: cAvatar,
            avatarColor: typeof c.avatarColor === 'string' ? c.avatarColor.slice(0, 30) : '#00A884',
          };
        }
      }

      let safeReplyTo: ChatMessage['replyTo'] | undefined;
      if (payload.replyTo && typeof payload.replyTo === 'object') {
        const r = payload.replyTo as Record<string, unknown>;
        if (typeof r.id === 'string' && r.id.trim()) {
          safeReplyTo = {
            id: r.id.trim().slice(0, 80),
            senderId: typeof r.senderId === 'string' ? r.senderId.trim().slice(0, 80) : '',
            senderName: typeof r.senderName === 'string' ? r.senderName.trim().slice(0, 60) : '',
            text: typeof r.text === 'string' ? r.text.slice(0, 240) : '',
            kind: (allowedKinds.includes(String(r.kind)) ? r.kind : 'text') as ChatMessage['kind'],
          };
        }
      }

      const now = Date.now();
      const maxExpire = now + 30 * 24 * 60 * 60 * 1000;
      const deliveredTo = conv.memberIds.filter((uid) => uid === currentUserId || this.isUserOnline(uid));
      const readBy = [currentUserId];

      const msg: ChatMessage = {
        id: msgId,
        conversationId,
        senderId: currentUserId,
        senderName: me.name,
        kind,
        text: typeof payload.text === 'string' ? payload.text.slice(0, 8000) : undefined,
        mediaUrl: safeMediaUrl,
        fileName:
          typeof payload.fileName === 'string'
            ? payload.fileName.replace(/[\r\n\x00-\x1f]/g, '').slice(0, 140)
            : undefined,
        fileSize:
          typeof payload.fileSize === 'number' && Number.isFinite(payload.fileSize) && payload.fileSize >= 0
            ? Math.min(payload.fileSize, 50 * 1024 * 1024)
            : undefined,
        audioDuration:
          typeof payload.audioDuration === 'number' &&
          Number.isFinite(payload.audioDuration) &&
          payload.audioDuration >= 0
            ? Math.min(payload.audioDuration, 3600)
            : undefined,
        viewOnce: Boolean(payload.viewOnce) && (kind === 'image' || kind === 'video'),
        viewedOnceBy: [],
        scratch: Boolean(payload.scratch),
        scratchedBy: Boolean(payload.scratch) ? [currentUserId] : [],
        whisper: Boolean(payload.whisper),
        expiresAt:
          typeof payload.expiresAt === 'number' &&
          Number.isFinite(payload.expiresAt) &&
          payload.expiresAt > now
            ? Math.min(payload.expiresAt, maxExpire)
            : undefined,
        poll: safePoll,
        location: safeLocation,
        contact: safeContact,
        replyTo: safeReplyTo,
        forwarded: Boolean(payload.forwarded),
        reactions: {},
        deletedFor: [],
        starredBy: [],
        deliveredTo,
        readBy,
        createdAt: Date.now(),
      };

      existingList.push(msg);
      if (existingList.length > 500) existingList.splice(0, existingList.length - 500);
      this.store.messages[conversationId] = existingList;
      conv.updatedAt = msg.createdAt;

      let usersChanged = false;
      for (const memberId of conv.memberIds) {
        const member = this.store.users[memberId];
        if (member && member.hiddenConvIds?.includes(conversationId)) {
          member.hiddenConvIds = member.hiddenConvIds.filter((id) => id !== conversationId);
          usersChanged = true;
          this.sendToUser(memberId, 'conv:created', {
            conversation: conv,
            messages: [msg],
          });
        } else {
          this.sendToUser(memberId, 'msg:new', { message: msg });
        }
      }
      if (usersChanged) this.saveUsers();
      this.saveConversations();
      this.saveMessages(conversationId);
      this.logActivity(
        'msg:send',
        `${me.name} (${me.code})`,
        `Sent ${msg.kind} message in ${conv.type === 'group' ? conv.name || 'group' : conv.type}`
      );

      if (!msg.whisper) {
        const nowPush = Date.now();
        for (const memberId of conv.memberIds) {
          if (memberId === currentUserId) continue;
          if (this.isUserOnline(memberId)) continue;
          if (conv.mutedBy?.[memberId]) continue;
          if (!this.hasPushSubscriptions(memberId)) continue;
          const cooldownKey = `${conversationId}->${memberId}`;
          if (nowPush - (this.lastMsgPushAt.get(cooldownKey) || 0) < 8000) continue;
          this.lastMsgPushAt.set(cooldownKey, nowPush);
          void this.sendPushToUser(memberId, {
            type: 'message',
            title: 'BaatCheet',
            body: 'Tap to open',
            senderId: currentUserId,
            conversationId,
            time: nowPush,
          });
        }
      }
      return;
    }

    if (event === 'msg:edit') {
      const conversationId = String(payload.conversationId || '');
      const messageId = String(payload.messageId || '');
      const newText = typeof payload.text === 'string' ? payload.text.trim() : '';
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId) || !newText) return;

      const msg = (this.store.messages[conversationId] || []).find((m) => m.id === messageId);
      if (!msg || msg.senderId !== currentUserId || msg.deleted || msg.kind !== 'text') return;

      msg.text = newText;
      msg.edited = true;
      msg.editedAt = Date.now();
      this.saveMessages(conversationId);

      for (const memberId of conv.memberIds) {
        this.sendToUser(memberId, 'msg:updated', { message: msg });
      }
      return;
    }

    if (event === 'msg:scratch') {
      const conversationId = String(payload.conversationId || '');
      const messageId = String(payload.messageId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const msg = (this.store.messages[conversationId] || []).find((m) => m.id === messageId);
      if (!msg || !msg.scratch || msg.deleted) return;

      msg.scratchedBy = msg.scratchedBy || [];
      if (!msg.scratchedBy.includes(currentUserId)) {
        msg.scratchedBy.push(currentUserId);
        this.saveMessages(conversationId);
        for (const memberId of conv.memberIds) {
          this.sendToUser(memberId, 'msg:updated', { message: msg });
        }
      }
      return;
    }

    if (event === 'msg:view-once') {
      const conversationId = String(payload.conversationId || '');
      const messageId = String(payload.messageId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const msg = (this.store.messages[conversationId] || []).find((m) => m.id === messageId);
      if (!msg || !msg.viewOnce || msg.deleted) return;
      if (msg.senderId === currentUserId && conv.type !== 'self') return;

      msg.viewedOnceBy = msg.viewedOnceBy || [];
      if (!msg.viewedOnceBy.includes(currentUserId)) {
        msg.viewedOnceBy.push(currentUserId);
      }

      const expectedViewers =
        conv.type === 'self'
          ? [currentUserId]
          : conv.memberIds.filter((id) => id !== msg.senderId);
      if (expectedViewers.length > 0 && expectedViewers.every((id) => msg.viewedOnceBy!.includes(id))) {
        msg.mediaUrl = undefined;
      }

      this.saveMessages(conversationId);
      for (const memberId of conv.memberIds) {
        this.sendToUser(memberId, 'msg:updated', { message: msg });
      }
      return;
    }

    if (event === 'msg:vote-poll') {
      const conversationId = String(payload.conversationId || '');
      const messageId = String(payload.messageId || '');
      const optionId = String(payload.optionId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const msg = (this.store.messages[conversationId] || []).find((m) => m.id === messageId);
      if (!msg || msg.kind !== 'poll' || !msg.poll || msg.deleted) return;

      const targetOpt = msg.poll.options.find((o) => o.id === optionId);
      if (!targetOpt) return;

      const alreadyVoted = targetOpt.voterIds.includes(currentUserId);
      if (!msg.poll.allowMultiple) {
        for (const opt of msg.poll.options) {
          opt.voterIds = opt.voterIds.filter((id) => id !== currentUserId);
        }
        if (!alreadyVoted) {
          targetOpt.voterIds.push(currentUserId);
        }
      } else {
        if (alreadyVoted) {
          targetOpt.voterIds = targetOpt.voterIds.filter((id) => id !== currentUserId);
        } else {
          targetOpt.voterIds.push(currentUserId);
        }
      }

      this.saveMessages(conversationId);
      for (const memberId of conv.memberIds) {
        this.sendToUser(memberId, 'msg:updated', { message: msg });
      }
      return;
    }

    if (event === 'msg:star') {
      const conversationId = String(payload.conversationId || '');
      const messageId = String(payload.messageId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const msg = (this.store.messages[conversationId] || []).find((m) => m.id === messageId);
      if (!msg || msg.deleted) return;

      const starred = new Set(msg.starredBy || []);
      if (starred.has(currentUserId)) {
        starred.delete(currentUserId);
      } else {
        starred.add(currentUserId);
      }
      msg.starredBy = Array.from(starred);
      this.saveMessages(conversationId);
      this.sendToUser(currentUserId, 'msg:updated', { message: msg });
      return;
    }

    if (event === 'msg:read') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const messageIds = Array.isArray(payload.messageIds) ? payload.messageIds.map(String) : [];
      const idSet = new Set(messageIds);
      const list = this.store.messages[conversationId] || [];
      const updatedIds: string[] = [];

      for (const m of list) {
        if (idSet.size === 0 || idSet.has(m.id)) {
          if (!m.deliveredTo.includes(currentUserId)) m.deliveredTo.push(currentUserId);
          if (!m.readBy.includes(currentUserId)) {
            m.readBy.push(currentUserId);
            updatedIds.push(m.id);
          }
        }
      }

      if (updatedIds.length > 0) {
        this.saveMessages(conversationId);
        for (const memberId of conv.memberIds) {
          this.sendToUser(memberId, 'msg:status', {
            conversationId,
            messageIds: updatedIds,
            readBy: currentUserId,
          });
        }
      }
      return;
    }

    if (event === 'msg:react') {
      const conversationId = String(payload.conversationId || '');
      const messageId = String(payload.messageId || '');
      const emoji = typeof payload.emoji === 'string' ? payload.emoji.trim() : '';
      const conv = this.store.conversations[conversationId];
      if (
        !conv ||
        !conv.memberIds.includes(currentUserId) ||
        !emoji ||
        emoji.length > 16 ||
        !isSafeObjectKey(emoji)
      ) {
        return;
      }

      const msg = (this.store.messages[conversationId] || []).find((m) => m.id === messageId);
      if (!msg) return;

      if (!msg.reactions) msg.reactions = {};
      if (!Object.prototype.hasOwnProperty.call(msg.reactions, emoji) && Object.keys(msg.reactions).length >= 20) {
        return;
      }
      const existingReactors = Object.prototype.hasOwnProperty.call(msg.reactions, emoji)
        ? msg.reactions[emoji]
        : [];
      const usersForEmoji = new Set(existingReactors || []);
      if (usersForEmoji.has(currentUserId)) {
        usersForEmoji.delete(currentUserId);
      } else {
        for (const key of Object.keys(msg.reactions)) {
          msg.reactions[key] = (msg.reactions[key] || []).filter((id) => id !== currentUserId);
          if (msg.reactions[key].length === 0) delete msg.reactions[key];
        }
        usersForEmoji.add(currentUserId);
      }
      if (usersForEmoji.size > 0) {
        msg.reactions[emoji] = Array.from(usersForEmoji);
      } else {
        delete msg.reactions[emoji];
      }
      this.saveMessages(conversationId);

      for (const memberId of conv.memberIds) {
        this.sendToUser(memberId, 'msg:updated', { message: msg });
      }
      return;
    }

    if (event === 'msg:delete') {
      const conversationId = String(payload.conversationId || '');
      const messageIds = Array.isArray(payload.messageIds)
        ? payload.messageIds.map(String)
        : payload.messageId
        ? [String(payload.messageId)]
        : [];
      const scope = payload.scope === 'me' ? 'me' : 'everyone';
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId) || messageIds.length === 0) return;

      const list = this.store.messages[conversationId] || [];

      if (scope === 'me') {
        const deletedForMeIds: string[] = [];
        for (const msg of list) {
          if (!messageIds.includes(msg.id)) continue;
          msg.deletedFor = msg.deletedFor || [];
          if (!msg.deletedFor.includes(currentUserId)) {
            msg.deletedFor.push(currentUserId);
            deletedForMeIds.push(msg.id);
          }
        }
        if (deletedForMeIds.length > 0) {
          this.saveMessages(conversationId);
          this.sendToUser(currentUserId, 'msg:removed-for-me', {
            conversationId,
            messageIds: deletedForMeIds,
          });
        }
        return;
      }

      let convUpdated = false;
      for (const msg of list) {
        if (!messageIds.includes(msg.id)) continue;
        if (msg.senderId !== currentUserId) continue;

        msg.deleted = true;
        msg.kind = 'text';
        msg.text = 'This message was deleted';
        msg.mediaUrl = undefined;
        msg.fileName = undefined;
        msg.fileSize = undefined;
        msg.replyTo = undefined;
        msg.reactions = {};

        if (conv.pinnedMessageId === msg.id) {
          conv.pinnedMessageId = undefined;
          convUpdated = true;
          for (const memberId of conv.memberIds) {
            this.sendToUser(memberId, 'conv:updated', { conversation: conv });
          }
        }

        for (const memberId of conv.memberIds) {
          this.sendToUser(memberId, 'msg:updated', { message: msg });
        }
      }
      if (convUpdated) this.saveConversations();
      this.saveMessages(conversationId);
      return;
    }

    if (event === 'typing:state') {
      const conversationId = String(payload.conversationId || '');
      const isTyping = Boolean(payload.isTyping);
      const mode = payload.mode === 'recording' ? 'recording' : 'typing';
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      for (const memberId of conv.memberIds) {
        if (memberId !== currentUserId) {
          this.sendToUser(memberId, 'typing:update', {
            conversationId,
            userId: currentUserId,
            userName: me.name,
            isTyping,
            mode,
          });
        }
      }
      return;
    }

    if (event === 'status:create') {
      const kind = payload.kind === 'image' ? 'image' : 'text';
      let safeMediaUrl: string | undefined;
      if (kind === 'image') {
        if (typeof payload.mediaUrl !== 'string' || !isSafeMediaUrl(payload.mediaUrl)) {
          return;
        }
        safeMediaUrl = payload.mediaUrl.trim();
      }
      const rawBg = typeof payload.bgColor === 'string' ? payload.bgColor.trim() : '';
      const bgColor = /^#[0-9a-fA-F]{3,8}$/.test(rawBg) ? rawBg : '#008069';
      const now = Date.now();
      const post: StatusPost = {
        id: crypto.randomUUID(),
        userId: currentUserId,
        kind,
        text: typeof payload.text === 'string' ? payload.text.slice(0, 280) : undefined,
        bgColor,
        mediaUrl: safeMediaUrl,
        caption: typeof payload.caption === 'string' ? payload.caption.slice(0, 140) : undefined,
        viewedBy: [currentUserId],
        createdAt: now,
        expiresAt: now + 24 * 60 * 60 * 1000,
      };
      this.store.statuses.push(post);
      this.saveStatuses();
      this.broadcastAll('status:created', { status: post });
      return;
    }

    if (event === 'status:view') {
      const statusId = String(payload.statusId || '');
      const post = this.store.statuses.find((s) => s.id === statusId);
      if (!post) return;
      if (!post.viewedBy.includes(currentUserId)) {
        post.viewedBy.push(currentUserId);
        this.saveStatuses();
        this.broadcastAll('status:updated', { status: post });
      }
      return;
    }

    if (event === 'status:delete') {
      const statusId = String(payload.statusId || '');
      const idx = this.store.statuses.findIndex((s) => s.id === statusId && s.userId === currentUserId);
      if (idx === -1) return;
      this.store.statuses.splice(idx, 1);
      this.saveStatuses();
      this.broadcastAll('status:deleted', { statusId });
      return;
    }

    if (event === 'user:nudge') {
      const conversationId = String(payload.conversationId || '');
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const requestedTarget = typeof payload.targetUserId === 'string' ? payload.targetUserId.trim() : '';
      const targetIds = requestedTarget
        ? conv.memberIds.filter((id) => id === requestedTarget && id !== currentUserId)
        : conv.memberIds.filter((id) => id !== currentUserId);
      if (targetIds.length === 0) return;

      const targetId = targetIds[0];
      if (conv.type === 'dm' && this.isBlockedBetween(currentUserId, targetId)) {
        ws.send(
          JSON.stringify({
            event: 'user:nudge-sent',
            payload: { ok: false, message: 'Cannot ring this contact.' },
          })
        );
        return;
      }

      const rateKey = `${currentUserId}->${conversationId}`;
      const now = Date.now();
      const prevAt = this.lastNudgeAt.get(rateKey) || 0;
      if (now - prevAt < 4000) {
        ws.send(
          JSON.stringify({
            event: 'user:nudge-sent',
            payload: { ok: false, message: 'Please wait a moment before ringing again.' },
          })
        );
        return;
      }
      this.lastNudgeAt.set(rateKey, now);

      let pushSentCount = 0;
      let anyOnline = false;
      const targetNames: string[] = [];

      for (const tid of targetIds) {
        const targetUser = this.store.users[tid];
        if (!targetUser || targetUser.suspended) continue;
        targetNames.push(targetUser.name);

        if (this.isUserOnline(tid)) {
          anyOnline = true;
          this.sendToUser(tid, 'user:nudged', {
            conversationId,
            fromUser: sanitizePublicUser(me),
            time: now,
          });
        }

        const sent = await this.sendPushToUser(tid, {
          type: 'nudge',
          title: 'BaatCheet',
          body: 'Tap to open',
          senderId: me.id,
          conversationId,
          time: now,
        });
        pushSentCount += sent;
      }

      this.logActivity(
        'user:nudge',
        `${me.name} (${me.code})`,
        `Rang bell for ${targetNames.join(', ') || 'contact'} (online: ${anyOnline}, push: ${pushSentCount})`
      );

      ws.send(
        JSON.stringify({
          event: 'user:nudge-sent',
          payload: {
            ok: true,
            targetName: targetNames.join(', ') || 'Contact',
            pushSentCount,
            isOnline: anyOnline,
          },
        })
      );
      return;
    }

    if (event === 'call:initiate') {
      const callId = String(payload.callId || crypto.randomUUID());
      const conversationId = String(payload.conversationId || '');
      const callType = payload.callType === 'audio' ? 'audio' : 'video';
      const conv = this.store.conversations[conversationId];
      if (!conv || !conv.memberIds.includes(currentUserId)) return;

      const calleeIds = conv.memberIds.filter((id) => id !== currentUserId);
      if (calleeIds.length === 0) return;

      if (conv.type === 'dm' && this.isBlockedBetween(currentUserId, calleeIds[0])) {
        this.sendToUser(currentUserId, 'call:unavailable', {
          callId,
          conversationId,
          reason: 'Call unavailable because this contact is blocked.',
        });
        return;
      }

      const onlineCallees = calleeIds.filter((id) => this.isUserOnline(id));
      const offlinePushCallees = calleeIds.filter(
        (id) => !this.isUserOnline(id) && this.hasPushSubscriptions(id)
      );
      const canReachAnyone = onlineCallees.length > 0 || offlinePushCallees.length > 0;

      const call: CallRecord = {
        id: callId,
        conversationId,
        callerId: currentUserId,
        calleeIds,
        callType,
        status: canReachAnyone ? 'ringing' : 'missed',
        startedAt: Date.now(),
      };

      if (!canReachAnyone) {
        call.endedAt = Date.now();
        this.appendCallLogMessage(call);
        this.sendToUser(currentUserId, 'call:unavailable', {
          callId,
          conversationId,
          reason: 'User is offline (notifications not enabled on their device yet).',
        });
        return;
      }

      this.activeCalls.set(callId, call);
      this.saveActiveCalls();
      this.sendToUser(currentUserId, 'call:ringing', {
        call,
        offlinePushSent: offlinePushCallees.length > 0,
      });
      this.logActivity(
        'call:start',
        `${me.name} (${me.code})`,
        `Started ${callType} call in ${conv.type === 'group' ? conv.name || 'group' : 'DM'}`
      );

      for (const targetId of onlineCallees) {
        this.sendToUser(targetId, 'call:incoming', {
          call,
          fromUser: sanitizePublicUser(me),
          conversation: conv,
        });
      }

      for (const targetId of calleeIds) {
        if (!this.hasPushSubscriptions(targetId)) continue;
        void this.sendPushToUser(targetId, {
          type: 'call',
          title: 'BaatCheet',
          body: 'Tap to open',
          callId: call.id,
          callType,
          conversationId,
          callerId: me.id,
          time: Date.now(),
        });
      }
      return;
    }

    if (event === 'call:accept') {
      const callId = String(payload.callId || '');
      const call = this.activeCalls.get(callId);
      if (!call || !call.calleeIds.includes(currentUserId)) return;

      if (!call.answeredAt) {
        call.status = 'active';
        call.answeredAt = Date.now();
        this.saveActiveCalls();
      }

      const publicMe = sanitizePublicUser(me);
      this.sendToUser(call.callerId, 'call:accepted', {
        callId,
        byUserId: currentUserId,
        byUser: publicMe,
        audioOnlyAccept: Boolean(payload.audioOnlyAccept),
      });
      for (const cid of call.calleeIds) {
        if (cid !== currentUserId) {
          this.sendToUser(cid, 'call:accepted', {
            callId,
            byUserId: currentUserId,
            byUser: publicMe,
            audioOnlyAccept: Boolean(payload.audioOnlyAccept),
          });
        }
      }
      return;
    }

    if (event === 'call:reject') {
      const callId = String(payload.callId || '');
      const call = this.activeCalls.get(callId);
      if (!call || !call.calleeIds.includes(currentUserId)) return;

      const reason = typeof payload.reason === 'string' ? payload.reason.trim().slice(0, 60) : 'Declined';
      if (call.calleeIds.length <= 1) {
        call.status = 'declined';
        call.endedAt = Date.now();
        this.activeCalls.delete(callId);
        this.saveActiveCalls();
        this.appendCallLogMessage(call);
        this.sendToUser(call.callerId, 'call:rejected', {
          callId,
          byUserId: currentUserId,
          reason: reason || 'Declined',
        });
      } else {
        this.sendToUser(call.callerId, 'call:rejected', {
          callId,
          byUserId: currentUserId,
          reason: 'Declined',
        });
      }
      return;
    }

    if (event === 'call:end') {
      const callId = String(payload.callId || '');
      const call = this.activeCalls.get(callId);
      if (!call || (call.callerId !== currentUserId && !call.calleeIds.includes(currentUserId))) return;

      const now = Date.now();
      call.endedAt = now;
      if (call.answeredAt) {
        call.status = 'completed';
        call.durationSec = Math.max(1, Math.round((now - call.answeredAt) / 1000));
      } else {
        call.status = currentUserId === call.callerId ? 'cancelled' : 'missed';
      }
      this.activeCalls.delete(callId);
      this.saveActiveCalls();
      this.appendCallLogMessage(call);

      for (const pid of [call.callerId, ...call.calleeIds]) {
        if (pid !== currentUserId) {
          this.sendToUser(pid, 'call:ended', {
            callId,
            byUserId: currentUserId,
          });
        }
      }
      return;
    }

    if (event === 'webrtc:offer' || event === 'webrtc:answer' || event === 'webrtc:ice-candidate') {
      const callId = String(payload.callId || '');
      const toUserId = String(payload.toUserId || '');
      if (!callId || !toUserId || toUserId === currentUserId) return;
      const call = this.activeCalls.get(callId);
      if (!call) return;
      const participants = [call.callerId, ...call.calleeIds];
      if (!participants.includes(currentUserId) || !participants.includes(toUserId)) return;

      this.sendToUser(toUserId, event, {
        callId,
        toUserId,
        fromUserId: currentUserId,
        sdp: event === 'webrtc:ice-candidate' ? undefined : payload.sdp,
        candidate: event === 'webrtc:ice-candidate' ? payload.candidate : undefined,
      });
      return;
    }

    if (event === 'call:media-state') {
      const callId = String(payload.callId || '');
      const call = this.activeCalls.get(callId);
      if (!call || (call.callerId !== currentUserId && !call.calleeIds.includes(currentUserId))) return;
      const targets = [call.callerId, ...call.calleeIds].filter((id) => id !== currentUserId);
      for (const tid of targets) {
        this.sendToUser(tid, 'call:media-state', {
          callId,
          fromUserId: currentUserId,
          audioMuted: Boolean(payload.audioMuted),
          videoOff: Boolean(payload.videoOff),
          screenSharing: Boolean(payload.screenSharing),
          onHold: Boolean(payload.onHold),
        });
      }
      return;
    }

    if (event === 'call:reaction') {
      const callId = String(payload.callId || '');
      const emoji = typeof payload.emoji === 'string' ? payload.emoji.trim().slice(0, 16) : '';
      const call = this.activeCalls.get(callId);
      if (
        !call ||
        !emoji ||
        (call.callerId !== currentUserId && !call.calleeIds.includes(currentUserId))
      ) {
        return;
      }
      const targets = [call.callerId, ...call.calleeIds].filter((id) => id !== currentUserId);
      for (const tid of targets) {
        this.sendToUser(tid, 'call:reaction', {
          callId,
          fromUserId: currentUserId,
          fromName: me.name,
          emoji,
        });
      }
      return;
    }
  }

  private handleDisconnect(ws: WebSocket) {
    this.ensureInit();
    const att = this.getWsAttachment(ws);
    const userId = att.userId;
    if (!userId) return;
    ws.serializeAttachment({ userId: null } satisfies WsAttachment);

    if (att.deviceId && this.deviceSessions[userId]) {
      const target = this.deviceSessions[userId].find((d) => d.id === att.deviceId);
      if (target) {
        target.online = false;
        target.lastActiveAt = Date.now();
        this.saveDeviceSessions();
      }
      this.sendToUser(userId, 'devices:updated', {
        devices: this.getDevicesForUser(userId),
      });
    }

    if (!this.isUserOnline(userId)) {
      const user = this.store.users[userId];
      if (user) {
        user.online = false;
        user.lastSeen = Date.now();
        this.saveUsers();
        this.broadcastAll('user:updated', { user: sanitizePublicUser(user) }, userId);
      }

      let activeChanged = false;
      for (const [callId, call] of this.activeCalls.entries()) {
        if (call.callerId === userId || (call.calleeIds.length === 1 && call.calleeIds[0] === userId)) {
          call.endedAt = Date.now();
          if (call.answeredAt) {
            call.status = 'completed';
            call.durationSec = Math.max(1, Math.round((call.endedAt - call.answeredAt) / 1000));
          } else {
            call.status = 'missed';
          }
          this.activeCalls.delete(callId);
          activeChanged = true;
          this.appendCallLogMessage(call);
          for (const pid of [call.callerId, ...call.calleeIds]) {
            if (pid !== userId) {
              this.sendToUser(pid, 'call:ended', { callId, byUserId: userId });
            }
          }
        }
      }
      if (activeChanged) this.saveActiveCalls();
    }
  }

  async webSocketClose(ws: WebSocket) {
    this.handleDisconnect(ws);
  }

  async webSocketError(ws: WebSocket) {
    this.handleDisconnect(ws);
  }
}

function withSecurityHeaders(res: Response, noStore = false): Response {
  if (res.status === 101 || (res as unknown as { webSocket?: unknown }).webSocket) {
    return res;
  }
  const headers = new Headers(res.headers);
  headers.set('X-Content-Type-Options', 'nosniff');
  headers.set('Referrer-Policy', 'no-referrer');
  headers.set('X-Frame-Options', 'DENY');
  headers.set('Permissions-Policy', 'geolocation=(self), camera=(self), microphone=(self)');
  headers.set('Content-Security-Policy', "frame-ancestors 'none'; object-src 'none'; base-uri 'self'");
  if (noStore && !headers.has('Cache-Control')) {
    headers.set('Cache-Control', 'no-store');
  }
  return new Response(res.body, {
    status: res.status,
    statusText: res.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname === '/ws' || url.pathname.startsWith('/api/')) {
      const id = env.BAATCHEET_HUB.idFromName('global-hub');
      const stub = env.BAATCHEET_HUB.get(id);
      const res = await stub.fetch(request);
      return withSecurityHeaders(res, url.pathname.startsWith('/api/'));
    }
    const assetRes = await env.ASSETS.fetch(request);
    return withSecurityHeaders(assetRes);
  },
};
