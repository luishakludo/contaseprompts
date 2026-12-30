-- Tabelas proprias das referencias (perfis e categorias), com protecao contra apagar.
-- Cole tudo no SQL Editor do Supabase e rode. Pode rodar de novo sem problema.

-- 1) Tabelas ---------------------------------------------------------------

create table if not exists public.reference_categories (
  id text primary key,
  data jsonb not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reference_categories_data_ok check (jsonb_typeof(data) = 'object' and data->>'id' = id)
);

create table if not exists public.reference_profiles (
  id text primary key,
  data jsonb not null,
  deleted boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reference_profiles_data_ok check (jsonb_typeof(data) = 'object' and data->>'id' = id)
);

-- Historico: guarda a versao anterior de toda linha que for alterada ou "apagada".
create table if not exists public.reference_history (
  id bigserial primary key,
  source text not null,
  row_id text not null,
  data jsonb not null,
  saved_at timestamptz not null default now()
);

create index if not exists reference_history_row_idx on public.reference_history (source, row_id, saved_at desc);

-- 2) Gatilhos --------------------------------------------------------------

create or replace function public.reference_before_write()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.deleted := coalesce(new.data->>'deleted' = 'true', false);
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    if old.data is distinct from new.data then
      insert into public.reference_history (source, row_id, data) values (tg_table_name, old.id, old.data);
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.reference_block_delete()
returns trigger
language plpgsql
as $$
begin
  if current_user in ('anon', 'authenticated') then
    raise exception 'Apagar referencias e bloqueado. Para excluir, o site marca a linha como deleted.';
  end if;
  return old;
end;
$$;

drop trigger if exists reference_profiles_before_write on public.reference_profiles;
create trigger reference_profiles_before_write
  before insert or update on public.reference_profiles
  for each row execute function public.reference_before_write();

drop trigger if exists reference_categories_before_write on public.reference_categories;
create trigger reference_categories_before_write
  before insert or update on public.reference_categories
  for each row execute function public.reference_before_write();

drop trigger if exists reference_profiles_block_delete on public.reference_profiles;
create trigger reference_profiles_block_delete
  before delete on public.reference_profiles
  for each row execute function public.reference_block_delete();

drop trigger if exists reference_categories_block_delete on public.reference_categories;
create trigger reference_categories_block_delete
  before delete on public.reference_categories
  for each row execute function public.reference_block_delete();

-- 3) Permissoes: o site pode ler, inserir e alterar. Nunca apagar. ---------

alter table public.reference_profiles enable row level security;
alter table public.reference_categories enable row level security;
alter table public.reference_history enable row level security;

revoke all on table public.reference_profiles from anon, authenticated;
revoke all on table public.reference_categories from anon, authenticated;
revoke all on table public.reference_history from anon, authenticated;
grant select, insert, update on table public.reference_profiles to anon, authenticated;
grant select, insert, update on table public.reference_categories to anon, authenticated;

drop policy if exists reference_profiles_select on public.reference_profiles;
drop policy if exists reference_profiles_insert on public.reference_profiles;
drop policy if exists reference_profiles_update on public.reference_profiles;
create policy reference_profiles_select on public.reference_profiles for select to anon, authenticated using (true);
create policy reference_profiles_insert on public.reference_profiles for insert to anon, authenticated with check (true);
create policy reference_profiles_update on public.reference_profiles for update to anon, authenticated using (true) with check (true);

drop policy if exists reference_categories_select on public.reference_categories;
drop policy if exists reference_categories_insert on public.reference_categories;
drop policy if exists reference_categories_update on public.reference_categories;
create policy reference_categories_select on public.reference_categories for select to anon, authenticated using (true);
create policy reference_categories_insert on public.reference_categories for insert to anon, authenticated with check (true);
create policy reference_categories_update on public.reference_categories for update to anon, authenticated using (true) with check (true);

-- 4) Copia o que ja existe hoje no app_state (nao apaga nada de la) --------

insert into public.reference_categories (id, data)
select data->>'id', data
from public.app_state
where id like 'refcat:%' and jsonb_typeof(data) = 'object' and data ? 'id'
on conflict (id) do nothing;

insert into public.reference_profiles (id, data)
select data->>'id', data
from public.app_state
where id like 'ref:%' and jsonb_typeof(data) = 'object' and data ? 'id'
on conflict (id) do nothing;

insert into public.reference_categories (id, data)
select item->>'id', item
from public.app_state s, jsonb_array_elements(case when jsonb_typeof(s.data->'referenceCategories') = 'array' then s.data->'referenceCategories' else '[]'::jsonb end) item
where s.id = 'main' and item ? 'id'
on conflict (id) do nothing;

insert into public.reference_profiles (id, data)
select item->>'id', item
from public.app_state s, jsonb_array_elements(case when jsonb_typeof(s.data->'references') = 'array' then s.data->'references' else '[]'::jsonb end) item
where s.id = 'main' and item ? 'id'
on conflict (id) do nothing;

-- 5) Como recuperar (rode so quando precisar) ------------------------------
-- Ver o que foi apagado:
--   select id, data, updated_at from public.reference_profiles where deleted order by updated_at desc;
-- Restaurar um perfil apagado:
--   update public.reference_profiles set data = data - 'deleted' - 'deletedAt' where id = 'COLE_O_ID_AQUI';
-- Restaurar todos os apagados:
--   update public.reference_profiles set data = data - 'deleted' - 'deletedAt' where deleted;
--   update public.reference_categories set data = data - 'deleted' - 'deletedAt' where deleted;
-- Ver historico de versoes anteriores:
--   select source, row_id, data, saved_at from public.reference_history order by saved_at desc limit 100;
