import { tenants } from '../server/catalog.mjs';
import { productionIdentityConfig, productionOrganizations, verifiedProductionSubject } from '../server/production-identity.mjs';
import { previewEnabled } from '../server/session.mjs';

export default async function account(req, res) {
  res.setHeader('Cache-Control', 'private, no-store');
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method unavailable.' });
  }

  const config = productionIdentityConfig();
  if (!config) {
    if (!previewEnabled()) return res.status(404).json({ error: 'Sign-in is unavailable.' });
    const previewOrganizations = Object.entries(tenants).map(([slug, tenant]) => ({ slug, name: tenant.name, workspace: 'learner' }));
    return res.json({ previewOrganizations });
  }
  if (req.headers.host !== new URL(config.origin).host) {
    return res.status(403).json({ error: 'Request origin is unavailable.' });
  }

  // The anonymous request only configures Clerk. Organization discovery requires a verified session.
  if (req.headers.authorization === undefined) return res.json({ publishableKey: config.publishableKey });
  try {
    const subject = await verifiedProductionSubject(req.headers, config);
    if (!subject) return res.status(401).json({ error: 'Sign in to continue.' });
    return res.json({ organizations: await productionOrganizations(subject) });
  } catch (error) {
    console.error('Could not load account organizations', error.code ?? error.name);
    return res.status(500).json({ error: 'Could not load your organizations. Try again.' });
  }
}
