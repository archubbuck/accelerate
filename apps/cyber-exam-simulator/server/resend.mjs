export async function sendResend(payload, key, send = fetch) {
  const response = await send('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(8000),
    headers: {
      Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
      'Idempotency-Key': key
    },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error('Mail provider rejected the request');
  const data = await response.json();
  if (!data.id) throw new Error('Mail provider did not return a receipt');
  return data.id;
}
