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
