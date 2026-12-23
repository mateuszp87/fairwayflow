-- Run in the Supabase SQL editor. Browser clients have no direct table access.
create table if not exists public.course_staff (
  user_id uuid primary key references auth.users(id),
  email text not null unique check (email = lower(email)),
  course_id text not null check (course_id ~ '^[a-zA-Z0-9_-]{1,40}$'),
  role text not null check (role in ('manager','shop','ranger','grounds','kitchen')),
  active boolean not null default true,
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.course_staff enable row level security;
revoke all on public.course_staff from anon, authenticated;
grant select, insert, update on public.course_staff to service_role;
