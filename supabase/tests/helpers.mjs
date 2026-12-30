// Shared by the server tests. See server.test.mjs.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';

import { createClient } from '@supabase/supabase-js';

// LOO_STACK points the tests at another server: { API_URL, ANON_KEY, SERVICE_ROLE_KEY }.
const env = JSON.parse(
  process.env.LOO_STACK ??
    execFileSync('npx', ['supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }),
);
const client = (key) => createClient(env.API_URL, key, { auth: { persistSession: false, autoRefreshToken: false } });
export const admin = client(env.SERVICE_ROLE_KEY ?? env.SECRET_KEY);
export const guest = client(env.ANON_KEY ?? env.PUBLISHABLE_KEY);

export const run = randomUUID().slice(0, 6);
export const must = ({ data, error }) => {
  assert.equal(error, null, error?.message);
  return data;
};
export const refused = ({ data, error }, what) => {
  const empty = data == null || (Array.isArray(data) && data.length === 0);
  assert.ok(error != null || empty, `${what} should be refused, got ${JSON.stringify(data)}`);
  return error;
};

/** Signs someone up, with a profile. */
export async function member(name) {
  const api = client(env.ANON_KEY ?? env.PUBLISHABLE_KEY);
  const { user } = must(await api.auth.signUp({ email: `${name}-${run}@example.com`, password: 'correct horse 9' }));
  must(await api.from('profiles').insert({ id: user.id, name, handle: `${name}_${run}`, city: 'Champaign' }));
  return { api, id: user.id };
}
