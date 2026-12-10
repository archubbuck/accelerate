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
  const result = await fetch(simulatorEndpoint(tenant, action, id, query), {
    credentials: 'same-origin', signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}
