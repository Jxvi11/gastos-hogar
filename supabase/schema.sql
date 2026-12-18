-- =====================================================================
--  NIDO · Base de datos para Supabase
--  Pega TODO este archivo en Supabase > SQL Editor > New query > Run.
--  Se puede ejecutar más de una vez: no borra datos.
-- =====================================================================

create schema if not exists private;

-- ---------- TABLAS ---------------------------------------------------

create table if not exists public.profiles (
  id         uuid primary key references auth.users (id) on delete cascade,
  name       text not null check (char_length(name) between 1 and 60),
  created_at timestamptz not null default now()
);

create table if not exists public.households (
  id         uuid primary key default gen_random_uuid(),
  name       text not null check (char_length(name) between 1 and 60),
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.household_members (
  household_id uuid not null references public.households (id) on delete cascade,
  user_id      uuid not null references public.profiles (id) on delete cascade,
  role         text not null default 'member' check (role in ('owner', 'member')),
  share        numeric(5,2) not null default 0 check (share between 0 and 100),
  joined_at    timestamptz not null default now(),
  primary key (household_id, user_id)
);
create index if not exists household_members_user_idx on public.household_members (user_id);

create table if not exists public.invites (
  code         text primary key,
  household_id uuid not null references public.households (id) on delete cascade,
  expires_at   timestamptz not null
);

create table if not exists public.categories (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  icon         text not null default '🏷️' check (char_length(icon) <= 16),
  kind         text not null check (kind in ('expense', 'income')),
  bucket       text check (bucket in ('needs', 'wants')),        -- regla 50/30/20
  tag          text check (tag in ('housing', 'subscriptions')), -- usado por el análisis
  budget       numeric(12,2) check (budget > 0),
  created_at   timestamptz not null default now(),
  unique (id, household_id)
);
create index if not exists categories_household_idx on public.categories (household_id);

create table if not exists public.recurring (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind         text not null check (kind in ('expense', 'income')),
  name         text not null check (char_length(name) between 1 and 120),
  amount       numeric(12,2) not null check (amount > 0),
  category_id  uuid,
  paid_by      uuid references public.profiles (id) on delete set null,
  shared       boolean not null default true,
  variable     boolean not null default false,   -- el importe cambia (luz, agua...)
  start_date   date not null,
  every_months int  not null default 1 check (every_months between 1 and 60),
  next_index   int  not null default 0 check (next_index >= 0),
  active       boolean not null default true,
  created_at   timestamptz not null default now(),
  unique (id, household_id),
  foreign key (category_id, household_id)
    references public.categories (id, household_id) on delete set null (category_id)
);
create index if not exists recurring_household_idx on public.recurring (household_id);

create table if not exists public.transactions (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  kind         text not null check (kind in ('expense', 'income')),
  amount       numeric(12,2) not null check (amount > 0),
  date         date not null,
  description  text not null default '' check (char_length(description) <= 120),
  notes        text not null default '' check (char_length(notes) <= 1000),
  category_id  uuid,
  paid_by      uuid references public.profiles (id) on delete set null,
  split        jsonb,                            -- {usuario: porcentaje}; null = personal
  receipts     jsonb not null default '[]'::jsonb, -- [{path, name, type}]
  estimated    boolean not null default false,
  recurring_id uuid,
  created_by   uuid default auth.uid() references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  foreign key (category_id, household_id)
    references public.categories (id, household_id) on delete set null (category_id),
  foreign key (recurring_id, household_id)
    references public.recurring (id, household_id) on delete set null (recurring_id),
  -- Evita duplicados si los dos abrís la app a la vez
  unique (recurring_id, date)
);
create index if not exists transactions_household_date_idx on public.transactions (household_id, date desc);
create index if not exists transactions_category_idx on public.transactions (category_id);

create table if not exists public.goals (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  name         text not null check (char_length(name) between 1 and 60),
  icon         text not null default '🎯' check (char_length(icon) <= 16),
  target       numeric(12,2) not null check (target > 0),
  target_date  date,
  is_emergency boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (id, household_id)
);
create index if not exists goals_household_idx on public.goals (household_id);

create table if not exists public.contributions (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  goal_id      uuid not null,
  amount       numeric(12,2) not null check (amount <> 0), -- negativo = retirada
  date         date not null,
  user_id      uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now(),
  foreign key (goal_id, household_id)
    references public.goals (id, household_id) on delete cascade
);
create index if not exists contributions_household_idx on public.contributions (household_id);

create table if not exists public.settlements (
  id           uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households (id) on delete cascade,
  from_user    uuid references public.profiles (id) on delete set null,
  to_user      uuid references public.profiles (id) on delete set null,
  amount       numeric(12,2) not null check (amount > 0),
  date         date not null,
  created_at   timestamptz not null default now()
);
create index if not exists settlements_household_idx on public.settlements (household_id);

-- ---------- FUNCIONES INTERNAS (no accesibles desde la API) ----------

create or replace function private.is_member(hid uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members
                 where household_id = hid and user_id = (select auth.uid()));
$$;

-- Igual, pero para la carpeta del ticket (texto), sin fallar si no es un uuid
create or replace function private.is_member_folder(folder text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members
                 where household_id::text = folder and user_id = (select auth.uid()));
$$;

create or replace function private.shares_household(other uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.household_members a
                 join public.household_members b using (household_id)
                 where a.user_id = (select auth.uid()) and b.user_id = other);
$$;

create or replace function private.equalize_shares(hid uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare n int; base numeric(5,2);
begin
  select count(*) into n from public.household_members where household_id = hid;
  if n = 0 then return; end if;
  base := trunc(100.0 / n, 2);
  update public.household_members set share = base where household_id = hid;
  update public.household_members set share = 100 - base * (n - 1)
   where household_id = hid and user_id = (
     select user_id from public.household_members
      where household_id = hid order by joined_at, user_id limit 1);
end $$;

create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, name)
  values (new.id, left(coalesce(nullif(trim(new.raw_user_meta_data ->> 'name'), ''),
                                nullif(split_part(new.email, '@', 1), ''), 'Usuario'), 60))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Perfiles para los usuarios que ya existieran antes de ejecutar este archivo
insert into public.profiles (id, name)
select id, left(coalesce(nullif(trim(raw_user_meta_data ->> 'name'), ''),
                         nullif(split_part(email, '@', 1), ''), 'Usuario'), 60)
from auth.users
on conflict (id) do nothing;

-- ---------- FUNCIONES QUE USA LA APLICACIÓN --------------------------

create or replace function public.create_household(p_name text, p_categories jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare hid uuid; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  insert into public.households (name, created_by) values (trim(p_name), uid) returning id into hid;
  insert into public.household_members (household_id, user_id, role, share) values (hid, uid, 'owner', 100);
  insert into public.categories (household_id, name, icon, kind, bucket, tag)
  select hid, c.name, c.icon, c.kind, c.bucket, c.tag
  from jsonb_to_recordset(p_categories) as c(name text, icon text, kind text, bucket text, tag text);
  return hid;
end $$;

create or replace function public.create_invite(p_household uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if not private.is_member(p_household) then raise exception 'No perteneces a este grupo'; end if;
  delete from public.invites where household_id = p_household or expires_at < now();
  c := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));
  insert into public.invites (code, household_id, expires_at)
  values (c, p_household, now() + interval '7 days');
  return c;
end $$;

create or replace function public.join_household(p_code text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare hid uuid; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Inicia sesión primero'; end if;
  select household_id into hid from public.invites
   where code = upper(trim(p_code)) and expires_at > now() for update;
  if hid is null then raise exception 'El código no es válido o ha caducado'; end if;
  if exists (select 1 from public.household_members where household_id = hid and user_id = uid) then
    return hid;
  end if;
  insert into public.household_members (household_id, user_id) values (hid, uid);
  delete from public.invites where household_id = hid;   -- un solo uso
  perform private.equalize_shares(hid);
  return hid;
end $$;

create or replace function public.set_shares(p_household uuid, p_shares jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member(p_household) then raise exception 'No perteneces a este grupo'; end if;
  if (select coalesce(sum(value::numeric), 0) from jsonb_each_text(p_shares)) <> 100 then
    raise exception 'El reparto debe sumar 100 %%';
  end if;
  update public.household_members m set share = (p_shares ->> m.user_id::text)::numeric
   where m.household_id = p_household;
end $$;

create or replace function public.remove_member(p_household uuid, p_user uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.household_members
                 where household_id = p_household and user_id = auth.uid()
                   and (role = 'owner' or user_id = p_user)) then
    raise exception 'No tienes permiso para hacer esto';
  end if;
  if (select count(*) from public.household_members where household_id = p_household) < 2 then
    raise exception 'Eres la única persona del grupo';
  end if;
  delete from public.household_members where household_id = p_household and user_id = p_user;
  if not exists (select 1 from public.household_members where household_id = p_household and role = 'owner') then
    update public.household_members set role = 'owner'
     where household_id = p_household and user_id = (
       select user_id from public.household_members
        where household_id = p_household order by joined_at, user_id limit 1);
  end if;
  perform private.equalize_shares(p_household);
end $$;

-- Crea los movimientos de los gastos e ingresos fijos que ya han vencido
create or replace function public.generate_recurring(p_household uuid, p_today date)
returns int language plpgsql security invoker set search_path = '' as $$
declare r record; d date; i int; made int := 0; sp jsonb; lim date := least(p_today, current_date + 1);
begin
  select jsonb_object_agg(user_id, share) into sp
    from public.household_members where household_id = p_household;
  for r in select * from public.recurring
            where household_id = p_household and active for update loop
    i := r.next_index;
    loop
      d := (r.start_date + make_interval(months => r.every_months * i))::date;
      exit when d > lim or made >= 500;
      insert into public.transactions
        (household_id, kind, amount, date, description, category_id, paid_by, split, estimated, recurring_id)
      values (p_household, r.kind, r.amount, d, r.name, r.category_id, r.paid_by,
              case when r.shared and r.kind = 'expense' then sp end, r.variable, r.id)
      on conflict (recurring_id, date) do nothing;
      i := i + 1; made := made + 1;
    end loop;
    if i <> r.next_index then
      update public.recurring set next_index = i where id = r.id;
    end if;
  end loop;
  return made;
end $$;

-- ---------- SEGURIDAD (Row Level Security) ---------------------------
-- La clave pública viaja en la web. Lo que protege los datos son estas reglas:
-- cada persona solo ve y modifica los grupos a los que pertenece.

alter table public.profiles          enable row level security;
alter table public.households        enable row level security;
alter table public.household_members enable row level security;
alter table public.invites           enable row level security; -- sin reglas: solo vía funciones
alter table public.categories        enable row level security;
alter table public.recurring         enable row level security;
alter table public.transactions      enable row level security;
alter table public.goals             enable row level security;
alter table public.contributions     enable row level security;
alter table public.settlements       enable row level security;

drop policy if exists "ver perfiles del grupo" on public.profiles;
create policy "ver perfiles del grupo" on public.profiles for select to authenticated
  using (id = (select auth.uid()) or private.shares_household(id));
drop policy if exists "editar mi perfil" on public.profiles;
create policy "editar mi perfil" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists "ver mis grupos" on public.households;
create policy "ver mis grupos" on public.households for select to authenticated
  using (private.is_member(id));
drop policy if exists "renombrar mi grupo" on public.households;
create policy "renombrar mi grupo" on public.households for update to authenticated
  using (private.is_member(id)) with check (private.is_member(id));

drop policy if exists "ver miembros" on public.household_members;
create policy "ver miembros" on public.household_members for select to authenticated
  using (private.is_member(household_id));

do $$
declare t text;
begin
  foreach t in array array['categories','recurring','transactions','goals','contributions','settlements'] loop
    execute format('drop policy if exists "datos del grupo" on public.%I', t);
    execute format('create policy "datos del grupo" on public.%I for all to authenticated
                    using (private.is_member(household_id)) with check (private.is_member(household_id))', t);
  end loop;
end $$;

-- ---------- PERMISOS -------------------------------------------------

revoke all on public.profiles, public.households, public.household_members, public.invites,
  public.categories, public.recurring, public.transactions, public.goals,
  public.contributions, public.settlements from anon, authenticated;

grant usage on schema public to authenticated;
grant select on public.profiles, public.households, public.household_members to authenticated;
grant update (name) on public.profiles, public.households to authenticated;
grant select, insert, update, delete on public.categories, public.recurring, public.transactions,
  public.goals, public.contributions, public.settlements to authenticated;

revoke all on all functions in schema private from public, anon, authenticated;
grant usage on schema private to authenticated;
grant execute on function private.is_member(uuid), private.is_member_folder(text),
  private.shares_household(uuid) to authenticated;

revoke all on function public.create_household(text, jsonb), public.create_invite(uuid),
  public.join_household(text), public.set_shares(uuid, jsonb), public.remove_member(uuid, uuid),
  public.generate_recurring(uuid, date) from public, anon;
grant execute on function public.create_household(text, jsonb), public.create_invite(uuid),
  public.join_household(text), public.set_shares(uuid, jsonb), public.remove_member(uuid, uuid),
  public.generate_recurring(uuid, date) to authenticated;

-- ---------- TICKETS (almacenamiento privado) -------------------------

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760,
        array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "nido ver tickets" on storage.objects;
create policy "nido ver tickets" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and private.is_member_folder((storage.foldername(name))[1]));
drop policy if exists "nido subir tickets" on storage.objects;
create policy "nido subir tickets" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and private.is_member_folder((storage.foldername(name))[1]));
drop policy if exists "nido borrar tickets" on storage.objects;
create policy "nido borrar tickets" on storage.objects for delete to authenticated
  using (bucket_id = 'receipts' and private.is_member_folder((storage.foldername(name))[1]));
