import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

// Keep the source JSON untouched so large PostgreSQL numerics retain their precision.
const snapshot = readFileSync(0, 'utf8');
const delimiter = `$snapshot_${randomUUID().replaceAll('-', '')}$`;
const tables = [
  'profiles', 'notebooks', 'notebook_memberships', 'notebook_places',
  'trips', 'trip_memberships', 'notebook_invitations', 'trip_invitations',
  'saved_places', 'activities', 'expenses', 'packing_items', 'photos',
  'user_preferences', 'trip_settings', 'trip_collaboration_settings',
  'trip_activity_logs', 'trip_tasks', 'trip_polls', 'trip_poll_options',
  'trip_poll_votes', 'trip_comments', 'trip_notifications', 'trip_public_shares',
  'trip_notification_preferences',
];

// Disable insert-time side effects and checks that depend on the current time or
// current membership. Foreign keys and structural constraints stay enabled.
const triggers = [
  ['trips', 'trips_create_collaboration_settings'],
  ['trip_tasks', 'trip_tasks_notify'],
  ['trip_tasks', 'trip_tasks_validate_links'],
  ['trip_comments', 'trip_comments_notify'],
  ['trip_comments', 'trip_comments_validate'],
  ['trip_poll_votes', 'trip_poll_votes_validate'],
];

process.stdout.write(`
do $import_bunbietbay$
declare
  snapshot jsonb := ${delimiter}${snapshot}${delimiter};
  source_tables jsonb := snapshot -> 'tables';
  expected text[] := array[${tables.map((table) => `'${table}'`).join(', ')}];
  table_name text;
begin
  perform set_config('TimeZone', 'UTC', true);
  if snapshot ->> 'project' is distinct from 'pubpnhrolvymzlpvcmwz'
    or jsonb_typeof(source_tables) is distinct from 'object'
    or (source_tables -> 'app_snapshots') is distinct from '[]'::jsonb
    or (select count(*) from jsonb_object_keys(source_tables)) <> cardinality(expected) + 1
  then
    raise exception 'Unexpected source snapshot';
  end if;

  foreach table_name in array expected loop
    if jsonb_typeof(source_tables -> table_name) is distinct from 'array' then
      raise exception 'Missing source table: %', table_name;
    end if;
    execute format('lock table public.%I in access exclusive mode', table_name);
  end loop;

  ${triggers.map(([table, trigger]) => `alter table public.${table} disable trigger ${trigger};`).join('\n  ')}

  ${tables.map((table) => `
  if (select count(*) from public.${table}) = 0 then
    insert into public.${table}
      select * from jsonb_populate_recordset(null::public.${table}, source_tables -> '${table}');
  end if;
  if exists (
    (select to_jsonb(entry) from public.${table} as entry
     except all select value from jsonb_array_elements(source_tables -> '${table}'))
    union all
    (select value from jsonb_array_elements(source_tables -> '${table}')
     except all select to_jsonb(entry) from public.${table} as entry)
  ) then
    raise exception 'Source data differs in ${table}';
  end if;`).join('\n')}

  ${triggers.map(([table, trigger]) => `alter table public.${table} enable trigger ${trigger};`).join('\n  ')}
end;
$import_bunbietbay$;
`);
