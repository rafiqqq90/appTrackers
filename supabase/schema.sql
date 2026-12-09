-- ============================================================================
-- @BolehBoss (appTracker) — Supabase PostgreSQL Schema
-- Offline-First Delta Sync + Row Level Security (RLS) + Realtime
-- Jalankan keseluruhan skrip ini di Supabase Dashboard -> SQL Editor -> Run
-- ============================================================================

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
    'diary_entries'
  ] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I;', tbl);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
