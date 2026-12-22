import { roleCatalog } from './role-management.mjs';

const descriptions = Object.freeze({
  'admin.dashboard.read': ['View admin workspace', 'View tenant-level insights and the permission catalog.'],
  'admin.users.read': ['View users', 'View the tenant user directory, individual learner profiles, and read-only user activity reports.'],
  'admin.users.invite': ['Manage invitations', 'Invite learners and cancel pending invitations.'],
  'admin.users.manage': ['Manage users and licenses', 'Update learner access and administer tenant licenses. Billing availability is controlled separately.'],
  'admin.certifications.read': ['View certifications and access', 'View the tenant certification catalog and export the access roster.'],
  'admin.certifications.manage': ['Manage certifications', 'Create, edit, archive and restore tenant certification metadata.'],
  'admin.questions.manage': ['Manage questions', 'Create, edit, archive and restore tenant question-bank content and view its change history.'],
  'admin.roles.manage': ['Manage roles', 'View and manage tenant role assignments.'],
  'support.read': ['View support tickets', 'View the tenant support queue and ticket details.'],
  'support.update': ['Manage support tickets', 'Update tickets, assign staff, reply, and retry support mail delivery.'],
  'feedback.review': ['Review feedback', 'View and review learner feedback within the tenant.']
});

export function permissionCatalog(production) {
  const roles = roleCatalog(production).filter(role => role.permissions.length > 0);
  const keys = [...new Set(roles.flatMap(role => role.permissions))].sort();
  return {
    roles: roles.map(({ id, name }) => ({ id, name })),
    permissions: keys.map(key => {
      const [name, description] = descriptions[key] ?? [key, 'Description not yet available.'];
      return { key, name, description, roles: roles.filter(role => role.permissions.includes(key)).map(({ id }) => id) };
    })
  };
}
