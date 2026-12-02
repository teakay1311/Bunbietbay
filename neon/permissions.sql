alter table bunbietbay_private.account_links
  add constraint account_links_profile_fkey
  foreign key (app_user_id) references public.profiles (id) on delete cascade;

revoke all on all tables in schema public from public, anonymous;
grant usage on schema public to authenticated, anonymous;
grant select, insert, update, delete on all tables in schema public to authenticated;

revoke execute on all functions in schema public from public, anonymous;
grant execute on function public.get_my_app_identity(),
  public.is_trip_member(uuid), public.is_trip_editor(uuid), public.is_trip_manager(uuid), public.is_trip_owner(uuid),
  public.has_shared_trip(uuid), public.is_notebook_member(uuid), public.is_notebook_editor(uuid),
  public.is_notebook_manager(uuid), public.has_shared_notebook(uuid),
  public.accept_trip_invitation(uuid), public.accept_notebook_invitation(uuid),
  public.transfer_notebook_ownership(uuid), public.add_library_place_to_trip(uuid, uuid, boolean, date, text),
  public.update_own_assigned_task_status(uuid, text)
to authenticated;
grant execute on function public.get_public_trip_share(text) to anonymous, authenticated;
