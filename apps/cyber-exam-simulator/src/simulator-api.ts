export function simulatorEndpoint(tenant: string, action: string, id?: string) {
  const suffix = id ? `?id=${encodeURIComponent(id)}` : '';
  return `/api/v1/tenants/${encodeURIComponent(tenant)}/${action}${suffix}`;
}

export async function simulatorRequest<T>(tenant: string, action: string, options: {
  body?: object; id?: string; signal?: AbortSignal;
} = {}): Promise<T> {
  const { body, id, signal } = options;
  const result = await fetch(simulatorEndpoint(tenant, action, id), {
    credentials: 'same-origin', signal,
    ...(body && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  });
  const data = await result.json();
  if (!result.ok) throw new Error(data.error ?? 'The request failed.');
  return data;
}
