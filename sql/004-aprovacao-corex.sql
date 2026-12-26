create table if not exists public.gmsync_corex_pending (
  id          uuid primary key default gen_random_uuid(),
  prepared    jsonb not null,
  created_at  timestamptz not null default now()
);

alter table public.gmsync_corex_pending enable row level security;
revoke all on public.gmsync_corex_pending from anon;
grant select, insert, delete on public.gmsync_corex_pending to authenticated;
drop policy if exists gmsync_corex_pending_admin on public.gmsync_corex_pending;
create policy gmsync_corex_pending_admin on public.gmsync_corex_pending
  for all to authenticated
  using (public.gmsync_is_admin())
  with check (public.gmsync_is_admin());

create or replace function public.gmsync_corex_approve(p_ids uuid[])
returns integer
language plpgsql
security invoker
set search_path = public
as $$
declare
  item jsonb;
  new_id uuid;
  total integer := 0;
begin
  for item in delete from gmsync_corex_pending where id = any(p_ids) returning prepared loop
    insert into gmsync_entries (project_id, kind, summary, unit_label, media_path, text_content, occurred_on, needs_review, review_reasons, ai_model)
    select e.project_id, e.kind, e.summary, e.unit_label, e.media_path, e.text_content, e.occurred_on, false, '{}', e.ai_model
    from jsonb_populate_record(null::gmsync_entries, item->'entry') e
    returning id into new_id;

    if jsonb_typeof(item->'purchase') = 'object' then
      insert into gmsync_purchases (entry_id, supplier, document_number, purchase_date, total)
      select new_id, p.supplier, p.document_number, p.purchase_date, p.total
      from jsonb_populate_record(null::gmsync_purchases, item->'purchase') p;
    end if;

    insert into gmsync_purchase_items (entry_id, position, description, quantity, unit, unit_price, total, category_id)
    select new_id, i.position, i.description, i.quantity, i.unit, i.unit_price, i.total, i.category_id
    from jsonb_populate_recordset(null::gmsync_purchase_items, coalesce(item->'items', '[]')) i;

    insert into gmsync_labor (entry_id, team_id, team_heard, description, amount, days, service, quantity, measure_unit)
    select new_id, l.team_id, l.team_heard, l.description, l.amount, l.days, l.service, l.quantity, l.measure_unit
    from jsonb_populate_recordset(null::gmsync_labor, coalesce(item->'labor', '[]')) l;

    total := total + 1;
  end loop;
  return total;
end;
$$;

revoke all on function public.gmsync_corex_approve(uuid[]) from public, anon;
grant execute on function public.gmsync_corex_approve(uuid[]) to authenticated;
