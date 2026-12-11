import { RequestError } from './attempts.mjs';
import { activePaidAccessFor, paidTrack } from './billing.mjs';
import { applySubscriptionGate, trackPolicy } from './catalog.mjs';
import { directory } from './learner-invitations.mjs';

export async function certificationRoster(client, tenant, policy, query) {
  const track = query.track;
  const rules = typeof track === 'string' ? trackPolicy(policy, track) : null;
  if (!rules) throw new RequestError(404, 'Certification unavailable.');
  const subscriptionRequired = track === paidTrack();
  const result = await directory(client, query, { enrolledOnly: true });
  const entitled = subscriptionRequired && result.items.length
    ? await activePaidAccessFor(client, tenant, result.items.map(item => item.id))
    : new Set();

  return {
    before: result.before,
    items: result.items.map(({ id, name, email }) => {
      const hasSubscription = entitled.has(id);
      const { exam, study } = applySubscriptionGate(rules, subscriptionRequired, hasSubscription);
      return { id, name, email, exam, study, subscriptionRequired: subscriptionRequired && !hasSubscription };
    })
  };
}
