-- VCT Draft Manager: shared league tables, rules and realtime.
-- Paste this whole file into Supabase > SQL Editor > New query, then click Run. Safe to run again.

create table if not exists public.league (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.managers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null default '',
  avatar text not null default ''
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

-- Is the signed-in player a commissioner?
create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- The first player to log in becomes the commissioner (log in yourself first!).
create or replace function public.claim_admin() returns boolean
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then return false; end if;
  if not exists (select 1 from public.admins) then
    insert into public.admins(user_id) values (auth.uid());
  end if;
  return exists (select 1 from public.admins where user_id = auth.uid());
end $$;

alter table public.league   enable row level security;
alter table public.managers enable row level security;
alter table public.profiles enable row level security;
alter table public.admins   enable row level security;

drop policy if exists "league readable"   on public.league;
drop policy if exists "league admin write" on public.league;
create policy "league readable"    on public.league for select using (true);
create policy "league admin write" on public.league for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

drop policy if exists "managers readable"   on public.managers;
drop policy if exists "managers own insert" on public.managers;
drop policy if exists "managers own update" on public.managers;
drop policy if exists "managers delete"     on public.managers;
create policy "managers readable"   on public.managers for select using (true);
create policy "managers own insert" on public.managers for insert to authenticated with check (user_id = auth.uid());
create policy "managers own update" on public.managers for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "managers delete"     on public.managers for delete to authenticated using (user_id = auth.uid() or public.is_admin());

drop policy if exists "profiles readable"   on public.profiles;
drop policy if exists "profiles own insert" on public.profiles;
drop policy if exists "profiles own update" on public.profiles;
create policy "profiles readable"   on public.profiles for select using (true);
create policy "profiles own insert" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles own update" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists "admins readable" on public.admins;
create policy "admins readable" on public.admins for select to authenticated using (true);

-- Live updates when the commissioner plays a match day or someone claims a team.
do $$ begin
  begin alter publication supabase_realtime add table public.league;   exception when duplicate_object then null; end;
  begin alter publication supabase_realtime add table public.managers; exception when duplicate_object then null; end;
end $$;

-- Table and function permissions for the site's logged-in players (anon = visitors who haven't logged in).
grant usage on schema public to anon, authenticated;
grant select on public.league, public.managers, public.profiles to anon, authenticated;
grant select on public.admins to authenticated;
grant insert, update, delete on public.league, public.managers, public.profiles to authenticated;
grant execute on function public.is_admin() to anon, authenticated;
grant execute on function public.claim_admin() to authenticated;

-- Admin panel: admins can add and remove other admins (but not themselves, so the site always keeps one).
drop policy if exists "admins add" on public.admins;
drop policy if exists "admins remove" on public.admins;
create policy "admins add"    on public.admins for insert to authenticated with check (public.is_admin());
create policy "admins remove" on public.admins for delete to authenticated using (public.is_admin() and user_id <> auth.uid());
grant insert, delete on public.admins to authenticated;

-- Base rosters: the starting rosters for every new game, edited by admins in the admin panel.
create table if not exists public.base_roster (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);
alter table public.base_roster enable row level security;
drop policy if exists "base readable"    on public.base_roster;
drop policy if exists "base admin write" on public.base_roster;
create policy "base readable"    on public.base_roster for select using (true);
create policy "base admin write" on public.base_roster for all to authenticated using (public.is_admin()) with check (public.is_admin());
grant select on public.base_roster to anon, authenticated;
grant insert, update, delete on public.base_roster to authenticated;
