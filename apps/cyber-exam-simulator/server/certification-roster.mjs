import { RequestError } from './attempts.mjs';
import { activePaidAccessFor } from './billing.mjs';
import { trackPolicy } from './catalog.mjs';
import { directory } from './learner-invitations.mjs';

export async function certificationRoster(client, tenant, policy, query) {
  const track = query.track;
  const rules = typeof track === 'string' ? trackPolicy(policy, track) : null;
  if (!rules) throw new RequestError(404, 'Certification unavailable.');
  const paid = trackPolicy(policy, track, 'subscription');
  const result = await directory(client, query, { enrolledOnly: true });
  const entitled = paid && result.items.length
    ? await activePaidAccessFor(client, tenant, result.items.map(item => item.id))
    : new Set();

  return {
    before: result.before,
    items: result.items.map(({ id, name, email }) => {
      const hasSubscription = entitled.has(id);
      return {
        id, name, email, exam: rules.exam, study: rules.study,
        ...(paid && { subscription: { exam: paid.exam && hasSubscription, study: paid.study && hasSubscription } })
      };
    })
  };
}
