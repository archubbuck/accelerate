import { trackQuestions } from './track-questions.mjs';

export const subscriptionTracks = ['comptia-cloud', 'comptia-security'];

// Populate with reviewed full banks before selling access. Samples stay separate.
const subscriptionQuestions = {};

function previewFixture(track) {
  return subscriptionTracks.includes(track) && process.env.VERCEL_ENV !== 'production'
    && (process.env.EXAM_STRIPE_PREVIEW_PAID_FIXTURES === '1' || process.env.EXAM_STRIPE_PAID_TRACK === track);
}

export function sampleBank(track) {
  return previewFixture(track) ? trackQuestions[track]?.slice(0, -2) : trackQuestions[track];
}

export function subscriptionBank(track) {
  if (!subscriptionTracks.includes(track)) return [];
  return previewFixture(track) ? trackQuestions[track].slice(-2) : subscriptionQuestions[track] ?? [];
}
