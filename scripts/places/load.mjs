// Loads data/places/*.csv.gz into Supabase. Safe to run again: it adds what's missing.
//
//   npm run places:load
//   npm run places:load -- --update   # also overwrites the ones already there
//
// Needs SUPABASE_SECRET_KEY in .env.local. It's under Project Settings, API Keys, and
// can do anything to your project, so delete the line again once this has run.
import { readdirSync, readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.EXPO_PUBLIC_SUPABASE_URL;
const { SUPABASE_SECRET_KEY } = process.env;
if (!SUPABASE_URL || !SUPABASE_SECRET_KEY) {
  console.error('Add EXPO_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY to .env.local first.');
  process.exit(1);
}
const db = createClient(SUPABASE_URL, SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const folder = new URL('../../data/places/', import.meta.url);

/** One CSV line, with quoted fields and doubled quotes. No field holds a line break. */
const cells = (line) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map((m) => m[1]?.replaceAll('""', '"') ?? m[2]);

/** Matches fold() in lib/cities.ts. */
const fold = (text) => text.normalize('NFD').replace(/[\u0300-\u036f'’‘`.]/g, '').toLowerCase().trim();

const { data: removed, error } = await db.from('removed_places').select('id');
if (error) {
  console.error(`Couldn't reach the database: ${error.message}. Check the URL and secret key in .env.local.`);
  process.exit(1);
}
const gone = new Set(removed.map((r) => r.id));

const rows = readdirSync(folder)
  .filter((name) => name.endsWith('.csv.gz'))
  .sort()
  .flatMap((name) => {
    const [head, ...lines] = gunzipSync(readFileSync(new URL(name, folder))).toString().trimEnd().split('\n');
    const keys = cells(head);
    return lines.map((line) => Object.fromEntries(cells(line).map((value, i) => [keys[i], value])));
  })
  .filter((row) => !gone.has(row.id))
  .map((row) => ({ ...row, search: fold(`${row.name} ${row.city}`) }));

// Rows already there are skipped, so running it again picks up where it stopped.
const ignoreDuplicates = !process.argv.includes('--update');

/** Worth another try: the database was busy, or the connection dropped. */
const passing = ({ error, status }) => ['57014', '55P03', '40P01'].includes(error.code) || !status || status === 429 || status >= 500;

/** A small database stalls now and then while it catches up on its search index. */
async function save(batch, attempt = 1) {
  const result = await db.from('places').upsert(batch, { ignoreDuplicates });
  if (!result.error) return;
  if (!passing(result) || attempt > 8) throw new Error(`Stopped: ${result.error.message}. Run it again to carry on from here.`);
  const seconds = Math.min(2 ** attempt, 30);
  process.stdout.write(`\r\x1b[KThe database is busy. Trying again in ${seconds} seconds.`);
  await new Promise((done) => setTimeout(done, seconds * 1000));
  const half = Math.ceil(batch.length / 2);
  await save(batch.slice(0, half), attempt + 1);
  if (half < batch.length) await save(batch.slice(half), attempt + 1);
}

const SIZE = 1000;
try {
  for (let i = 0; i < rows.length; i += SIZE) {
    await save(rows.slice(i, i + SIZE));
    process.stdout.write(`\r\x1b[K${Math.min(i + SIZE, rows.length)} of ${rows.length}`);
  }
  console.log(' places loaded');
} catch (error) {
  console.error(`\n${error.message}`);
  process.exit(1);
}
