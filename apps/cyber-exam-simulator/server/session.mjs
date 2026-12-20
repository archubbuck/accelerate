import { createHash, createHmac, randomUUID, timingSafeEqual } from 'node:crypto';

const lifetime = 60 * 60 * 8;

export function previewEnabled() {
  return process.env.VERCEL_ENV !== 'production'
    && process.env.EXAM_PREVIEW_ENABLED === '1'
    && Boolean(process.env.EXAM_SESSION_SECRET?.length >= 32);
}

const cookieName = tenant => `exam_${tenant.replaceAll('-', '_')}`;
const supportPermissions = Object.freeze(['support.read', 'support.update', 'feedback.review']);
export const staffPermissions = Object.freeze({
  support: supportPermissions,
  admin: Object.freeze(['admin.dashboard.read', 'admin.users.read', 'admin.users.invite', 'admin.users.manage', 'admin.certifications.read', 'admin.certifications.manage', 'admin.roles.manage', 'admin.questions.manage', ...supportPermissions])
});

const staffCookieName = tenant => `support_staff_${tenant.replaceAll('-', '_')}`;
const signature = value => createHmac('sha256', process.env.EXAM_SESSION_SECRET).update(value).digest('base64url');

function cookie(name, value, secure, maxAge = lifetime) {
  return `${name}=${value}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${maxAge}${secure ? '; Secure' : ''}`;
}

function signInCookie(tenant, id, name, sign, secure) {
  const value = `${tenant}.${id}.${Math.floor(Date.now() / 1000) + lifetime}`;
  return cookie(name, `${value}.${sign(value)}`, secure);
}

function readSignedSession(header, tenant, name, sign) {
  const prefix = `${name}=`;
  const value = header?.split(';').map(entry => entry.trim()).find(entry => entry.startsWith(prefix))?.slice(prefix.length);
  if (!value) return null;
  const [scope, id, expiry, mac, extra] = value.split('.');
  if (scope !== tenant || extra !== undefined || !/^[0-9a-f-]{36}$/.test(id ?? '') ||
    !/^\d+$/.test(expiry ?? '') || !mac || Number(expiry) <= Date.now() / 1000) return null;
  const expectedSignature = sign(`${scope}.${id}.${expiry}`, id);
  if (!expectedSignature) return null;
  const expected = Buffer.from(expectedSignature);
  const actual = Buffer.from(mac);
  return expected.length === actual.length && timingSafeEqual(expected, actual) ? id : null;
}

export function newSession(tenant, secure) {
  const learner = randomUUID();
  return { learner, cookie: signInCookie(tenant, learner, cookieName(tenant), signature, secure) };
}

export function readSession(header, tenant) {
  return readSignedSession(header, tenant, cookieName(tenant), signature);
}

function staffAccounts(tenant) {
  try {
    const accounts = JSON.parse(process.env.EXAM_SUPPORT_STAFF_PREVIEW ?? '{}')?.[tenant];
    return Array.isArray(accounts) ? accounts.filter(account =>
      typeof account?.id === 'string' && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(account.id) &&
      typeof account.tokenHash === 'string' && /^[0-9a-f]{64}$/.test(account.tokenHash)
      && (account.role === undefined || account.role === 'support' || account.role === 'admin')
    ) : [];
  } catch {
    return [];
  }
}

// Separate the staff signature from learner cookies and invalidate sessions after token rotation.
const staffSignature = (value, account) => signature(
  `support-staff:${value}:${account.tokenHash}${account.role === 'admin' ? ':admin' : ''}`
);

export function staffRoster(tenant) {
  return staffAccounts(tenant).map(({ id, displayName }) => ({
    id,
    name: typeof displayName === 'string' && displayName.trim()
      ? displayName.trim().slice(0, 80)
      : `Staff ${id.slice(0, 8)}`
  }));
}

export function newStaffSession(tenant, token, secure) {
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const digest = createHash('sha256').update(token).digest();
  const account = staffAccounts(tenant).find(({ tokenHash }) => timingSafeEqual(digest, Buffer.from(tokenHash, 'hex')));
  if (!account) return null;
  return signInCookie(tenant, account.id, staffCookieName(tenant),
    value => staffSignature(value, account), secure);
}

export function readStaffPrincipal(header, tenant) {
  const accounts = staffAccounts(tenant);
  const id = readSignedSession(header, tenant, staffCookieName(tenant), (value, actor) => {
    const account = accounts.find(candidate => candidate.id === actor);
    return account ? staffSignature(value, account) : null;
  });
  if (!id) return null;
  const account = accounts.find(candidate => candidate.id === id);
  return { id, permissions: staffPermissions[account.role ?? 'support'] };
}

export function readStaffSession(header, tenant) {
  return readStaffPrincipal(header, tenant)?.id ?? null;
}

export function clearStaffSession(tenant, secure) {
  return cookie(staffCookieName(tenant), '', secure, 0);
}
