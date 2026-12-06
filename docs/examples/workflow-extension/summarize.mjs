export function summarizeSource({ input: { file } }) {
  return { status: 'success', data: { summary: `Reviewed source scope: ${file}` } };
}
