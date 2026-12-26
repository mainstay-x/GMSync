create table if not exists public.gmsync_action_plans (
  project_id  uuid primary key references public.gmsync_projects (id) on delete cascade,
  plan        jsonb not null,
  created_at  timestamptz not null default now()
);

alter table public.gmsync_action_plans enable row level security;
revoke all on public.gmsync_action_plans from anon;
grant select on public.gmsync_action_plans to authenticated;
drop policy if exists gmsync_action_plans_admin on public.gmsync_action_plans;
create policy gmsync_action_plans_admin on public.gmsync_action_plans
  for select to authenticated using (public.gmsync_is_admin());
