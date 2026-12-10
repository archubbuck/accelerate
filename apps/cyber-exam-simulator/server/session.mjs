import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const lifetime = 60 * 60 * 8;

export function previewEnabled() {
  return process.env.VERCEL_ENV !== 'production'
    && process.env.EXAM_PREVIEW_ENABLED === '1'
    && Boolean(process.env.EXAM_SESSION_SECRET?.length >= 32);
}

const cookieName = tenant => `exam_${tenant.replaceAll('-', '_')}`;
const signature = value => createHmac('sha256', process.env.EXAM_SESSION_SECRET).update(value).digest('base64url');

export function newSession(tenant, secure) {
  const learner = randomUUID();
  const value = `${tenant}.${learner}.${Math.floor(Date.now() / 1000) + lifetime}`;
  const cookie = `${cookieName(tenant)}=${value}.${signature(value)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${lifetime}${secure ? '; Secure' : ''}`;
  return { learner, cookie };
}

export function readSession(header, tenant) {
  const prefix = `${cookieName(tenant)}=`;
  const value = header?.split(';').map(entry => entry.trim()).find(entry => entry.startsWith(prefix))?.slice(prefix.length);
  if (!value) return null;
  const [scope, learner, expiry, mac, extra] = value.split('.');
  if (scope !== tenant || extra || !/^[0-9a-f-]{36}$/.test(learner ?? '') || !/^\d+$/.test(expiry ?? '') || !mac || Number(expiry) <= Date.now() / 1000) return null;
  const expected = Buffer.from(signature(`${scope}.${learner}.${expiry}`));
  const actual = Buffer.from(mac);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? learner : null;
}
