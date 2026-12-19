import { policyFor } from './catalog.mjs';

export const defaultAccess = Object.freeze({
  state: 'active', membership: 'default', accessThrough: null, restrictions: Object.freeze({}), revision: 0, name: null
});

export function accessPolicy(organization, access = defaultAccess) {
  const grants = access.membership === 'trial' ? ['Trial'] : organization.grants;
  return { ...policyFor({ grants }), restrictions: access.restrictions, grants };
}

export function hasLearnerAccess(access) {
  return access?.state === 'active' && (!access.accessThrough || access.accessThrough >= new Date().toISOString().slice(0, 10));
}

export async function readLearnerAccess(client, learner) {
  const { rows: [row] } = await client.query(`
    SELECT state, membership, access_through::text AS "accessThrough", restrictions, revision, name
    FROM simulator_learner_access WHERE learner = $1
  `, [learner]);
  return row ?? defaultAccess;
}

