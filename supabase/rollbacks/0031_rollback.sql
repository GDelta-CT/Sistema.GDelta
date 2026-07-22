-- =====================================================================
-- Rollback 0031 — Salvamento atômico do orçamento (RPC)
-- USO: TESTE. Em PROD, reverter exige decisão explícita do fundador
--   (o "Protocolo de Código Seguro" proíbe DROP silencioso em PROD).
-- Confirmar o ref de destino ANTES de rodar.
--
-- Reverte apenas a RPC criar_orcamento_com_itens — a 0031 não criou tabela,
-- coluna, trigger ou policy alguma. Orçamentos já criados por ela permanecem
-- intactos (são linhas comuns de orcamentos/orcamento_itens, 0005).
-- A camada de dados (criarOrcamentoComItens) degrada sozinha para o caminho
-- em duas etapas quando a RPC não existe (fail-soft documentado na lib).
-- Idempotente (drop ... if exists).
-- =====================================================================

-- 1) RPC ---------------------------------------------------------------------
drop function if exists public.criar_orcamento_com_itens(uuid, uuid, numeric, text, jsonb);

-- Fim do Rollback 0031
