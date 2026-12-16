-- Install once. Only the server-side RPC may access the private tables.
create schema if not exists lumina_private;
revoke all on schema lumina_private from public, anon, authenticated;

create table lumina_private.config (
  singleton boolean primary key default true check (singleton),
  secret_sha256 text not null check (secret_sha256 ~ '^[0-9a-f]{64}$')
);
create table lumina_private.libraries (
  owner_id text primary key check (owner_id ~ '^[0-9a-f]{64}$'),
  revision bigint not null check (revision > 0),
  library jsonb not null check (jsonb_typeof(library) = 'object'),
  updated_at timestamptz not null default now()
);
alter table lumina_private.config enable row level security;
alter table lumina_private.libraries enable row level security;
revoke all on all tables in schema lumina_private from public, anon, authenticated;

-- p_library = null reads the current revision. Writes use compare-and-swap.
create function public.lumina_sync(p_owner text, p_revision bigint, p_library jsonb default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  secret text := current_setting('request.headers', true)::jsonb ->> 'x-lumina-sync';
  result jsonb;
begin
  if secret is null or not exists (
    select 1 from lumina_private.config
    where secret_sha256 = encode(sha256(convert_to(secret, 'UTF8')), 'hex')
  ) then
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
