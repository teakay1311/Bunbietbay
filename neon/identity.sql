create schema if not exists bunbietbay_private;
revoke all on schema bunbietbay_private from public;

create table if not exists bunbietbay_private.account_links (
  auth_id uuid primary key references neon_auth."user" (id) on delete cascade,
  app_user_id uuid not null unique
);

create or replace function bunbietbay_private.verified_email()
returns text
language sql stable security definer
set search_path = ''
as $identity$
  select lower(u.email) from neon_auth."user" u
  where u.id = auth.uid() and u."emailVerified"
    and (not coalesce(u.banned, false) or u."banExpires" <= statement_timestamp());
$identity$;

create or replace function bunbietbay_private.user_id()
returns uuid
language plpgsql stable security definer
set search_path = ''
as $identity$
declare
  request_auth_id uuid := auth.uid();
  verified_email text := bunbietbay_private.verified_email();
  linked_user uuid;
begin
  if request_auth_id is null or verified_email is null then return null; end if;

  select l.app_user_id into linked_user
  from bunbietbay_private.account_links l where l.auth_id = request_auth_id;
  if linked_user is not null then
    -- A migrated account sets its first Neon password through email recovery.
    if not exists (
      select 1 from neon_auth.account a
      where a."userId" = request_auth_id and a."providerId" = 'credential' and a.password is not null
    ) then return null; end if;
    return linked_user;
  end if;

  -- A newly verified login never takes over an existing application identity by email.
  if exists (select 1 from public.profiles p where lower(p.email) = verified_email and p.id <> request_auth_id) then
    return null;
  end if;
  return request_auth_id;
end;
$identity$;

create or replace function bunbietbay_private.user_email()
returns text
language sql stable security definer
set search_path = ''
as $identity$
  select bunbietbay_private.verified_email()
  where bunbietbay_private.user_id() is not null;
$identity$;

create or replace function public.get_my_app_identity()
returns table (id uuid, email text)
language sql stable
set search_path = ''
as $identity$
  select bunbietbay_private.user_id(), bunbietbay_private.user_email()
  where bunbietbay_private.user_id() is not null;
$identity$;

revoke all on all functions in schema bunbietbay_private from public;
grant usage on schema bunbietbay_private to authenticated;
grant execute on function bunbietbay_private.user_id(), bunbietbay_private.user_email() to authenticated;
