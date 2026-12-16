-- ============================================================================
-- @BolehBoss (appTracker) — Supabase PostgreSQL Schema
-- Offline-First Delta Sync + Row Level Security (RLS) + Realtime
-- Jalankan keseluruhan skrip ini di Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

-- 0. Users (Profil & Tier Langganan: free | premium | dll.)
create table if not exists public.users (
  id uuid primary key references auth.users(id) on delete cascade,
  email text null,
  full_name text null,
  avatar_url text null,
  paid text not null default 'free',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.users
  add column if not exists paid text not null default 'free';
create index if not exists idx_users_paid on public.users(paid);

alter table public.users enable row level security;
drop policy if exists "Users manage own users" on public.users;
drop policy if exists "Authenticated users can lookup users" on public.users;
create policy "Authenticated users can lookup users" on public.users
  for select using (auth.role() = 'authenticated');
drop policy if exists "Users insert own profile" on public.users;
create policy "Users insert own profile" on public.users
  for insert with check (auth.uid() = id);
drop policy if exists "Users update own profile" on public.users;
create policy "Users update own profile" on public.users
  for update using (auth.uid() = id) with check (auth.uid() = id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.users (id, email, full_name, avatar_url, paid)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', new.raw_user_meta_data->>'name'),
    coalesce(new.raw_user_meta_data->>'avatar_url', new.raw_user_meta_data->>'picture'),
    'free'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- Backfill existing auth.users into public.users
insert into public.users (id, email, full_name, avatar_url, paid)
select
  id,
  email,
  coalesce(raw_user_meta_data->>'full_name', raw_user_meta_data->>'name'),
  coalesce(raw_user_meta_data->>'avatar_url', raw_user_meta_data->>'picture'),
  'free'
from auth.users
on conflict (id) do nothing;

-- 1. Task Folders
create table if not exists public.task_folders (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  parent_id text null,
  name text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_task_folders_user_updated on public.task_folders(user_id, updated_at);

-- 2. Tasks
create table if not exists public.tasks (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  folder_id text null,
  title text not null,
  description text null,
  recurrence_type text not null default 'once',
  days_of_week jsonb not null default '[]'::jsonb,
  start_time text null,
  end_time text null,
  remind_before_mins integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_tasks_user_updated on public.tasks(user_id, updated_at);

-- 3. Task Completions
create table if not exists public.task_completions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  task_id text not null,
  scheduled_date text not null,
  status text not null default 'completed',
  completed_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_task_completions_user_updated on public.task_completions(user_id, updated_at);

-- 4. Subscriptions (Komitmen)
create table if not exists public.subscriptions (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  series_id text null,
  service_name text not null,
  amount double precision not null,
  currency text not null default 'MYR',
  billing_cycle text not null default 'monthly',
  next_billing_date text null,
  start_date text null,
  end_date text null,
  alert_days_before jsonb not null default '[7,3,1]'::jsonb,
  payment_method text null,
  status text not null default 'active',
  paid_cycles jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_subscriptions_user_updated on public.subscriptions(user_id, updated_at);

-- 5. Expenses (Perbelanjaan)
create table if not exists public.expenses (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  item_name text not null,
  amount double precision not null,
  currency text not null default 'MYR',
  category text not null default 'Lain-lain',
  expense_date text not null,
  is_paid boolean not null default true,
  due_date text null,
  due_time text null,
  receipt_uri text null,
  receipt_name text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_expenses_user_updated on public.expenses(user_id, updated_at);

-- 6. Incomes (Pendapatan)
create table if not exists public.incomes (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  source_name text not null,
  amount double precision not null,
  currency text not null default 'MYR',
  category text not null default 'Gaji',
  income_date text not null,
  notes text null,
  receipt_uri text null,
  receipt_name text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_incomes_user_updated on public.incomes(user_id, updated_at);

-- 7. Debts (Hutang)
create table if not exists public.debts (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  debt_type text not null default 'taken',
  person_name text not null,
  title text null,
  amount double precision not null,
  paid_amount double precision not null default 0,
  currency text not null default 'MYR',
  debt_date text not null,
  due_date text null,
  is_settled boolean not null default false,
  notes text null,
  receipt_uri text null,
  receipt_name text null,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_debts_user_updated on public.debts(user_id, updated_at);

-- 8. Diary Entries (Diari)
create table if not exists public.diary_entries (
  id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  entry_date text not null,
  title text not null default '',
  content text not null default '',
  mood text null,
  tags jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_diary_entries_user_updated on public.diary_entries(user_id, updated_at);

-- ============================================================================
-- Row Level Security (RLS): setiap pengguna hanya boleh akses data sendiri
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'task_folders',
    'tasks',
    'task_completions',
    'subscriptions',
    'expenses',
    'incomes',
    'debts',
    'diary_entries'
  ] loop
    execute format('alter table public.%I enable row level security;', tbl);
    execute format('drop policy if exists "Users manage own %I" on public.%I;', tbl, tbl);
    execute format(
      'create policy "Users manage own %I" on public.%I for all using (auth.uid() = user_id) with check (auth.uid() = user_id);',
      tbl,
      tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 9. Friends & Module Sharing Permissions (Stalking Read-Only)
-- ============================================================================
create table if not exists public.friendships (
  id text primary key,
  requester_id uuid not null references public.users(id) on delete cascade,
  addressee_id uuid not null references public.users(id) on delete cascade,
  status text not null default 'pending', -- 'pending' | 'accepted' | 'declined'
  requester_shares jsonb not null default '{"tasks":false,"finance":false,"notes":false}'::jsonb,
  addressee_shares jsonb not null default '{"tasks":false,"finance":false,"notes":false}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint friendships_no_self check (requester_id <> addressee_id)
);
create unique index if not exists idx_friendships_pair
  on public.friendships (least(requester_id, addressee_id), greatest(requester_id, addressee_id));

alter table public.friendships enable row level security;
drop policy if exists "Users manage own friendships" on public.friendships;
create policy "Users manage own friendships" on public.friendships
  for all
  using (auth.uid() = requester_id or auth.uid() = addressee_id)
  with check (auth.uid() = requester_id or auth.uid() = addressee_id);

-- Helper function: checks if current user is an accepted friend allowed to view a module
create or replace function public.can_view_friend_module(target_user_id uuid, module_name text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1
    from public.friendships f
    where f.status = 'accepted'
      and (
        (f.requester_id = auth.uid() and f.addressee_id = target_user_id and coalesce((f.addressee_shares->>module_name)::boolean, false) = true)
        or
        (f.addressee_id = auth.uid() and f.requester_id = target_user_id and coalesce((f.requester_shares->>module_name)::boolean, false) = true)
      )
  );
$$;

-- Read-only SELECT policies for accepted friends (never INSERT/UPDATE/DELETE)
drop policy if exists "Friends read tasks" on public.tasks;
create policy "Friends read tasks" on public.tasks
  for select using (public.can_view_friend_module(user_id, 'tasks'));

drop policy if exists "Friends read task_folders" on public.task_folders;
create policy "Friends read task_folders" on public.task_folders
  for select using (public.can_view_friend_module(user_id, 'tasks'));

drop policy if exists "Friends read subscriptions" on public.subscriptions;
create policy "Friends read subscriptions" on public.subscriptions
  for select using (public.can_view_friend_module(user_id, 'finance'));

drop policy if exists "Friends read expenses" on public.expenses;
create policy "Friends read expenses" on public.expenses
  for select using (public.can_view_friend_module(user_id, 'finance'));

drop policy if exists "Friends read incomes" on public.incomes;
create policy "Friends read incomes" on public.incomes
  for select using (public.can_view_friend_module(user_id, 'finance'));

drop policy if exists "Friends read debts" on public.debts;
create policy "Friends read debts" on public.debts
  for select using (public.can_view_friend_module(user_id, 'finance'));

drop policy if exists "Friends read diary_entries" on public.diary_entries;
create policy "Friends read diary_entries" on public.diary_entries
  for select using (public.can_view_friend_module(user_id, 'notes'));

-- ============================================================================
-- 10. Collaborative Shared Spaces (Tasks, Finance, Notes bersama-sama hingga 5 orang)
-- ============================================================================
create table if not exists public.shared_spaces (
  id text primary key,
  name text not null,
  owner_id uuid not null references public.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.shared_space_members (
  id text primary key,
  space_id text not null references public.shared_spaces(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  role text not null default 'member', -- 'owner' | 'member'
  joined_at timestamptz not null default now(),
  unique (space_id, user_id)
);

create or replace function public.enforce_shared_space_max_5()
returns trigger
language plpgsql
as $$
begin
  if (select count(*) from public.shared_space_members where space_id = new.space_id) >= 5 then
    raise exception 'Maximum 5 members allowed per shared space.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_shared_space_max_5 on public.shared_space_members;
create trigger trg_shared_space_max_5
  before insert on public.shared_space_members
  for each row execute procedure public.enforce_shared_space_max_5();

create table if not exists public.shared_space_items (
  id text primary key,
  space_id text not null references public.shared_spaces(id) on delete cascade,
  item_type text not null, -- 'task' | 'finance' | 'note'
  title text not null,
  content text null,
  amount double precision null,
  finance_kind text null, -- 'expense' | 'income'
  category text null,
  item_date text null,
  is_done boolean not null default false,
  created_by uuid not null references public.users(id) on delete cascade,
  created_by_name text null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz null
);
create index if not exists idx_shared_space_items_space on public.shared_space_items(space_id, item_type, updated_at);

create or replace function public.is_shared_space_member(target_space_id text)
returns boolean
language sql
stable
security definer set search_path = public
as $$
  select exists (
    select 1 from public.shared_space_members
    where space_id = target_space_id and user_id = auth.uid()
  );
$$;

alter table public.shared_spaces enable row level security;
drop policy if exists "Members read shared_spaces" on public.shared_spaces;
create policy "Members read shared_spaces" on public.shared_spaces
  for select using (owner_id = auth.uid() or public.is_shared_space_member(id));
drop policy if exists "Owners manage shared_spaces" on public.shared_spaces;
create policy "Owners manage shared_spaces" on public.shared_spaces
  for all using (owner_id = auth.uid()) with check (owner_id = auth.uid());

alter table public.shared_space_members enable row level security;
drop policy if exists "Members read space_members" on public.shared_space_members;
create policy "Members read space_members" on public.shared_space_members
  for select using (public.is_shared_space_member(space_id));
drop policy if exists "Owners manage space_members" on public.shared_space_members;
create policy "Owners manage space_members" on public.shared_space_members
  for insert with check (
    exists (select 1 from public.shared_spaces s where s.id = space_id and s.owner_id = auth.uid())
    or user_id = auth.uid()
  );
drop policy if exists "Members leave or owner removes" on public.shared_space_members;
create policy "Members leave or owner removes" on public.shared_space_members
  for delete using (
    user_id = auth.uid()
    or exists (select 1 from public.shared_spaces s where s.id = space_id and s.owner_id = auth.uid())
  );

alter table public.shared_space_items enable row level security;
drop policy if exists "Members collaborate on shared_space_items" on public.shared_space_items;
create policy "Members collaborate on shared_space_items" on public.shared_space_items
  for all
  using (public.is_shared_space_member(space_id))
  with check (public.is_shared_space_member(space_id));

-- ============================================================================
-- Enable Supabase Realtime (WebSocket live sync merentas peranti)
-- ============================================================================
do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'task_folders',
    'tasks',
    'task_completions',
    'subscriptions',
    'expenses',
    'incomes',
    'debts',
    'diary_entries',
    'users',
    'friendships',
    'shared_spaces',
    'shared_space_members',
    'shared_space_items'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;

-- Explicit table grants for authenticated users (RLS still enforces row-level access)
grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on
  public.users,
  public.task_folders,
  public.tasks,
  public.task_completions,
  public.subscriptions,
  public.expenses,
  public.incomes,
  public.debts,
  public.diary_entries,
  public.friendships,
  public.shared_spaces,
  public.shared_space_members,
  public.shared_space_items
to authenticated;

-- Refresh PostgREST schema cache immediately
notify pgrst, 'reload schema';
