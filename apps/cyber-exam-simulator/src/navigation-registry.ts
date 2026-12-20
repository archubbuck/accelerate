// The catalog and API remain authoritative. This registry controls discoverability only.
export interface NavigationAccess {
  signedIn: boolean;
  billingAvailable: boolean;
  staffPermissions: readonly string[];
}
export interface NavigationItem {
  path: string;
  label: string;
  icon: string;
  access: 'learner' | 'billing' | 'staff' | 'profile';
  permission?: string;
  exact?: boolean;
}
export interface NavigationGroup {
  id: string;
  label: string;
  short: string;
  icon: string;
  items: readonly NavigationItem[];
}

export const navigationRegistry: readonly NavigationGroup[] = [
  { id: 'learning', label: 'Learning', short: 'Learn', icon: '▤', items: [
    { path: 'dashboard', label: 'Dashboard', icon: '⌂', access: 'learner', exact: true },
    { path: 'practice', label: 'Practice exams', icon: '▷', access: 'learner' },
    { path: 'exam-history', label: 'Exam History', icon: '◷', access: 'learner' },
    { path: 'readiness', label: 'Readiness reports', icon: '▥', access: 'learner' }
  ] },
  { id: 'administration', label: 'Administration', short: 'Admin', icon: '▥', items: [
    { path: 'admin', label: 'Insights', icon: '▥', access: 'staff', permission: 'admin.dashboard.read', exact: true }
  ] },
  { id: 'content', label: 'Content', short: 'Content', icon: '▧', items: [
    { path: 'admin/certifications', label: 'Certifications', icon: '◇', access: 'staff', permission: 'admin.certifications.read' },
    { path: 'admin/questions', label: 'Questions', icon: '≡', access: 'staff', permission: 'admin.questions.manage' },
    { path: 'admin/certification-access', label: 'Certification access roster', icon: '▣', access: 'staff', permission: 'admin.certifications.read' }
  ] },
  { id: 'people', label: 'People & access', short: 'People', icon: '♙', items: [
    { path: 'admin/users', label: 'User management', icon: '♙', access: 'staff', permission: 'admin.users.read' },
    { path: 'admin/user-activity', label: 'User activity', icon: '◷', access: 'staff', permission: 'admin.users.read' },
    { path: 'admin/roles', label: 'Role management', icon: '▦', access: 'staff', permission: 'admin.roles.manage' },
    { path: 'admin/permissions', label: 'Permission management', icon: '⌑', access: 'staff', permission: 'admin.dashboard.read' },
    { path: 'admin/licenses', label: 'Tenant licenses', icon: '▱', access: 'staff', permission: 'admin.users.manage' }
  ] },
  { id: 'support', label: 'Support & feedback', short: 'Support', icon: '◉', items: [
    { path: 'support', label: 'Support', icon: '◉', access: 'learner' },
    { path: 'feedback', label: 'Feedback', icon: '✎', access: 'learner' },
    { path: 'support-queue', label: 'Support queue', icon: '▤', access: 'staff', permission: 'support.read' },
    { path: 'feedback-queue', label: 'Feedback review', icon: '✎', access: 'staff', permission: 'feedback.review' }
  ] },
  { id: 'account', label: 'Account', short: 'Account', icon: '○', items: [
    { path: 'billing', label: 'Billing', icon: '▱', access: 'billing' },
    { path: 'profile', label: 'Profile', icon: '○', access: 'profile', exact: true }
  ] }
];

export function permittedNavigation(catalog: NavigationAccess | null): NavigationGroup[] {
  if (!catalog || !(catalog.signedIn || catalog.staffPermissions.length)) return [];
  return navigationRegistry.map(group => ({
    ...group,
    items: group.items.filter(item => {
      switch (item.access) {
        case 'learner': return catalog.signedIn;
        case 'billing': return catalog.signedIn && catalog.billingAvailable;
        case 'staff': return !!item.permission && catalog.staffPermissions.includes(item.permission);
        case 'profile': return true;
      }
    })
  })).filter(group => group.items.length > 0);
}

export function filterNavigation(groups: readonly NavigationGroup[], query: string): NavigationGroup[] {
  const term = query.trim().toLowerCase();
  return groups.map(group => ({
    ...group,
    items: group.items.filter(item => (group.label + ' ' + item.label + ' ' + item.path).toLowerCase().includes(term))
  })).filter(group => group.items.length > 0);
}
