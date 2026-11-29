-- ============================================================================
--  ClassCraft — database schema for Supabase (PostgreSQL)
--  Run this ONCE in: Supabase Dashboard → SQL Editor → New query → Run.
--  Safe to re-run: tables/policies are created only if missing / replaced.
-- ============================================================================

-- ─────────────────────────────── 1. TABLES ───────────────────────────────

create table if not exists public.institutions (
  id uuid not null default gen_random_uuid(),
  name text not null,
  code text not null,
  mode text not null,
  working_days text[] not null default array['Mon','Tue','Wed','Thu','Fri','Sat'],
  periods_per_day integer not null default 8,
  period_timings jsonb null default '[]'::jsonb,
  created_by uuid null,
  created_at timestamp with time zone null default now(),
  constraint institutions_pkey primary key (id),
  constraint institutions_code_key unique (code),
  constraint institutions_created_by_fkey foreign key (created_by) references auth.users (id),
  constraint institutions_mode_check check (mode = any (array['school','college']))
);

create table if not exists public.profiles (
  id uuid not null,
  institution_id uuid null,
  role text not null,
  full_name text null,
  email text not null,
  created_at timestamp with time zone null default now(),
  constraint profiles_pkey primary key (id),
  constraint profiles_id_fkey foreign key (id) references auth.users (id) on delete cascade,
  constraint profiles_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint profiles_role_check check (role = any (array['admin','faculty']))
);

create table if not exists public.rooms (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  name text not null,
  room_type text not null default 'classroom',
  capacity integer not null default 60,
  created_at timestamp with time zone null default now(),
  constraint rooms_pkey primary key (id),
  constraint rooms_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint rooms_room_type_check check (room_type = any (array['classroom','lab','hall','ground']))
);

create table if not exists public.student_groups (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  name text not null,
  code text not null,
  student_count integer not null default 50,
  homeroom_id uuid null,
  parent_group_id uuid null,
  constraint student_groups_pkey primary key (id),
  constraint student_groups_institution_id_code_key unique (institution_id, code),
  constraint student_groups_homeroom_id_fkey foreign key (homeroom_id) references public.rooms (id) on delete set null,
  constraint student_groups_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint student_groups_parent_group_id_fkey foreign key (parent_group_id) references public.student_groups (id) on delete cascade
);

create table if not exists public.subjects (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  name text not null,
  code text null,
  subject_type text not null default 'lecture',
  weekly_hours integer not null default 4,
  consecutive_slots integer not null default 1,
  color_hex text null default '#4f46e5',
  constraint subjects_pkey primary key (id),
  constraint subjects_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint subjects_subject_type_check check (subject_type = any (array['lecture','lab','tutorial','activity']))
);

create table if not exists public.faculty (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  user_id uuid null,
  name text not null,
  short_code text null,
  email text null,
  department text null,
  max_daily_periods integer not null default 5,
  -- ClassCraft stores blocked slots as: [{"day":"Mon","period":3}, ...]  (period is 1-based)
  unavailable_slots jsonb null default '[]'::jsonb,
  created_at timestamp with time zone null default now(),
  constraint faculty_pkey primary key (id),
  constraint faculty_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint faculty_user_id_fkey foreign key (user_id) references auth.users (id) on delete set null
);

create table if not exists public.course_allocations (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  group_id uuid not null,
  subject_id uuid not null,
  faculty_id uuid not null,
  preferred_room_type text null default 'classroom',
  constraint course_allocations_pkey primary key (id),
  constraint course_allocations_faculty_id_fkey foreign key (faculty_id) references public.faculty (id) on delete cascade,
  constraint course_allocations_group_id_fkey foreign key (group_id) references public.student_groups (id) on delete cascade,
  constraint course_allocations_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint course_allocations_subject_id_fkey foreign key (subject_id) references public.subjects (id) on delete cascade
);

create table if not exists public.timetable_entries (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  group_id uuid not null,
  subject_id uuid not null,
  faculty_id uuid not null,
  room_id uuid null,
  day_of_week text not null,
  period_index integer not null,
  is_locked boolean not null default false,
  created_at timestamp with time zone null default now(),
  constraint timetable_entries_pkey primary key (id),
  constraint timetable_entries_faculty_id_fkey foreign key (faculty_id) references public.faculty (id) on delete cascade,
  constraint timetable_entries_group_id_fkey foreign key (group_id) references public.student_groups (id) on delete cascade,
  constraint timetable_entries_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint timetable_entries_room_id_fkey foreign key (room_id) references public.rooms (id) on delete set null,
  constraint timetable_entries_subject_id_fkey foreign key (subject_id) references public.subjects (id) on delete cascade
);

create table if not exists public.substitutions (
  id uuid not null default gen_random_uuid(),
  institution_id uuid not null,
  entry_id uuid not null,
  date date not null,
  original_faculty_id uuid not null,
  substitute_faculty_id uuid not null,
  created_at timestamp with time zone null default now(),
  constraint substitutions_pkey primary key (id),
  constraint substitutions_entry_id_fkey foreign key (entry_id) references public.timetable_entries (id) on delete cascade,
  constraint substitutions_institution_id_fkey foreign key (institution_id) references public.institutions (id) on delete cascade,
  constraint substitutions_original_faculty_id_fkey foreign key (original_faculty_id) references public.faculty (id) on delete cascade,
  constraint substitutions_substitute_faculty_id_fkey foreign key (substitute_faculty_id) references public.faculty (id) on delete cascade,
  -- one proxy per class per day (prevents double-assigning)
  constraint substitutions_entry_date_key unique (entry_id, date)
);

-- ─────────────────────────────── 2. INDEXES ──────────────────────────────
create index if not exists idx_profiles_institution      on public.profiles (institution_id);
create index if not exists idx_rooms_institution         on public.rooms (institution_id);
create index if not exists idx_groups_institution        on public.student_groups (institution_id);
create index if not exists idx_subjects_institution      on public.subjects (institution_id);
create index if not exists idx_faculty_institution       on public.faculty (institution_id);
create index if not exists idx_faculty_email             on public.faculty (lower(email));
create index if not exists idx_alloc_institution         on public.course_allocations (institution_id);
create index if not exists idx_alloc_group               on public.course_allocations (group_id);
create index if not exists idx_entries_institution       on public.timetable_entries (institution_id);
create index if not exists idx_entries_group             on public.timetable_entries (group_id);
create index if not exists idx_entries_faculty           on public.timetable_entries (faculty_id);
create index if not exists idx_entries_room              on public.timetable_entries (room_id);
create index if not exists idx_subs_institution_date     on public.substitutions (institution_id, date);
create index if not exists idx_subs_substitute           on public.substitutions (substitute_faculty_id, date);

-- ─────────────────── 3. SECURITY HELPER FUNCTIONS ────────────────────────
-- SECURITY DEFINER lets policies look up the caller's institution without
-- recursive policy checks. They only ever read the CALLER's own rows.

create or replace function public.my_admin_institution()
returns uuid
language sql stable security definer set search_path = public
as $$
  select institution_id from public.profiles
  where id = auth.uid() and role = 'admin'
$$;

create or replace function public.my_faculty_institutions()
returns setof uuid
language sql stable security definer set search_path = public
as $$
  select institution_id from public.faculty
  where email is not null
    and lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- Login page pre-check: answers only yes/no, so the faculty list is never exposed.
create or replace function public.faculty_email_registered(p_email text)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.faculty
    where email is not null and lower(email) = lower(trim(p_email))
  )
$$;

grant execute on function public.faculty_email_registered(text) to anon, authenticated;
grant execute on function public.my_admin_institution()      to authenticated;
grant execute on function public.my_faculty_institutions()   to authenticated;

-- ─────────────────────── 4. ROW LEVEL SECURITY ───────────────────────────
alter table public.institutions       enable row level security;
alter table public.profiles           enable row level security;
alter table public.rooms              enable row level security;
alter table public.student_groups     enable row level security;
alter table public.subjects           enable row level security;
alter table public.faculty            enable row level security;
alter table public.course_allocations enable row level security;
alter table public.timetable_entries  enable row level security;
alter table public.substitutions      enable row level security;

-- ── profiles: users manage only their own row; nobody can self-promote ──
drop policy if exists profiles_select_own on public.profiles;
create policy profiles_select_own on public.profiles
  for select to authenticated using (id = auth.uid());

drop policy if exists profiles_insert_own on public.profiles;
create policy profiles_insert_own on public.profiles
  for insert to authenticated
  with check (
    id = auth.uid()
    and role = 'admin'
    and (institution_id is null
         or institution_id in (select i.id from public.institutions i where i.created_by = auth.uid()))
  );

drop policy if exists profiles_update_own on public.profiles;
create policy profiles_update_own on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (
    id = auth.uid()
    and role = 'admin'
    and (institution_id is null
         or institution_id in (select i.id from public.institutions i where i.created_by = auth.uid()))
  );

-- ── institutions ──
drop policy if exists inst_public_read on public.institutions;
create policy inst_public_read on public.institutions
  for select to anon, authenticated using (true);          -- needed for /t/<code>/<class> links

drop policy if exists inst_insert_own on public.institutions;
create policy inst_insert_own on public.institutions
  for insert to authenticated with check (created_by = auth.uid());

drop policy if exists inst_admin_update on public.institutions;
create policy inst_admin_update on public.institutions
  for update to authenticated
  using (id = public.my_admin_institution())
  with check (id = public.my_admin_institution());

drop policy if exists inst_admin_delete on public.institutions;
create policy inst_admin_delete on public.institutions
  for delete to authenticated
  using (id = public.my_admin_institution() or created_by = auth.uid());  -- creator may roll back a failed onboarding

-- ── tables whose data is public by design (powers the student page) ──
do $$
declare t text;
begin
  foreach t in array array['rooms','student_groups','subjects','course_allocations','timetable_entries','substitutions']
  loop
    execute format('drop policy if exists %I on public.%I', t || '_public_read', t);
    execute format('create policy %I on public.%I for select to anon, authenticated using (true)', t || '_public_read', t);

    execute format('drop policy if exists %I on public.%I', t || '_admin_write', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (institution_id = public.my_admin_institution())
         with check (institution_id = public.my_admin_institution())',
      t || '_admin_write', t);
  end loop;
end $$;

-- ── faculty: contains e-mails → NOT publicly readable ──
drop policy if exists faculty_anon_read on public.faculty;
create policy faculty_anon_read on public.faculty
  for select to anon using (true);                         -- limited to safe COLUMNS below

drop policy if exists faculty_member_read on public.faculty;
create policy faculty_member_read on public.faculty
  for select to authenticated
  using (
    institution_id = public.my_admin_institution()
    or institution_id in (select public.my_faculty_institutions())
  );

drop policy if exists faculty_admin_write on public.faculty;
create policy faculty_admin_write on public.faculty
  for all to authenticated
  using (institution_id = public.my_admin_institution())
  with check (institution_id = public.my_admin_institution());

-- Column-level privileges: signed-out visitors can see names/codes, never emails or availability.
revoke all on public.faculty from anon;
grant select (id, institution_id, name, short_code, department) on public.faculty to anon;

-- Hide who created an institution from signed-out visitors.
revoke all on public.institutions from anon;
grant select (id, name, code, mode, working_days, periods_per_day, period_timings) on public.institutions to anon;

-- Signed-out visitors may only READ the public tables above (no writes ever).
revoke insert, update, delete, truncate on public.rooms, public.student_groups, public.subjects,
  public.course_allocations, public.timetable_entries, public.substitutions, public.profiles from anon;
revoke all on public.profiles from anon;
