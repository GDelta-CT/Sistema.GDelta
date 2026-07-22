-- =====================================================================
-- Migration 0029 — Saldo inicial de caixa por oficina
-- ALVO: TESTE primeiro. PROD só após validar + OK explícito do fundador.
-- Pré-requisito: 0023 (políticas oficinas_select_self / oficinas_update_admin).
--
-- OBJETIVO: dar ao Fluxo de Caixa o ponto de partida REAL. Hoje a projeção
--   semanal (v_fluxo_caixa, 0019) acumula a partir de ZERO porque a oficina
--   não tem onde registrar quanto há em caixa/banco. Com esta coluna, o
--   acumulado da projeção parte do saldo informado pelo dono — e o alerta de
--   "caixa negativo" passa a refletir a realidade, não só o efeito líquido
--   dos vencimentos.
--
-- O QUE ENTREGA: coluna oficinas.saldo_inicial_caixa (numeric(14,2), not null,
--   default 0). Sem CHECK de sinal: caixa PODE ser negativo (conta estourada) —
--   proibir mentiria a realidade da oficina.
--
-- SEGURANÇA: nenhuma política nova. A leitura usa oficinas_select_self (todos
--   os papéis do tenant leem a própria oficina) e a escrita usa
--   oficinas_update_admin (0023): somente dono/gerente alteram — a autorização
--   continua no banco, não na UI. FORCE RLS já vigente (0015/0023).
--
-- 100% ADITIVA (add column if not exists). Idempotente. Compatível: linhas
--   existentes recebem 0 (mesmo comportamento de hoje, que parte de zero).
-- Rollback: supabase/rollbacks/0029_rollback.sql
-- =====================================================================

alter table public.oficinas
  add column if not exists saldo_inicial_caixa numeric(14,2) not null default 0;

comment on column public.oficinas.saldo_inicial_caixa is
  'Saldo de caixa/banco informado pela oficina — ponto de partida do acumulado na projeção do Fluxo de Caixa. Pode ser negativo (conta estourada). Escrita restrita a dono/gerente via oficinas_update_admin (0023).';

-- Fim da Migration 0029
