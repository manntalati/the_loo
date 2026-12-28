// Loads data/places/*.csv.gz into Supabase. Safe to run again: it updates what's there.
//
//   npm run places:load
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
if (error) throw error;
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

for (let i = 0; i < rows.length; i += 1000) {
  const { error } = await db.from('places').upsert(rows.slice(i, i + 1000));
  if (error) throw error;
  process.stdout.write(`\r${Math.min(i + 1000, rows.length)} of ${rows.length}`);
}
console.log(' places loaded');
