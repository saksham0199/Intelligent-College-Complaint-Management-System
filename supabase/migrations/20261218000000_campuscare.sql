create extension if not exists "pgcrypto";

create type public.campus_role as enum ('student','admin');
create type public.complaint_status as enum ('Pending','In Review','Assigned','In Progress','Resolved','Rejected');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  student_id text unique,
  department text,
  academic_year text,
  role campus_role not null default 'student',
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  email text
);

create table public.complaints (
  id uuid primary key default gen_random_uuid(),
  tracking_id text not null unique,
  student_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  description text not null,
  category text not null,
  department text,
  location text,
  priority text not null default 'Medium',
  is_anonymous boolean not null default false,
  status complaint_status not null default 'Pending',
  assigned_officer text,
  attachment_name text,
  resolution_notes text,
  rejection_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz
);

create table public.complaint_updates (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null references public.complaints(id) on delete cascade,
  status complaint_status,
  comment text,
  actor_id uuid references public.profiles(id),
  created_at timestamptz not null default now()
);

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  complaint_id uuid references public.complaints(id) on delete cascade,
  title text not null,
  message text not null,
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  complaint_id uuid not null unique references public.complaints(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  comments text,
  created_at timestamptz not null default now()
);

create table public.announcements (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  message text not null,
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;
alter table public.departments enable row level security;
alter table public.complaints enable row level security;
alter table public.complaint_updates enable row level security;
alter table public.notifications enable row level security;
alter table public.feedback enable row level security;
alter table public.announcements enable row level security;

create or replace function public.is_campus_admin()
returns boolean language sql stable security definer set search_path=public as $$
  select exists (select 1 from public.profiles p where p.id=auth.uid() and p.role='admin');
$$;

create policy "profiles_self" on public.profiles for select using (id=auth.uid() or public.is_campus_admin());
create policy "profiles_update_self" on public.profiles for update using (id=auth.uid());
create policy "departments_read" on public.departments for select using (auth.role()='authenticated');
create policy "complaints_student_read" on public.complaints for select using (student_id=auth.uid() or public.is_campus_admin());
create policy "complaints_student_insert" on public.complaints for insert with check (student_id=auth.uid());
create policy "complaints_admin_update" on public.complaints for update using (public.is_campus_admin());
create policy "updates_read" on public.complaint_updates for select using (
  exists (select 1 from public.complaints c where c.id=complaint_id and (c.student_id=auth.uid() or public.is_campus_admin()))
);
create policy "updates_admin_insert" on public.complaint_updates for insert with check (public.is_campus_admin());
create policy "notifications_own" on public.notifications for all using (user_id=auth.uid()) with check (user_id=auth.uid());
create policy "feedback_student" on public.feedback for all using (student_id=auth.uid()) with check (student_id=auth.uid());
create policy "announcements_read" on public.announcements for select using (auth.role()='authenticated');
