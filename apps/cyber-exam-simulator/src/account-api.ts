export interface AccountOrganization {
  slug: string;
  name: string;
  workspace: 'learner' | 'admin' | 'support';
}

type AccountConfiguration =
  | { publishableKey: string }
  | { previewOrganizations: AccountOrganization[] };

async function accountRequest<T>(token?: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch('/api/v1/account', {
    credentials: 'omit',
    signal,
    headers: token ? { Authorization: `Bearer ${token}` } : undefined
  });
  if (!response.ok) throw new Error('Could not load account information.');
  return response.json();
}

export function loadAccountConfiguration(signal?: AbortSignal) {
  return accountRequest<AccountConfiguration>(undefined, signal);
}

export function loadAccountOrganizations(token: string, signal?: AbortSignal) {
  return accountRequest<{ organizations: AccountOrganization[] }>(token, signal);
}
