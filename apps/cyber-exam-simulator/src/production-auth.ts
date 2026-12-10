import type { Clerk } from '@clerk/clerk-js';

export interface ProductionCatalog {
  publishableKey?: string;
  identitySignedIn?: boolean;
}

let ready: Promise<Clerk> | undefined;

export function loadProductionAuth(key: string) {
  ready ??= import('@clerk/clerk-js').then(async ({ Clerk: ClerkClient }) => {
    const clerk = new ClerkClient(key);
    await clerk.load();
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
