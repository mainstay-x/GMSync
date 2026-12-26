-- GMSync · Custos classificados, orçamento de mão de obra, cotações e área de investidores
-- Rodar depois de 003-empreendimentos.sql.

-- ---------------------------------------------------------------------------
-- Papéis: founder e admin veem tudo; investidores só pelo site, nunca pelo WhatsApp
-- ---------------------------------------------------------------------------
alter table public.gmsync_profiles drop constraint if exists gmsync_profiles_role_check;
alter table public.gmsync_profiles add constraint gmsync_profiles_role_check
  check (role in ('founder', 'admin', 'viewer'));

create or replace function public.gmsync_is_admin()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gmsync_profiles where user_id = auth.uid() and role in ('founder', 'admin'));
$$;

create or replace function public.gmsync_is_founder()
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.gmsync_profiles where user_id = auth.uid() and role = 'founder');
$$;

-- Área de investidores: founder ou admin que digitou a senha nos últimos 15 minutos.
create or replace function public.gmsync_investor_unlocked()
returns boolean language sql stable security definer set search_path = public as $$
  select public.gmsync_is_admin() and exists (
    select 1 from jsonb_array_elements(coalesce(auth.jwt() -> 'amr', '[]'::jsonb)) a
    where a ->> 'method' = 'password'
      and (a ->> 'timestamp')::bigint > extract(epoch from now())::bigint - 900
  );
$$;

-- ---------------------------------------------------------------------------
-- Catálogos
-- ---------------------------------------------------------------------------
create table if not exists public.gmsync_units (
  code      text primary key,
  name      text not null,
  symbol    text not null,
  position  integer not null default 0
);

insert into public.gmsync_units (code, name, symbol, position) values
  ('un', 'Unidade', 'un', 1), ('pc', 'Peça', 'pç', 2), ('kg', 'Quilograma', 'kg', 3), ('t', 'Tonelada', 't', 4),
  ('m', 'Metro', 'm', 5), ('m2', 'Metro quadrado', 'm²', 6), ('m3', 'Metro cúbico', 'm³', 7), ('l', 'Litro', 'L', 8),
  ('sc', 'Saco', 'sc', 9), ('br', 'Barra', 'br', 10), ('rl', 'Rolo', 'rl', 11), ('cx', 'Caixa', 'cx', 12),
  ('lata', 'Lata', 'lata', 13), ('diaria', 'Diária', 'diária', 14), ('h', 'Hora', 'h', 15), ('viagem', 'Viagem', 'viagem', 16),
  ('mes', 'Mês', 'mês', 17), ('servico', 'Serviço', 'serviço', 18), ('verba', 'Verba', 'vb', 19), ('lote', 'Lote', 'lote', 20)
on conflict (code) do nothing;

create table if not exists public.gmsync_cost_groups (
  code      text primary key,
  name      text not null,
  guidance  text,
  position  integer not null default 0
);

insert into public.gmsync_cost_groups (code, name, guidance, position) values
  ('material',            'Material',                'Tudo que fica incorporado na obra: aço, blocos, cimento, formas, acabamentos.', 1),
  ('mao_de_obra',         'Mão de obra',             'Pagamento a pedreiros, serventes, empreiteiros e equipes.', 2),
  ('equipamentos',        'Equipamentos e veículos', 'Diárias de caminhão, máquinas, betoneira, andaimes, caçambas.', 3),
  ('despesa_operacional', 'Despesa operacional',     'Fretes, entregas, consumo da obra, pequenas despesas do canteiro.', 4),
  ('projetos_taxas',      'Projetos e taxas',        'Projetos, ART, alvarás, cartório, taxas públicas.', 5),
  ('comissoes',           'Comissões',               'Comissões de venda e corretagem.', 6)
on conflict (code) do nothing;

create table if not exists public.gmsync_work_stages (
  code      text primary key,
  name      text not null,
  position  integer not null default 0
);

insert into public.gmsync_work_stages (code, name, position) values
  ('preliminares', 'Serviços preliminares', 1), ('fundacao', 'Fundação', 2), ('estrutura', 'Cintamento e laje', 3),
  ('alvenaria', 'Alvenaria', 4), ('cobertura', 'Cobertura e telhado', 5), ('hidraulica', 'Instalações hidráulicas', 6),
  ('eletrica', 'Instalações elétricas', 7), ('reboco', 'Reboco', 8), ('contrapiso', 'Contrapiso', 9),
  ('piso_revestimento', 'Piso e revestimento', 10), ('esquadrias', 'Esquadrias', 11), ('pintura', 'Pintura', 12),
  ('acabamentos', 'Acabamentos finais', 13), ('limpeza_entrega', 'Limpeza e entrega', 14), ('geral', 'Geral da obra', 15)
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Classificação dos lançamentos
-- ---------------------------------------------------------------------------
alter table public.gmsync_purchase_items
  add column if not exists group_code text references public.gmsync_cost_groups (code),
  add column if not exists stage_code text references public.gmsync_work_stages (code),
  add column if not exists house      text;

alter table public.gmsync_labor
  add column if not exists group_code text not null default 'mao_de_obra' references public.gmsync_cost_groups (code),
  add column if not exists stage_code text references public.gmsync_work_stages (code),
  add column if not exists house      text,
  add column if not exists quantity   numeric(14, 3),
  add column if not exists unit       text,
  add column if not exists unit_price numeric(14, 2);

-- ---------------------------------------------------------------------------
-- Orçamento de mão de obra: tabela padrão de preços e medições por obra
-- ---------------------------------------------------------------------------
create table if not exists public.gmsync_labor_rates (
  code        text primary key,
  service     text not null,
  unit        text not null references public.gmsync_units (code),
  price       numeric(14, 2) not null,
  stage_code  text references public.gmsync_work_stages (code),
  position    integer not null default 0,
  updated_at  timestamptz not null default now()
);

insert into public.gmsync_labor_rates (code, service, unit, price, stage_code, position) values
  ('fundacao',            'Fundação com esgoto e pluvial',   'm2',    200, 'fundacao', 1),
  ('cintamento_laje',     'Cintamento e laje',               'm2',     50, 'estrutura', 2),
  ('alvenaria',           'Alvenaria',                       'm2',    100, 'alvenaria', 3),
  ('cintamento_telhado',  'Cintamento do telhado',           'm2',     45, 'cobertura', 4),
  ('hidraulica',          'Instalação hidráulica (por casa)', 'verba', 1500, 'hidraulica', 5),
  ('reboco',              'Reboco',                          'm2',     35, 'reboco', 6),
  ('contrapiso',          'Contrapiso',                      'm2',     15, 'contrapiso', 7),
  ('piso',                'Assentamento de piso',            'm2',     45, 'piso_revestimento', 8),
  ('revestimento_parede', 'Assentamento de revestimento de parede', 'm2', 45, 'piso_revestimento', 9)
on conflict (code) do nothing;

create table if not exists public.gmsync_budget_lines (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.gmsync_projects (id) on delete cascade,
  service_code     text not null references public.gmsync_labor_rates (code),
  house            text,
  floor            text,
  location         text,
  material         text,
  length_m         numeric(10, 2),
  sides            numeric(6, 2),
  height_m         numeric(10, 2),
  quantity_direct  numeric(14, 3),
  quantity         numeric(14, 3) generated always as
                     (coalesce(quantity_direct, length_m * coalesce(sides, 1) * height_m)) stored,
  unit_price       numeric(14, 2),
  position         integer not null default 0,
  created_at       timestamptz not null default now()
);

create index if not exists gmsync_budget_lines_project_idx on public.gmsync_budget_lines (project_id, position);

-- ---------------------------------------------------------------------------
-- Cotações
-- ---------------------------------------------------------------------------
create table if not exists public.gmsync_quotes (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid references public.gmsync_projects (id) on delete cascade,
  supplier    text not null,
  quoted_on   date,
  notes       text,
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

create table if not exists public.gmsync_quote_items (
  id           uuid primary key default gen_random_uuid(),
  quote_id     uuid not null references public.gmsync_quotes (id) on delete cascade,
  item_key     text not null,
  description  text not null,
  quantity     numeric(14, 3),
  unit         text references public.gmsync_units (code),
  unit_price   numeric(14, 2),
  position     integer not null default 0
);

create index if not exists gmsync_quote_items_quote_idx on public.gmsync_quote_items (quote_id);

-- ---------------------------------------------------------------------------
-- Investidores (fora do WhatsApp; founder e admin, com senha digitada há pouco)
-- ---------------------------------------------------------------------------
create table if not exists public.gmsync_investors (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique,
  notes       text,
  created_at  timestamptz not null default now()
);

create table if not exists public.gmsync_investor_moves (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid references public.gmsync_projects (id) on delete set null,
  investor_id  uuid references public.gmsync_investors (id) on delete set null,
  kind         text not null check (kind in ('aporte', 'parcela_prevista', 'saida', 'a_repor', 'reposicao')),
  occurred_on  date,
  amount       numeric(14, 2) not null check (amount >= 0),
  origin       text,
  destination  text,
  description  text,
  created_at   timestamptz not null default now()
);

create index if not exists gmsync_investor_moves_project_idx on public.gmsync_investor_moves (project_id, occurred_on);

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array[
    'gmsync_units', 'gmsync_cost_groups', 'gmsync_work_stages', 'gmsync_labor_rates',
    'gmsync_budget_lines', 'gmsync_quotes', 'gmsync_quote_items'
  ] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.gmsync_is_admin()) with check (public.gmsync_is_admin())',
      t || '_admin', t
    );
  end loop;

  foreach t in array array['gmsync_investors', 'gmsync_investor_moves'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists %I on public.%I', t || '_founder', t);
    execute format(
      'create policy %I on public.%I for all to authenticated using (public.gmsync_investor_unlocked()) with check (public.gmsync_investor_unlocked())',
      t || '_founder', t
    );
  end loop;
end $$;
