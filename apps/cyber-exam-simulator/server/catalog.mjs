import { sampleBank, subscriptionBank, subscriptionTracks } from './exam-content.mjs';

export const tenants = {
  'trial-lab': { name: 'Fieldstone Training', color: '#ac5238', grants: ['Trial'] },
  'basic-lab': { name: 'Northline Security', color: '#365dad', grants: ['Trial', 'Basic'] }
};

export function policyFor(tenant) {
  const basic = tenant.grants.includes('Basic');
  return {
    examCount: basic ? 100 : 10,
    examMinutes: basic ? 120 : 20,
    studyLimit: basic ? 100 : 10,
    readiness: basic,
    networkStudy: basic,
    networkExam: false
  };
}

export const tracks = {
  'isc2-cc': { name: 'ISC2 Certified in Cybersecurity', summary: 'Security principles, access controls, operations, networking and incident response.' },
  'comptia-cloud': { name: 'CompTIA Cloud+', summary: 'Cloud architecture, operations, deployments, security and cost management.' },
  'isc2-cissp': { name: 'ISC2 CISSP', summary: 'Security management, architecture, engineering, operations and software security.' },
  'isc2-cgrc': { name: 'ISC2 CGRC', summary: 'Governance, risk assessments, control selection, authorization and monitoring.' },
  'isaca-cisa': { name: 'ISACA CISA', summary: 'Information systems audit, governance, operations and information asset protection.' },
  'isaca-cism': { name: 'ISACA CISM', summary: 'Information security governance, risk, program management and incident response.' },
  'comptia-security': { name: 'CompTIA Security+', summary: 'Threats, security architecture, operations, controls and governance.' },
  'comptia-network': { name: 'CompTIA Network+', summary: 'Connectivity, routing, network operations, hardening and troubleshooting.' }
};

export function trackPolicy(policy, id, tier = 'free', allowProduction = false) {
  if (!Object.hasOwn(tracks, id)) return null;
  const blocked = policy.restrictions?.[id] ?? [];
  const limit = policy.certifications?.[id]?.examMinutes ?? Infinity;
  if (tier === 'subscription') {
    if (!subscriptionTracks.includes(id)) return null;
    const count = subscriptionBank(id, allowProduction).length;
    return {
      exam: count > 0 && !blocked.includes('exam'), study: count > 0 && !blocked.includes('study'), examCount: Math.min(count, policy.examCount),
      examMinutes: Math.min(90, policy.examMinutes, limit), studyLimit: Math.min(count, policy.studyLimit),
      sample: false
    };
  }
  const network = id === 'comptia-network';
  const sample = id !== 'isc2-cc';
  const sampleSize = sample ? sampleBank(id).length : 0;
  return {
    exam: !network && !blocked.includes('exam'),
    study: (!network || policy.networkStudy) && !blocked.includes('study'),
    examCount: sample ? sampleSize : policy.examCount,
    examMinutes: Math.min(sample ? 10 : policy.examMinutes, limit),
    studyLimit: sample ? Math.min(sampleSize, policy.studyLimit) : policy.studyLimit,
    sample
  };
}

export function catalogFor(policy, entitled = false, allowProduction = false) {
  return Object.entries(tracks).map(([id, track]) => {
    const paid = trackPolicy(policy, id, 'subscription', allowProduction);
    return {
      id, ...track, ...trackPolicy(policy, id),
      ...(policy.certifications?.[id] && {
        name: policy.certifications[id].name, summary: policy.certifications[id].description,
        difficulty: policy.certifications[id].difficulty, studyHours: policy.certifications[id].studyHours,
        passingScore: policy.certifications[id].passingScore,
        ...(policy.certifications[id].showObjectives && { objectives: policy.certifications[id].objectives }),
        ...(policy.certifications[id].showObjectivesUrl && { objectivesUrl: policy.certifications[id].objectivesUrl })
      }),
      ...(paid && { subscription: { ...paid, locked: !entitled } })
    };
  });
}
