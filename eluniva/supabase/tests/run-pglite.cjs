// Executes the actual migration and assertions with a local PostgreSQL engine.
// Minimal auth/storage compatibility definitions deliberately do not pretend to be Supabase services.
const { PGlite } = require('@electric-sql/pglite')
const { pgcrypto } = require('@electric-sql/pglite/contrib/pgcrypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const base = path.join(__dirname, '..')

async function main() {
  const db = new PGlite({ extensions: { pgcrypto } })
  try {
    await db.exec(`
      create role anon; create role authenticated;
      create schema auth; create schema storage;
      create schema extensions;
      create extension pgcrypto with schema extensions;
      create table auth.users(
        id uuid primary key, instance_id uuid, aud text, role text, email text,
        encrypted_password text, email_confirmed_at timestamptz, raw_app_meta_data jsonb,
        raw_user_meta_data jsonb, created_at timestamptz, updated_at timestamptz,
        confirmation_token text, recovery_token text, email_change text, email_change_token_new text
      );
      create table auth.identities(
        id uuid primary key, user_id uuid references auth.users(id), provider_id text, identity_data jsonb,
        provider text, last_sign_in_at timestamptz, created_at timestamptz, updated_at timestamptz,
        unique(provider_id,provider)
      );
      create function auth.uid() returns uuid language sql stable as
        $$select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid$$;
      create table storage.buckets(
        id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
      );
      create table storage.objects(bucket_id text,name text,owner_id text,primary key(bucket_id,name));
      create function storage.foldername(name text) returns text[] language sql immutable as
        $$select (string_to_array(name,'/'))[1:cardinality(string_to_array(name,'/'))-1]$$;
      alter table storage.objects enable row level security;
      grant usage on schema auth, storage to anon, authenticated;
      grant select,insert,update,delete on storage.objects to authenticated;
    `)
    const migrations = path.join(base, 'migrations')
    for (const name of (await fs.readdir(migrations)).sort()) {
      if (name.endsWith('.sql')) await db.exec(await fs.readFile(path.join(migrations, name), 'utf8'))
    }
    const seed = await fs.readFile(path.join(base, 'seed.sql'), 'utf8')
    await db.exec(seed)
    await db.exec(seed)
    const counts = (await db.query(`select
      (select count(*)::integer from auth.users where encrypted_password like '$2%') as users,
      (select count(*)::integer from auth.identities) as identities,
      (select count(*)::integer from public.weekly_plans where status='active') as plans
    `)).rows[0]
    if (counts.users !== 2 || counts.identities !== 2 || counts.plans !== 2) throw Error('Synthetic seed was not repeatable')
    await db.exec(await fs.readFile(path.join(__dirname, 'isolation.sql'), 'utf8'))
    console.log('PASS: schema and policies, two synthetic roles, append retry, plan activation and private export object rules.')
    console.log((await db.query('select version()')).rows[0].version)
  } finally {
    await db.close()
  }
}
main().catch((error) => { console.error(error); process.exitCode = 1 })
