import { cloudPlusQuestions } from './question-banks/cloud-plus.mjs';
import { securityPlusQuestions } from './question-banks/security-plus.mjs';
import { trackQuestions } from './track-questions.mjs';

const subscriptionQuestions = {
  'comptia-cloud': cloudPlusQuestions,
  'comptia-security': securityPlusQuestions
};

export const subscriptionTracks = Object.keys(subscriptionQuestions);

export function sampleBank(track) {
  return trackQuestions[track];
}

export function subscriptionBank(track, canaryAccess = false) {
  if ((process.env.VERCEL_ENV === 'production' && !canaryAccess)
    || !Object.hasOwn(subscriptionQuestions, track)) return [];
  return subscriptionQuestions[track];
}
