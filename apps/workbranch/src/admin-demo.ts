import { createAuthorization, definePermissions, MemoryAuthorizationStore } from '@accelerate/identity/authorization';
import type { LogTransport } from '@accelerate/observability/logging';
import type { AdminConsoleClient, AdminLogEntry } from '../../../packages/ui/src/admin-console.ts';

const permissions = definePermissions({
  administration: { read: 'View access settings', manage: 'Manage roles and assignments', audit: 'View audit history' },
  logging: { read: 'Search logs', write: 'Record board events' },
});
type Permission = (typeof permissions.keys)[number];

const roles = [
  { id: 'owner', name: 'Workspace owner', active: true, permissions: permissions.keys },
  { id: 'reviewer', name: 'Reviewer', active: true, permissions: ['administration.read', 'administration.audit', 'logging.read'] as const },
];
const users = [
  { id: 'demo-owner', name: 'Sample owner', roleIds: ['owner'] },
  { id: 'demo-reviewer', name: 'Sample reviewer', roleIds: ['reviewer'] },
];

export function createAdminDemo(now = Date.now()) {
  const timestamp = (minutesAgo: number) => new Date(now - minutesAgo * 60_000).toISOString();
  const entries: AdminLogEntry[] = [
    { timestamp: timestamp(12), level: 'info', service: 'workbranch', message: 'Sample workspace opened', requestId: 'sample-workspace' },
    { timestamp: timestamp(7), level: 'info', service: 'workbranch', message: 'Sample work item created', requestId: 'sample-item' },
    { timestamp: timestamp(4), level: 'warn', service: 'workbranch', message: 'Sample storage warning', requestId: 'sample-storage' },
  ];
  const transport: LogTransport = {
    write(entry) {
      entries.push({ timestamp: entry.timestamp, level: entry.level, service: entry.service, message: entry.message });
      if (entries.length > 100) entries.shift();
    },
  };

  const store = new MemoryAuthorizationStore();
  const authorization = createAuthorization({ permissions, store });
  const setup = (async () => {
    for (const role of roles) {
      await store.createRole({ id: role.id, key: role.id, name: role.name, active: role.active });
      for (const key of role.permissions) await store.grant(role.id, key);
    }
    for (const user of users) {
      for (const roleId of user.roleIds) await store.assign(user.id, roleId);
    }
  })();

  const client: AdminConsoleClient = {
    access: {
      async load(signal) {
        signal.throwIfAborted();
        return { roles, users, permissions: permissions.keys.map(key => ({ key, label: permissions.descriptions[key] })) };
      },
      async inspect(userId, key, signal) {
        await setup;
        signal.throwIfAborted();
        return authorization.evaluate(userId, key as Permission);
      },
    },
    async audit(signal) {
      signal.throwIfAborted();
      return [
        { timestamp: timestamp(15), actor: 'demo-owner', action: 'role.assigned', target: 'demo-reviewer' },
        { timestamp: timestamp(20), actor: 'demo-owner', action: 'role.created', target: 'reviewer' },
      ];
    },
    async logs({ level, since, correlationId }, signal) {
      signal.throwIfAborted();
      return entries.filter(entry =>
        (!level || entry.level === level)
        && (!since || Date.parse(entry.timestamp) >= Date.parse(since))
        && (!correlationId || entry.requestId === correlationId || entry.traceId === correlationId),
      ).reverse();
    },
  };
  return { client, transport };
}

export const adminDemo = createAdminDemo();
