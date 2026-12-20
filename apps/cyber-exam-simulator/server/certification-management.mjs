import { createHash } from 'node:crypto';
import { tracks } from './catalog.mjs';
import { questions } from './questions.mjs';
import { sampleBank, subscriptionBank } from './exam-content.mjs';
import { RequestError } from './attempts.mjs';

const slugPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const defaults = { difficulty: 'Intermediate', passingScore: 70, studyHours: 40, examMinutes: null,
  objectives: '', objectivesUrl: '', showObjectives: false, showObjectivesUrl: false };
export function certificationDefaults(slug) {
  const track = Object.hasOwn(tracks, slug) ? tracks[slug] : null;
  return track ? { name: track.name, description: track.summary, ...defaults } : null;
}
export function validateCertification(input) {
  const str = (key, max, required = false) => {
    const value = input?.[key];
    if (typeof value !== 'string' || value.length > max || value.includes('\0') || (required && !value.trim()))
      throw new RequestError(400, 'Invalid ' + key + '.');
    return value.trim();
  };
  const num = (key, min, max, nullable = false) => {
    const value = input?.[key];
    if (nullable && value === null) return null;
    if (!Number.isInteger(value) || value < min || value > max) throw new RequestError(400, 'Invalid ' + key + '.');
    return value;
  };
  const difficulty = str('difficulty', 20);
  if (!['Beginner', 'Intermediate', 'Advanced'].includes(difficulty)) throw new RequestError(400, 'Invalid difficulty.');
  const objectivesUrl = str('objectivesUrl', 2048);
  if (objectivesUrl) {
    try {
      const url = new URL(objectivesUrl);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw Error();
    } catch { throw new RequestError(400, 'Enter a valid HTTP or HTTPS objectives URL.'); }
  }
  const objectives = str('objectives', 20000);
  if (typeof input.showObjectives !== 'boolean' || typeof input.showObjectivesUrl !== 'boolean'
    || (input.showObjectives && !objectives) || (input.showObjectivesUrl && !objectivesUrl)) {
    throw new RequestError(400, 'Provide objectives or a URL before enabling their display.');
  }
  return { name: str('name', 150, true), description: str('description', 4000), difficulty,
    passingScore: num('passingScore', 1, 100), studyHours: num('studyHours', 0, 10000),
    examMinutes: num('examMinutes', 1, 600, true), objectives, objectivesUrl,
    showObjectives: input.showObjectives, showObjectivesUrl: input.showObjectivesUrl };
}
export async function readCertifications(client, tenant) {
  const { rows } = await client.query('SELECT slug, id, metadata, archived FROM simulator_certification WHERE tenant = $1', [tenant]);
  return Object.fromEntries(rows.map(row => [row.slug, { ...row.metadata, id: row.id, archived: row.archived }]));
}
function stableId(tenant, slug) {
  const hex = createHash('sha256').update(tenant + ':' + slug).digest('hex');
  return hex.slice(0,8) + '-' + hex.slice(8,12) + '-8' + hex.slice(13,16) + '-a' + hex.slice(17,20) + '-' + hex.slice(20,32);
}
export function managementList(overrides, allowProduction = false, tenant = '') {
  return [...new Set([...Object.keys(tracks), ...Object.keys(overrides)])].map(slug => {
    const builtin = Object.hasOwn(tracks, slug);
    return { ...certificationDefaults(slug), ...overrides[slug], slug, builtin,
      id: overrides[slug]?.id ?? stableId(tenant, slug), archived: overrides[slug]?.archived ?? false,
      questionCount: builtin ? (slug === 'isc2-cc' ? questions.length : sampleBank(slug).length) + subscriptionBank(slug, allowProduction).length : 0 };
  }).sort((a, b) => a.name.localeCompare(b.name));
}
export async function manageCertification(client, tenant, body) {
  const { operation, slug } = body;
  if (typeof slug !== 'string' || slug.length > 100 || !slugPattern.test(slug)) throw new RequestError(400, 'Use a lowercase, hyphenated slug.');
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1 || ':' || $2, 0))", [tenant, slug]);
  const overrides = await readCertifications(client, tenant);
  const existing = Object.hasOwn(overrides, slug) ? overrides[slug] : null;
  const builtin = certificationDefaults(slug);
  if (operation === 'create' && (existing || builtin)) throw new RequestError(409, 'This slug already exists.');
  if (operation !== 'create' && !existing && !builtin) throw new RequestError(404, 'Certification unavailable.');
  if (!['create', 'update', 'archive', 'restore'].includes(operation)) throw new RequestError(400, 'Choose a certification action.');
  // Built-in tracks are tied to access and historical reports: do not remove them.
  if (builtin && ['archive', 'restore'].includes(operation)) throw new RequestError(409, 'Built-in certifications cannot be archived.');
  const metadata = ['create', 'update'].includes(operation) ? validateCertification(body) : validateCertification(existing);
  const archived = operation === 'archive' || (operation !== 'restore' && Boolean(existing?.archived));
  await client.query(`INSERT INTO simulator_certification (tenant, slug, metadata, archived, id) VALUES ($1, $2, $3, $4, $5)
    ON CONFLICT (tenant, slug) DO UPDATE SET metadata = EXCLUDED.metadata, archived = EXCLUDED.archived, updated_at = now()`,
    [tenant, slug, JSON.stringify(metadata), archived, stableId(tenant, slug)]);
  return { saved: true };
}
