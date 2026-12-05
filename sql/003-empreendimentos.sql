-- GMSync · Cadastro completo do empreendimento e etapas da obra (Curva S)
-- Rodar depois de 002-obras-lancamentos.sql, no SQL Editor do projeto Supabase do GMSync.
-- As obras continuam em gmsync_projects: a mesma lista usada pelos lançamentos do WhatsApp.

alter table public.gmsync_projects
  add column if not exists manager      text,
  add column if not exists phase        text,                       -- prospeccao, viabilidade, ..., obra, entrega, concluido
  add column if not exists start_date   date,
  add column if not exists end_date     date,
  add column if not exists budget       numeric(16, 2),             -- orçamento da obra (custo previsto)
  add column if not exists actual_cost  numeric(16, 2),             -- custo realizado até a data de referência
  add column if not exists planned_pct  numeric(6, 2),              -- avanço físico planejado (%)
  add column if not exists actual_pct   numeric(6, 2),              -- avanço físico realizado (%)
  add column if not exists cadastro     jsonb not null default '{}'::jsonb, -- todas as respostas do cadastro, do terreno à entrega
  add column if not exists updated_at   timestamptz not null default now();

-- Etapas da obra (EAP): peso de cada etapa no custo total, datas e avanço.
create table if not exists public.gmsync_project_stages (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.gmsync_projects (id) on delete cascade,
  position     integer not null default 0,
  wbs          text,
  name         text not null,
  discipline   text,
  responsible  text,
  start_date   date,
  end_date     date,
  weight       numeric(6, 2),
  planned_pct  numeric(6, 2),
  actual_pct   numeric(6, 2),
  done         boolean,
  created_at   timestamptz not null default now()
);

create index if not exists gmsync_project_stages_project_idx on public.gmsync_project_stages (project_id, position);

-- Permissões: o administrador lê, edita e exclui tudo. Mais ninguém acessa.
alter table public.gmsync_project_stages enable row level security;
drop policy if exists gmsync_project_stages_admin on public.gmsync_project_stages;
create policy gmsync_project_stages_admin on public.gmsync_project_stages
  for all to authenticated
  using (public.gmsync_is_admin())
  with check (public.gmsync_is_admin());
