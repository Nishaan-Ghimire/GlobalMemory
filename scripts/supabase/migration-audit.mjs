import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { PGlite } from '@electric-sql/pglite';

const root = fileURLToPath(new URL('../../', import.meta.url));
export const migrations = readdirSync(resolve(root, 'supabase/migrations')).filter(f => /^\d{14}_.+\.sql$/.test(f)).sort();
export const manifestSql = readFileSync(resolve(root, 'supabase/diagnostics/schema-manifest.sql'), 'utf8');

// Disposable in-memory database only. This module never loads env files,
// connects to Supabase, invokes the CLI, or changes migration history.
export async function createReference(through = migrations.at(-1)?.slice(0, 14)) {
  const end = migrations.findIndex(f => f.startsWith(`${through}_`));
  if (end < 0) throw new Error('Unknown migration version');
  const db = new PGlite();
  try {
    await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY,email text,raw_user_meta_data jsonb DEFAULT '{}');
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      GRANT USAGE ON SCHEMA auth TO anon,authenticated;`);
    for (const file of migrations.slice(0, end + 1)) await db.exec(readFileSync(resolve(root, 'supabase/migrations', file), 'utf8'));
    return db;
  } catch (error) { await db.close(); throw error; }
}

export async function captureManifest(db) {
  const results = await db.exec(manifestSql);
  const manifest = results.flatMap(r => r.rows).find(r => r.manifest)?.manifest;
  return validateManifest(manifest);
}

export function validateManifest(input) {
  // Accept either the SQL Editor's JSON cell or a JSON array of result rows.
  const manifest = Array.isArray(input) && input.length === 1 ? input[0]?.manifest : input;
  if (manifest?.format !== 1 || !Array.isArray(manifest.objects) || !manifest.objects.length) throw new Error('Invalid schema manifest');
  const keys = new Set();
  for (const object of manifest.objects) {
    if (!object || typeof object.kind !== 'string' || typeof object.key !== 'string' || !object.definition || typeof object.definition !== 'object') throw new Error('Invalid schema object');
    const key = `${object.kind}:${object.key}`;
    if (keys.has(key)) throw new Error('Duplicate schema object');
    keys.add(key);
  }
  return manifest;
}

export function compareManifests(expectedInput, actualInput) {
  const expected = validateManifest(expectedInput), actual = validateManifest(actualInput);
  const before = new Map(expected.objects.map(o => [`${o.kind}:${o.key}`, o.definition]));
  const after = new Map(actual.objects.map(o => [`${o.kind}:${o.key}`, o.definition]));
  return [...new Set([...before.keys(), ...after.keys()])].sort().flatMap(key =>
    !after.has(key) ? [{ key, change: 'missing' }] : !before.has(key) ? [{ key, change: 'unexpected' }] :
      !isDeepStrictEqual(before.get(key), after.get(key)) ? [{ key, change: 'different' }] : []);
}

async function main() {
  const [snapshot, through, ...extra] = process.argv.slice(2);
  if (!snapshot || !through || extra.length) throw new Error('Usage: node scripts/supabase/migration-audit.mjs <manifest.json> <migration-version>');
  const actual = validateManifest(JSON.parse(readFileSync(snapshot, 'utf8')));
  const db = await createReference(through);
  try {
    const differences = compareManifests(await captureManifest(db), actual);
    if (differences.length) {
      // Report object names only, never supplied definitions or raw JSON.
      for (const difference of differences) console.error(`${difference.change}: ${difference.key}`);
      console.error('STOP: schema differs; no baseline or deployment is approved.');
      process.exitCode = 1;
    } else {
      console.log(`Schema matches migrations through ${through}.`);
      console.log('History, data postconditions, provider configuration, and staging verification still require review. No remote changes were made.');
    }
  } finally { await db.close(); }
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(() => { console.error('Audit failed. Check arguments and manifest format. No remote changes were made.'); process.exitCode = 1; });
}
