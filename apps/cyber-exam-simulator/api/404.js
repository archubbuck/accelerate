export default function handler(_req, res) {
  res.setHeader('Cache-Control', 'no-store');
  return res.status(404).json({ error: 'Endpoint unavailable.' });
}
