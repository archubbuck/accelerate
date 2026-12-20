import { RequestError } from './attempts.mjs';
import { verifiedPrimaryEmail } from './production-identity.mjs';

const fields = { name: 120, phone: 32, militaryStatus: 24, city: 100, state: 100, postalCode: 20 };
const militaryStatuses = ['', 'active-duty', 'reserve', 'veteran', 'military-spouse', 'none'];

export function readProfile(user) {
  const metadata = user.privateMetadata?.examSimulatorProfile;
  const details = Object.fromEntries(Object.keys(fields).map(field =>
    [field, typeof metadata?.[field] === 'string' ? metadata[field] : '']));
  return {
    ...details,
    name: details.name || [user.firstName, user.lastName].filter(Boolean).join(' '),
    email: verifiedPrimaryEmail(user),
    marketingOptOut: metadata?.marketingOptOut === true
  };
}

function profileUpdate(body) {
  if (body.operation === 'preferences' && typeof body.marketingOptOut === 'boolean') {
    return { marketingOptOut: body.marketingOptOut };
  }
  if (body.operation !== 'details') throw new RequestError(400, 'Choose a profile action.');

  const details = {};
  for (const [field, limit] of Object.entries(fields)) {
    const value = typeof body[field] === 'string' ? body[field].trim() : null;
    if (value === null || value.length > limit || /[\p{Cc}]/u.test(value)) {
      throw new RequestError(400, 'Check the profile fields and try again.');
    }
    details[field] = value;
  }
  if (!details.name || !militaryStatuses.includes(details.militaryStatus)
    || (details.phone && (!/^[\d+(). -]+$/.test(details.phone) || (details.phone.match(/\d/g)?.length ?? 0) < 5))) {
    throw new RequestError(400, 'Check your name, phone number and military status.');
  }
  return details;
}

export async function userProfile(clerk, subject, body) {
  const changes = body ? profileUpdate(body) : null;
  const user = await clerk.users.getUser(subject);
  if (user.id !== subject || user.banned || user.locked) {
    throw new RequestError(403, 'Your profile is unavailable.');
  }
  if (!changes) return readProfile(user);
  const updated = await clerk.users.updateUserMetadata(subject, { privateMetadata: { examSimulatorProfile: changes } });
  return readProfile(updated);
}
