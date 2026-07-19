-- =====================================================================
-- Migration 0023 — Piso mínimo de margem por oficina
-- ALVO: TESTE primeiro (zivdqykrppatcgdezvqu). PROD somente com OK explícito.
-- Aditiva e compatível: orçamentos existentes não são alterados.
-- Rollback: supabase/rollbacks/0023_rollback.sql
-- =====================================================================

alter table public.oficinas
  add column if not exists margem_minima_pct numeric(5,2) not null default 15;

alter table public.oficinas
  drop constraint if exists oficinas_margem_minima_pct_check;

alter table public.oficinas
  add constraint oficinas_margem_minima_pct_check
  check (margem_minima_pct >= 0 and margem_minima_pct <= 100);

-- A política original era FOR ALL para qualquer papel do tenant. Separamos
-- leitura e escrita: todos os papéis leem a oficina, mas somente dono/gerente
-- alteram configurações administrativas. A autorização continua no banco.
drop policy if exists "oficina_self" on public.oficinas;
drop policy if exists "oficinas_select_self" on public.oficinas;
drop policy if exists "oficinas_update_admin" on public.oficinas;

create policy "oficinas_select_self"
  on public.oficinas
  for select
  to authenticated
  using (id = ((select auth.jwt()) ->> 'oficina_id')::uuid);

create policy "oficinas_update_admin"
  on public.oficinas
  for update
  to authenticated
  using (
    id = ((select auth.jwt()) ->> 'oficina_id')::uuid
    and coalesce((select auth.jwt()) ->> 'user_role', '') in ('dono', 'gerente')
  )
  with check (
    id = ((select auth.jwt()) ->> 'oficina_id')::uuid
    and coalesce((select auth.jwt()) ->> 'user_role', '') in ('dono', 'gerente')
  );

-- FORCE RLS já foi aplicado em 0015; reafirmar torna a garantia explícita.
alter table public.oficinas enable row level security;
alter table public.oficinas force row level security;

