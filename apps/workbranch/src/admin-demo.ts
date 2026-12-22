import { createAuthorization, definePermissions, MemoryAuthorizationStore } from '@accelerate/identity/authorization';
import type { LogTransport } from '@accelerate/observability/logging';
import { adminRecordForm, ADMIN_RECORD_FORMS, LOG_LEVELS } from './admin-records.ts';
import type { AdminRecordKind, AdminRecordValues } from './admin-records.ts';
import type { AdminAccessSnapshot, AdminAuditEntry, AdminConsoleClient, AdminLogEntry } from '../../../packages/ui/src/admin-console.ts';

const permissions = definePermissions({
  administration: { read: 'View access settings', manage: 'Manage roles and assignments', audit: 'View audit history' },
  logging: { read: 'Search logs', write: 'Record board events' },
});

const sampleRoles: AdminAccessSnapshot["roles"] = [
  { id: 'owner', name: 'Workspace owner', active: true, permissions: permissions.keys },
  { id: 'reviewer', name: 'Reviewer', active: true, permissions: ['administration.read', 'administration.audit', 'logging.read'] as const },
];
const sampleUsers: AdminAccessSnapshot["users"] = [
  { id: 'demo-owner', name: 'Sample owner', roleIds: ['owner'] },
  { id: 'demo-reviewer', name: 'Sample reviewer', roleIds: ['reviewer'] },
];

const STORAGE_KEY = 'workbranch.admin-records.v1';

interface SavedRecord {
  kind: AdminRecordKind;
  values: AdminRecordValues;
  timestamp: string;
}

export function createAdminDemo(now = Date.now(), storage?: Pick<Storage, 'getItem' | 'setItem'>) {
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

  const roles = sampleRoles.map(role => ({ ...role, permissions: [...role.permissions] }));
  const users = [...sampleUsers];
  const catalog: AdminAccessSnapshot["permissions"][number][] = permissions.keys.map(key => ({ key, label: permissions.descriptions[key] }));
  const auditEntries: AdminAuditEntry[] = [
    { timestamp: timestamp(15), actor: 'demo-owner', action: 'role.assigned', target: 'demo-reviewer' },
    { timestamp: timestamp(20), actor: 'demo-owner', action: 'role.created', target: 'reviewer' },
  ];
  const manualLogs: AdminLogEntry[] = [];
  const records: SavedRecord[] = [];

  function append(record: SavedRecord): string {
    const { kind, values, timestamp } = record;
    for (const field of adminRecordForm(kind).fields) {
      const value = values[field.name] ?? '';
      if (field.required && !value) return `Enter ${field.label.toLowerCase()}.`;
      if (value.length > (field.maxLength ?? 120)) return `${field.label} is too long.`;
    }
    const { key, name, role: roleId } = values;
    const role = roles.find(candidate => candidate.id === roleId);
    if (roleId && !role) return 'Choose an available role.';
    switch (kind) {
      case 'roles':
        if (!/^[a-z0-9_-]+$/i.test(key)) return 'Use letters, numbers, hyphens, or underscores in the role key.';
        if (roles.some(existing => existing.id === key)) return 'That role key already exists.';
        roles.push({ id: key, name, active: true, permissions: [] });
        break;
      case 'permissions':
        if (!/^[a-z0-9_-]+\.[a-z0-9_-]+$/i.test(key)) return 'Use a permission key such as board.edit.';
        if (catalog.some(existing => existing.key === key)) return 'That permission key already exists.';
        catalog.push({ key, label: values.label });
        role?.permissions.push(key);
        break;
      case 'users':
        if (!/^[a-z0-9_-]+$/i.test(key)) return 'Use letters, numbers, hyphens, or underscores in the user ID.';
        if (users.some(existing => existing.id === key)) return 'That user ID already exists.';
        users.push({ id: key, name, roleIds: role ? [role.id] : [] });
        break;
      case 'audit':
        auditEntries.unshift({ timestamp, actor: values.actor, action: values.action, target: values.target });
        break;
      case 'logs':
        if (!LOG_LEVELS.some(level => level === values.level)) return 'Choose a log level.';
        manualLogs.push({
          timestamp, level: values.level, service: values.service, message: values.message,
          requestId: values.requestId || undefined, traceId: values.traceId || undefined,
        });
        break;
    }
    records.push(record);
    return '';
  }

  try {
    const saved: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? '[]');
    if (Array.isArray(saved)) {
      for (const record of saved) {
        if (record && typeof record.kind === 'string' && Object.hasOwn(ADMIN_RECORD_FORMS, record.kind) && typeof record.timestamp === 'string'
          && Number.isFinite(Date.parse(record.timestamp)) && record.values && typeof record.values === 'object'
          && Object.values(record.values).every(value => typeof value === 'string')) {
          append(record);
        }
      }
    }
  } catch {
    // Storage may be unavailable or contain an unreadable value.
  }

  function addRecord(kind: AdminRecordKind, fields: AdminRecordValues) {
    const values = Object.fromEntries(adminRecordForm(kind).fields.map(field => [
      field.name, (fields[field.name] ?? '').trim(),
    ]));
    const error = append({ kind, values, timestamp: new Date().toISOString() });
    if (error) return { error };
    try {
      if (storage) {
        storage.setItem(STORAGE_KEY, JSON.stringify(records));
        return { notice: 'Record added.' };
      }
    } catch {
      // Keep the record for this session even if browser storage is full.
    }
    return { notice: 'Record added for this session. Browser storage is unavailable.' };
  }

  const client = {
    access: {
      async load(signal) {
        signal.throwIfAborted();
        return { roles, users, permissions: catalog };
      },
      async inspect(userId, key, signal) {
        signal.throwIfAborted();
        const store = new MemoryAuthorizationStore();
        const permissions = {
          keys: catalog.map(permission => permission.key),
          descriptions: Object.fromEntries(catalog.map(permission => [permission.key, permission.label])),
        };
        const user = users.find(candidate => candidate.id === userId);
        const assigned = roles.filter(role => user?.roleIds.includes(role.id));
        for (const role of assigned) {
          await store.createRole({ id: role.id, key: role.id, name: role.name, active: role.active });
          for (const permission of role.permissions) await store.grant(role.id, permission);
          await store.assign(userId, role.id);
        }
        const result = await createAuthorization({ permissions, store }).evaluate(userId, key);
        signal.throwIfAborted();
        return result;
      },
    },
    async audit(signal) {
      signal.throwIfAborted();
      return auditEntries;
    },
    async logs({ level, since, correlationId }, signal) {
      signal.throwIfAborted();
      return [...entries, ...manualLogs].reverse().sort((left, right) => right.timestamp.localeCompare(left.timestamp)).filter(entry =>
        (!level || entry.level === level)
        && (!since || Date.parse(entry.timestamp) >= Date.parse(since))
        && (!correlationId || entry.requestId === correlationId || entry.traceId === correlationId),
      );
    },
  } satisfies AdminConsoleClient;

  async function activity(signal: AbortSignal) {
    const [audit, logs] = await Promise.all([client.audit(signal), client.logs({}, signal)]);
    signal.throwIfAborted();
    return [
      ...audit.map(entry => ({ ...entry, kind: 'Audit' as const })),
      ...logs.map(entry => ({ ...entry, kind: 'Log' as const })),
    ].sort((left, right) => Date.parse(right.timestamp) - Date.parse(left.timestamp));
  }

  return {
    client, transport, addRecord, activity,
    roleOptions: () => roles.filter(role => role.active).map(role => ({ value: role.id, label: role.name })),
  };
}

export const adminDemo = createAdminDemo(Date.now(), typeof window === 'undefined' ? undefined : {
  getItem: key => window.sessionStorage.getItem(key),
  setItem: (key, value) => window.sessionStorage.setItem(key, value),
});
