import type { Clerk } from '@clerk/clerk-js';

export interface ProductionCatalog {
  publishableKey?: string;
  identitySignedIn?: boolean;
}

let ready: Promise<Clerk> | undefined;

export function loadProductionAuth(key: string) {
  ready ??= Promise.all([import('@clerk/clerk-js'), import('@clerk/ui')]).then(async ([{ Clerk: ClerkClient }, { ui }]) => {
    const clerk = new ClerkClient(key);
    await clerk.load({ ui });
    return clerk;
  }).catch(error => {
    ready = undefined;
    throw error;
  });
  return ready;
}

export async function productionSessionToken() {
  return (await ready)?.session?.getToken();
}
