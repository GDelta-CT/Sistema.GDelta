-- =====================================================================
-- Rollback 0023 — Piso mínimo de margem por oficina
-- Remove a preferência e restaura a política ampla da migration 0002.
-- =====================================================================

drop policy if exists "oficinas_update_admin" on public.oficinas;
drop policy if exists "oficinas_select_self" on public.oficinas;

drop policy if exists "oficina_self" on public.oficinas;
create policy "oficina_self"
  on public.oficinas
  for all
  to authenticated
  using (id = ((select auth.jwt()) ->> 'oficina_id')::uuid)
  with check (id = ((select auth.jwt()) ->> 'oficina_id')::uuid);

alter table public.oficinas
  drop constraint if exists oficinas_margem_minima_pct_check;

alter table public.oficinas
  drop column if exists margem_minima_pct;

