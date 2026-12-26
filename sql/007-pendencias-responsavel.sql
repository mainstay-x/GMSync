-- GMSync — responsável e resposta das pendências de cada lançamento.
-- Rodar depois de 006-custos-investidores.sql.

alter table public.gmsync_entries
  add column if not exists owner text,
  add column if not exists review_note text;
