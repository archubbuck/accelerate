import { definePermissions } from '@accelerate/identity/authorization';

export const permissions = definePermissions({
  administration: {
    read: 'View access settings', manage: 'Manage roles and assignments', audit: 'View audit history',
  },
  logging: { read: 'Search logs', write: 'Record board events' },
});

export type Permission = (typeof permissions.keys)[number];
export const ownerRole = 'workbranch-owner';

export const boardEvents = {
  'Work item created': 'info',
  'Work item updated': 'info',
  'Work item removed': 'info',
  'Work item type saved': 'info',
  'Board storage recovered': 'info',
  'Board storage unavailable': 'warn',
} as const;
