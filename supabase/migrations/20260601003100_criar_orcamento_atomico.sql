-- =====================================================================
-- Migration 0031 — Salvamento ATÔMICO do orçamento (cabeçalho + itens)
-- ALVO: TESTE primeiro. PROD só após validar + OK explícito do fundador.
-- Pré-requisito: 0001..0030 (em especial: orcamentos/orcamento_itens [0005],
--   triggers set_oficina_id_from_jwt [0003/0006], RLS por oficina [0005/0015]).
--   NÃO cria tabela nem altera coluna alguma — só adiciona UMA RPC.
--
-- PROBLEMA QUE RESOLVE (checkup 2026-07-21):
--   A tela salvava em DUAS chamadas separadas (insert do cabeçalho e depois
--   insert dos itens). Se a segunda falhava (rede, RLS, constraint), ficava um
--   orçamento VAZIO de R$ 0 gravado no banco — e o retry do usuário criava um
--   segundo orçamento, duplicando o cabeçalho. Uma função no Postgres roda em
--   UMA transação: ou grava cabeçalho + itens juntos, ou não grava nada.
--
-- O QUE ENTREGA:
--   RPC public.criar_orcamento_com_itens(p_cliente_id, p_veiculo_id,
--     p_desconto, p_observacoes, p_itens jsonb) returns public.orcamentos:
--   valida o payload (ao menos um item com descrição), insere o cabeçalho
--   (status 'rascunho', mesmos defaults do caminho antigo) e os itens em uma
--   única transação, e devolve o orçamento criado. Qualquer exceção (check de
--   tipo, RLS, etc.) desfaz TUDO — nunca sobra cabeçalho órfão.
--
-- SEGURANÇA (padrão do projeto — mesma receita da 0020):
--   • SECURITY INVOKER: roda com a identidade/JWT do chamador; a RLS por
--     oficina_id (claim do JWT) é a fronteira em TODAS as escritas
--     (orcamentos, orcamento_itens). Não há escalonamento de privilégio.
--   • oficina_id NÃO é parâmetro: os triggers trg_orcamentos_oficina e
--     trg_orc_itens_oficina (0003/0005/0006) preenchem a partir do JWT, e o
--     WITH CHECK da RLS confere — exatamente como no insert direto da tela.
--   • search_path = '' (fecha hijack, padrão 0006). Objetos schema-qualificados.
--
-- CONTRATO DO p_itens (jsonb, array de objetos):
--   [{ "tipo": "peca"|"mao_de_obra"|"insumo", "descricao": text,
--      "quantidade": numeric, "custo_unitario": numeric,
--      "venda_unitaria": numeric }, ...]
--   Itens sem descrição são ignorados; se nenhum sobrar, a RPC aborta (P0001).
--   O check constraint de `tipo` (0005) valida valores inválidos e derruba a
--   transação inteira (nada é gravado).
--
-- Idempotente (create or replace / grant é re-aplicável).
-- Rollback: supabase/rollbacks/0031_rollback.sql
-- =====================================================================

-- 1) RPC: criar orçamento + itens em UMA transação -----------------------------
create or replace function public.criar_orcamento_com_itens(
  p_cliente_id  uuid,
  p_veiculo_id  uuid,
  p_desconto    numeric,
  p_observacoes text,
  p_itens       jsonb
)
returns public.orcamentos
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_orc        public.orcamentos%rowtype;
  v_qtd_validos int;
begin
  -- 1.1) Payload precisa ser um array não-vazio.
  if p_itens is null
     or jsonb_typeof(p_itens) <> 'array'
     or jsonb_array_length(p_itens) = 0 then
    raise exception 'Adicione ao menos um item com descrição.'
      using errcode = 'P0001';
  end if;

  -- 1.2) Ao menos um item com descrição de verdade (mesma regra da tela).
  select count(*) into v_qtd_validos
  from jsonb_to_recordset(p_itens) as i(descricao text)
  where coalesce(btrim(i.descricao), '') <> '';

  if v_qtd_validos = 0 then
    raise exception 'Adicione ao menos um item com descrição.'
      using errcode = 'P0001';
  end if;

  -- 1.3) Cabeçalho — mesmos defaults do caminho antigo da tela:
  --      status 'rascunho', desconto 0, observações vazias viram null.
  --      oficina_id: preenchido pelo trigger trg_orcamentos_oficina (JWT).
  insert into public.orcamentos (cliente_id, veiculo_id, status, desconto, observacoes)
  values (
    p_cliente_id,
    p_veiculo_id,
    'rascunho',
    coalesce(p_desconto, 0),
    nullif(btrim(coalesce(p_observacoes, '')), '')
  )
  returning * into v_orc;

  -- 1.4) Itens — na MESMA transação. Itens sem descrição são ignorados
  --      (espelha o filtro da tela); totais/margem são colunas geradas (0005).
  --      oficina_id: preenchido pelo trigger trg_orc_itens_oficina (JWT).
  insert into public.orcamento_itens
    (orcamento_id, tipo, descricao, quantidade, custo_unitario, venda_unitaria)
  select
    v_orc.id,
    i.tipo,
    btrim(i.descricao),
    coalesce(i.quantidade, 1),
    coalesce(i.custo_unitario, 0),
    coalesce(i.venda_unitaria, 0)
  from jsonb_to_recordset(p_itens) as i(
    tipo           text,
    descricao      text,
    quantidade     numeric,
    custo_unitario numeric,
    venda_unitaria numeric
  )
  where coalesce(btrim(i.descricao), '') <> '';

  -- 1.5) Devolve o orçamento criado (com itens já persistidos junto).
  return v_orc;
end;
$$;

-- Só usuários autenticados podem chamar (a RLS faz o isolamento por oficina).
grant execute on function public.criar_orcamento_com_itens(uuid, uuid, numeric, text, jsonb) to authenticated;

-- Fim da Migration 0031
