import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync } from 'node:fs';
const base = process.argv[2];
if (!base || !/^[a-zA-Z0-9_./-]+$/.test(base)) throw new Error('Provide a trusted base Git ref');
const changes = execFileSync('git', ['diff', '--name-status', '--no-renames', `${base}...HEAD`, '--', 'supabase/migrations'], { encoding: 'utf8' }).trim();
const baseFiles = execFileSync('git', ['ls-tree', '-r', '--name-only', base, '--', 'supabase/migrations'], { encoding: 'utf8' }).trim().split('\n');
const latest = baseFiles.map(path => path.split('/').at(-1)?.slice(0,14)).filter(Boolean).sort().at(-1) ?? '';
for (const line of changes.split('\n').filter(Boolean)) {
  const [status, path] = line.split('\t');
  const file = path.split('/').at(-1);
  if (status !== 'A') throw new Error(`Applied migrations are immutable: ${path}. Add a forward migration instead.`);
  if (!/^\d{14}_[a-z0-9_]+\.sql$/.test(file) || file.slice(0,14) <= latest) throw new Error(`Migration must have a new, ordered timestamp: ${path}`);
}
if (existsSync('supabase/migrations')) {
  const versions = readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).map(f=>f.slice(0,14));
  if (new Set(versions).size !== versions.length) throw new Error('Duplicate migration timestamp');
}
console.log('Migration history is append-only. Review new SQL for data safety before deployment.');
