export const LOG_LEVELS = ['trace', 'debug', 'info', 'warn', 'error', 'fatal'] as const;

interface RecordField {
  name: string;
  label: string;
  required?: boolean;
  control?: 'textarea' | 'roles' | 'levels';
  maxLength?: number;
  initial?: string;
}

interface RecordForm {
  title: string;
  fields: readonly RecordField[];
}

export const ADMIN_RECORD_FORMS = {
  roles: {
    title: 'Add role',
    fields: [
      { name: 'name', label: 'Role name', required: true },
      { name: 'key', label: 'Role key', required: true },
    ],
  },
  permissions: {
    title: 'Add permission',
    fields: [
      { name: 'key', label: 'Permission key', required: true },
      { name: 'label', label: 'Description', required: true },
      { name: 'role', label: 'Grant to role', control: 'roles' },
    ],
  },
  users: {
    title: 'Add user',
    fields: [
      { name: 'name', label: 'User name', required: true },
      { name: 'key', label: 'User ID', required: true },
      { name: 'role', label: 'Assign role', control: 'roles' },
    ],
  },
  audit: {
    title: 'Add audit entry',
    fields: [
      { name: 'actor', label: 'Actor', required: true },
      { name: 'action', label: 'Action', required: true },
      { name: 'target', label: 'Target', required: true },
    ],
  },
  logs: {
    title: 'Add log entry',
    fields: [
      { name: 'level', label: 'Level', control: 'levels', required: true, initial: 'info' },
      { name: 'service', label: 'Service', required: true, initial: 'workbranch' },
      { name: 'message', label: 'Message', required: true, control: 'textarea', maxLength: 1000 },
      { name: 'requestId', label: 'Request ID' },
      { name: 'traceId', label: 'Trace ID' },
    ],
  },
} satisfies Record<string, RecordForm>;

export type AdminRecordKind = keyof typeof ADMIN_RECORD_FORMS;
export type AdminRecordValues = Record<string, string>;

export function adminRecordForm(kind: AdminRecordKind): RecordForm {
  return ADMIN_RECORD_FORMS[kind];
}
