-- =============================================================================
-- 0024 — Hardening pós-advisors (Security + Performance Advisor do Supabase)
-- =============================================================================
-- PREPARADA em 2026-07-19 a partir dos advisors do TESTE (zivdqykrppatcgdezvqu).
-- APLICADA no TESTE em 2026-07-19 com OK explícito do fundador; validada
-- (21 policies otimizadas, índice criado, guarda do rascunho provada, advisors
-- de performance zerados).
-- APLICADA no PROD (oycgiebdeoffjbcqycef) em 2026-07-19, com OK explícito,
-- adaptada: tabelas da leva 0008+ nasceram lá com policies já otimizadas e as
-- RPCs públicas entraram direto na versão final; restaram as 5 policies da
-- fundação + índice. Advisors do PROD: zero WARN além dos intencionais.
-- Relatório completo: docs/research/hardening-advisors-teste-2026-07-19.md
--
-- O que esta migration faz (3 blocos):
--   A) Performance WARN `auth_rls_initplan` (21 policies): embrulha auth.jwt()/
--      auth.uid() em (select ...) para o Postgres avaliar 1x por query, e não
--      1x por LINHA. Mesma regra de segurança, plano de execução melhor.
--   B) Performance INFO `unindexed_foreign_keys`: índice cobrindo a FK
--      user_oficinas.oficina_id.
--   C) Security WARN das RPCs públicas do link de orçamento: pina os GRANTs
--      intencionais em código e endurece aprovar_orcamento_publico para só
--      aprovar orçamento ENVIADO (rascunho não é aprovável de fora).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- A) RLS initplan: (select auth.jwt()) — 1 avaliação por query
--    Expressão idêntica à atual, apenas com o SELECT embrulhando a função.
-- ---------------------------------------------------------------------------

-- GUARDA DE REPLAY (2026-07-21): a 0023 DROPA a policy `oficina_self` e a
-- substitui por `oficinas_select_self`/`oficinas_update_admin` — que já nascem
-- com o (select auth.jwt()) otimizado. Num deploy DO ZERO (replay 0001→0027),
-- esta linha rodava depois da 0023 e explodia com "policy oficina_self does
-- not exist" (ALTER POLICY não tem IF EXISTS). O DO block só altera se a
-- policy ainda existir (ambientes que aplicaram 0024 ANTES da 0023 — TESTE e
-- PROD reais — já passaram por aqui; para eles é no-op de qualquer forma).
do $guard$
begin
  if exists (
    select 1 from pg_policies
     where schemaname = 'public'
       and tablename  = 'oficinas'
       and policyname = 'oficina_self'
  ) then
    alter policy oficina_self on public.oficinas
      using (id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
      with check (id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);
  end if;
end
$guard$;

alter policy user_oficinas_self on public.user_oficinas
  using (user_id = (select auth.uid()));

alter policy clientes_isolation on public.clientes
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy veiculos_isolation on public.veiculos
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy orcamentos_isolation on public.orcamentos
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy orc_itens_isolation on public.orcamento_itens
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy seguradora_perfil_isolation on public.seguradora_perfil
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy seg_mao_obra_isolation on public.seguradora_mao_de_obra
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy os_comercial_isolation on public.os_comercial
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy os_comercial_itens_isolation on public.os_comercial_itens
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy notas_fiscais_isolation on public.notas_fiscais
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy estoque_itens_isolation on public.estoque_itens
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy estoque_movimentos_isolation on public.estoque_movimentos
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy os_insumos_consumidos_isolation on public.os_insumos_consumidos
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy os_auditoria_cabine_isolation on public.os_auditoria_cabine
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy tinta_formula_isolation on public.tinta_formula
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy tinta_formula_item_isolation on public.tinta_formula_item
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy despesas_isolation on public.despesas
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy fornecedores_isolation on public.fornecedores
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy contas_a_pagar_isolation on public.contas_a_pagar
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

alter policy contas_a_receber_isolation on public.contas_a_receber
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

-- (auth_admin_le_user_oficinas usa qual=true — sem chamada auth.*, fica como está.)

-- ---------------------------------------------------------------------------
-- B) FK sem índice: user_oficinas.oficina_id
-- ---------------------------------------------------------------------------

create index if not exists idx_user_oficinas_oficina
  on public.user_oficinas (oficina_id);

-- ---------------------------------------------------------------------------
-- C) RPCs públicas do link de orçamento (achados 0028/0029 — INTENCIONAIS)
--    O link público é a feature: cliente sem login abre e aprova a proposta
--    pelo share_token (uuid não adivinhável). Ambas já rodam com
--    search_path = '' e SECURITY DEFINER. Aqui: pinamos os GRANTs em código
--    (PUBLIC fora; anon/authenticated dentro, de propósito) e endurecemos a
--    aprovação: só orçamento ENVIADO pode virar aprovado pelo link.
-- ---------------------------------------------------------------------------

revoke execute on function public.orcamento_publico(uuid) from public;
revoke execute on function public.aprovar_orcamento_publico(uuid) from public;
grant execute on function public.orcamento_publico(uuid) to anon, authenticated;
grant execute on function public.aprovar_orcamento_publico(uuid) to anon, authenticated;

create or replace function public.aprovar_orcamento_publico(p_token uuid)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_id     uuid;
  v_status text;
begin
  select o.id, o.status into v_id, v_status
    from public.orcamentos o
   where o.share_token = p_token
     for update;
  if not found then
    return null;
  end if;
  -- Estado final é imutável pelo link.
  if v_status in ('aprovado', 'recusado') then
    return v_status;
  end if;
  -- Endurecimento: rascunho não é aprovável de fora. Só ENVIADO aprova.
  if v_status <> 'enviado' then
    return v_status;
  end if;
  update public.orcamentos set status = 'aprovado' where id = v_id;
  return 'aprovado';
end;
$$;
