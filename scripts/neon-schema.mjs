import { readFileSync } from 'node:fs';

const migrations = [
  'schema.sql',
  'add_trip_enhancements.sql',
  'add_trip_custom_categories.sql',
  'add_trip_entity_links.sql',
  'add_app_background_preferences.sql',
  'accept_invitation_function.sql',
  'fix_collaboration_integrity.sql',
];

const ported = migrations.map((file) => {
  let sql = readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8');
  if (file === 'schema.sql') {
    sql = sql
      .replace(/create or replace function public\.handle_new_user_profile\(\)[\s\S]*?\$handle_profile\$;/, '')
      .replace(/drop trigger if exists on_auth_user_created on auth\.users;[\s\S]*?execute procedure public\.handle_new_user_profile\(\);/, '')
      .replace('id uuid primary key references auth.users (id) on delete cascade,', 'id uuid primary key,')
      .replaceAll('references auth.users (id)', 'references public.profiles (id)');
  }
  if (sql.includes('auth.users')) throw new Error(`Unexpected auth.users reference in ${file}`);
  return sql
    .replaceAll('auth.uid()', 'bunbietbay_private.user_id()')
    .replaceAll("auth.jwt() ->> 'email'", 'bunbietbay_private.user_email()')
    .replace(/\bto anon, authenticated\b/gi, 'to anonymous, authenticated');
});

const identity = readFileSync(new URL('../neon/identity.sql', import.meta.url), 'utf8');
const permissions = readFileSync(new URL('../neon/permissions.sql', import.meta.url), 'utf8');

// The identity helpers reference profiles. Their SQL string bodies are resolved at call time.
process.stdout.write([identity, ...ported, permissions].join('\n\n'));
