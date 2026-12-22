export async function send<T>(body: unknown, method = "POST"): Promise<T> {
  const form = body instanceof FormData;
  const response = await fetch("/api/workspace", {
    method,
    cache: "no-store",
    headers: method === "GET" || form ? undefined : { "Content-Type": "application/json" },
    body: method === "GET" ? undefined : form ? body : JSON.stringify(body),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "The request could not be completed.");
  return result as T;
}
