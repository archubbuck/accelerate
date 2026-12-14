import { createRemoteJWKSet, jwtVerify } from 'jose';
import { credentialStore } from '../server/azure-credentials.mjs';
import { createAzureHandler } from '../server/azure-http.mjs';

const publishableKey = process.env.WORKBRANCH_CLERK_PUBLISHABLE_KEY ?? '';
const key = Buffer.from(process.env.WORKBRANCH_PAT_KEY ?? '', 'base64');
const databaseUrl = process.env.WORKBRANCH_DATABASE_URL;
const configuredOrigins = (process.env.WORKBRANCH_ALLOWED_ORIGINS ?? '').split(',').map(origin => origin.trim()).filter(Boolean);
if (process.env.VERCEL_ENV === 'preview') {
  for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL]) {
    if (host) configuredOrigins.push('https://' + host);
  }
}
const frontend = /^pk_(test|live)_[A-Za-z0-9_+/=-]+$/.test(publishableKey)
  ? Buffer.from(publishableKey.split('_').slice(2).join('_'), 'base64url').toString('utf8')
  : '';
const issuer = /^[a-z0-9.-]+\.[a-z]{2,}\$$/i.test(frontend) ? 'https://' + frontend.slice(0, -1) : '';
const jwks = issuer ? createRemoteJWKSet(new URL('/.well-known/jwks.json', issuer)) : null;
const store = databaseUrl && key.length === 32 && issuer && configuredOrigins.length
  ? credentialStore(databaseUrl, key) : null;

async function authenticate(req) {
  const header = req.headers.authorization;
  if (typeof header !== 'string' || !header.startsWith('Bearer ') || header.length > 8192 || !jwks) return null;
  try {
    const { payload } = await jwtVerify(header.slice(7), jwks, {
      issuer, algorithms: ['RS256'], requiredClaims: ['sub', 'exp', 'nbf', 'sid', 'azp'],
    });
    if (typeof payload.azp !== 'string' || !configuredOrigins.includes(payload.azp) ||
        (req.headers.origin && req.headers.origin !== payload.azp) ||
        typeof payload.sid !== 'string' || !payload.sid.startsWith('sess_') ||
        (payload.sts !== undefined && payload.sts !== 'active') ||
        typeof payload.sub !== 'string' || !payload.sub.startsWith('user_')) return null;
    return payload.sub;
  } catch {
    return null;
  }
}

export default createAzureHandler({ publishableKey: store ? publishableKey : '', authenticate, store });
