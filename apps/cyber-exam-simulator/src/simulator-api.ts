import { loadProductionAuth, productionSessionToken, type ProductionCatalog } from './production-auth';

export function simulatorEndpoint(tenant: string, action: string, id?: string, query?: Record<string, string>) {
  const params = new URLSearchParams(query);
  if (id) params.set('id', id);
  const suffix = params.size ? `?${params}` : '';
  return `/api/v1/tenants/${encodeURIComponent(tenant)}/${action}${suffix}`;
}

export async function simulatorRequest<T>(tenant: string, action: string, options: {
  body?: object; id?: string; query?: Record<string, string>; signal?: AbortSignal;
} = {}): Promise<T> {
  const { body, id, query, signal } = options;
  const token = await productionSessionToken();
  const result = await fetch(simulatorEndpoint(tenant, action, id, query), {
    credentials: 'same-origin', signal,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { method: 'POST', body: JSON.stringify(body) })
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}


export async function loadSimulatorCatalog<T extends ProductionCatalog>(tenant: string, signal?: AbortSignal): Promise<T> {
  const catalog = await simulatorRequest<T>(tenant, 'catalog', { signal });
  if (!catalog.publishableKey) return catalog;
  await loadProductionAuth(catalog.publishableKey);
  return simulatorRequest<T>(tenant, 'catalog', { signal });
}
