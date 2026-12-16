-- Limit the exposed RPC to the caller's privileges. Only the private helper
-- may read the secret digest. Never expose lumina_private via the Data API.
create function lumina_private.request_owner()
returns text language plpgsql stable security definer set search_path = '' as $$
declare
  headers jsonb := current_setting('request.headers', true)::jsonb;
  secret text := headers ->> 'x-lumina-sync';
  owner_key text := headers ->> 'x-lumina-owner';
begin
  if secret is null or owner_key is null or not exists (
    select 1 from lumina_private.config
    where secret_sha256 = encode(sha256(convert_to(secret, 'UTF8')), 'hex')
  ) then
    raise insufficient_privilege using message = 'Access denied';
  end if;
  return owner_key;
end;
$$;
revoke all on function lumina_private.request_owner() from public, authenticated;
grant usage on schema lumina_private to anon;
grant execute on function lumina_private.request_owner() to anon;
grant select, insert, update on lumina_private.libraries to anon;

create policy server_library on lumina_private.libraries for all to anon
  using (owner_id = (select lumina_private.request_owner()))
  with check (owner_id = (select lumina_private.request_owner()));

create or replace function public.lumina_sync(p_owner text, p_revision bigint, p_library jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  result jsonb;
begin
  if p_owner is distinct from lumina_private.request_owner() then
    raise insufficient_privilege using message = 'Access denied';
  end if;

  if p_library is not null then
    if p_revision = 0 then
      insert into lumina_private.libraries(owner_id, revision, library)
      values (p_owner, 1, p_library) on conflict do nothing;
    else
      update lumina_private.libraries
      set library = p_library, revision = revision + 1, updated_at = now()
      where owner_id = p_owner and revision = p_revision;
    end if;
    if found then
      return jsonb_build_object('revision', p_revision + 1, 'saved', true);
    end if;
    return jsonb_build_object('conflict', true);
  end if;

  select jsonb_build_object('revision', revision, 'library',
    case when revision <> p_revision then library end)
  into result from lumina_private.libraries where owner_id = p_owner;
  return coalesce(result, '{"revision":0,"library":null}'::jsonb);
end;
$$;

revoke all on function public.lumina_sync(text, bigint, jsonb) from public, authenticated;
grant execute on function public.lumina_sync(text, bigint, jsonb) to anon;
