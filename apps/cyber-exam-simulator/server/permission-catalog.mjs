import { staffPermissions } from './session.mjs';

// Production staff have a narrower grant than preview staff. Use the same
// constant for authorization and catalog reporting.
export const productionSupportPermissionKeys = Object.freeze(['support.read', 'support.update']);

const descriptions = Object.freeze({
  'admin.dashboard.read': ['View admin workspace', 'View tenant-level insights and the permission catalog.'],
  'admin.users.read': ['View users', 'View the tenant user directory and individual learner profiles.'],
  'admin.users.invite': ['Manage invitations', 'Invite learners and cancel pending invitations.'],
  'admin.users.manage': ['Manage users and licenses', 'Update learner access and administer tenant licenses. Billing availability is controlled separately.'],
  'admin.certifications.read': ['View certification access', 'View and export the tenant certification access roster.'],
  'admin.roles.manage': ['Manage roles', 'View and manage tenant role assignments.'],
  'support.read': ['View support tickets', 'View the tenant support queue and ticket details.'],
  'support.update': ['Manage support tickets', 'Update tickets, assign staff, reply, and retry support mail delivery.'],
  'feedback.review': ['Review feedback', 'View and review learner feedback within the tenant.']
});

export function permissionCatalog(production) {
  const roles = [
    { id: 'administrator', name: 'Tenant administrator', permissions: staffPermissions.admin },
    { id: 'support', name: 'Support staff', permissions: production ? productionSupportPermissionKeys : staffPermissions.support }
  ];
  const keys = [...new Set(roles.flatMap(role => role.permissions))].sort();
  return {
    roles: roles.map(({ id, name }) => ({ id, name })),
    permissions: keys.map(key => {
      const [name, description] = descriptions[key] ?? [key, 'Description not yet available.'];
      return { key, name, description, roles: roles.filter(role => role.permissions.includes(key)).map(({ id }) => id) };
    })
  };
}
