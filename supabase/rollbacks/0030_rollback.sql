-- =====================================================================
-- Rollback 0030 — desfaz a migration 20260601003000_totem_banco_unico.sql
-- ALVO: o MESMO ambiente onde a 0030 foi aplicada (TESTE zivdqykrppatcgdezvqu;
-- PROD somente com OK explícito do fundador).
--
-- Escopo ESTRITO: dropa SOMENTE o que a 0030 criou. NÃO toca em nenhum objeto
-- do Sistema: oficinas/user_oficinas (tabelas, policies, grants), os_comercial,
-- custom_access_token_hook (0027), set_oficina_id_from_jwt, set_atualizado_em.
-- Os dados do Totem no banco único são descartáveis nesta fase (decisão do
-- fundador) — o DROP TABLE apaga o que houver nelas.
-- Ordem: RPCs (retornam o tipo public.apontamentos) -> tabelas (dependentes
-- primeiro; triggers/policies/índices caem junto) -> colunas de oficinas.
-- Idempotente (if exists em tudo).
-- =====================================================================

begin;

-- 1) RPCs (antes das tabelas: retornam public.apontamentos)
drop function if exists public.fn_iniciar_apontamento(uuid, text, text, text, boolean, text);
drop function if exists public.fn_pausar_apontamento(uuid, text);
drop function if exists public.fn_retomar_apontamento(uuid);
drop function if exists public.fn_finalizar_apontamento(uuid, boolean);
drop function if exists public.fn_finalizar_apontamento(uuid);  -- assinatura antiga, defensivo

-- 2) Tabelas do Totem (dependências: correcoes -> apontamentos -> ordens_servico;
--    pontos e funcionarios são independentes). Policies, triggers e índices
--    dessas tabelas caem junto com elas.
drop table if exists public.apontamento_correcoes;
drop table if exists public.apontamentos;
drop table if exists public.ordens_servico;   -- inclui o elo os_comercial_id + idx
drop table if exists public.pontos_eletronicos;
drop table if exists public.funcionarios;

-- 3) Colunas SUPERSET adicionadas em oficinas pela 0030
--    (somente as 19 do Totem; nenhuma coluna do Sistema é tocada)
alter table public.oficinas
  drop column if exists endereco,
  drop column if exists responsavel,
  drop column if exists capacidade_boxes,
  drop column if exists funcionarios_ativos,
  drop column if exists horas_dia_disponivel,
  drop column if exists hora_homem_venda,
  drop column if exists hora_homem_custo,
  drop column if exists meta_faturamento_mensal,
  drop column if exists meta_margem_liquida,
  drop column if exists meta_retrabalho_max,
  drop column if exists meta_prazo_max_dias,
  drop column if exists meta_ticket_medio,
  drop column if exists prazo_seguradora_dias,
  drop column if exists prazo_particular_dias,
  drop column if exists multa_atraso_pct,
  drop column if exists juros_mensal_pct,
  drop column if exists desconto_avista_pct,
  drop column if exists asaas_customer_id,
  drop column if exists asaas_subscription_id;

-- 4) user_oficinas: a 0030 NÃO alterou o check de role (era idêntico nos dois
--    produtos) -> nada a reverter aqui. No-op documentado.

commit;

-- Fim do Rollback 0030
