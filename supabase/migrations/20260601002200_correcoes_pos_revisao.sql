-- =====================================================================
-- Migration 0022 — Correções pós-revisão (revisor + segurança)
-- ALVO: TESTE primeiro (zivdqykrppatcgdezvqu). PROD só após validar + OK do fundador.
-- >>> NÃO APLICAR EM PRODUÇÃO sem OK explícito do fundador <<<
-- Pré-requisito: 0009 (os_comercial), 0011 (v_os_dias_rs), 0013 (v_ranking_clientes),
--   0021 (orcamento_publico). Tudo aditivo/idempotente (create or replace / IF NOT EXISTS).
-- Rollback: supabase/rollbacks/0022_rollback.sql
--
-- Três correções, todas de CORREÇÃO (não de recurso novo):
--   1) [ALTO] Carimbo de data_entrega_real ao entrar em 'entregue'. Sem isso a
--      view v_os_dias_rs conta dias PARA SEMPRE (coalesce(data_entrega_real, now()))
--      e a permanência média infla indefinidamente; "% OS no prazo" fica travado.
--      A camada do app já carimba no update; este trigger é a rede server-side
--      (now(), fonte da verdade) para QUALQUER caminho de update — e só preenche
--      quando ainda está NULL (não sobrescreve o valor que o app mandou).
--   2) [MEDIO] v_ranking_clientes contava OS 'cancelada' no faturamento,
--      contaminando "Top clientes" e os KPIs pct_particulares / concentração.
--      Alinha com v_financeiro_kpis (0013), que já exclui 'cancelada'.
--   3) [SEG-L1] orcamento_publico devolvia `observacoes` (nota potencialmente
--      INTERNA) e `atualizado_em` (não usado) ao papel `anon`. Removidos do
--      payload público — data minimization. Demais campos inalterados.
-- =====================================================================

-- 1) [ALTO] Trigger: carimbar data_entrega_real ao entrar em 'entregue' --------
--    BEFORE UPDATE, fill-only: se a transição leva a 'entregue' e o campo ainda
--    está NULL, grava now() (horário do servidor). NÃO sobrescreve um valor já
--    presente (o app pode ter carimbado) nem toca em outros status.
create or replace function public.set_data_entrega_real()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'entregue' and new.data_entrega_real is null then
    new.data_entrega_real := now();
  end if;
  return new;
end;
$$;

drop trigger if exists trg_os_comercial_data_entrega on public.os_comercial;
create trigger trg_os_comercial_data_entrega
  before update on public.os_comercial
  for each row execute function public.set_data_entrega_real();

-- 2) [MEDIO] v_ranking_clientes — excluir OS canceladas do faturamento ---------
--    Mesmas colunas/contrato de 0013 (o app depende delas); só adiciona o filtro
--    de status. left join preservado: OS sem cliente ainda agrupam em 'Sem cliente'.
create or replace view public.v_ranking_clientes
  with (security_invoker = true) as   -- CRÍTICO: herda a RLS por oficina do os_comercial/clientes
select
  o.oficina_id,
  o.cliente_id,
  coalesce(c.nome, 'Sem cliente')      as cliente_nome,
  count(*)                             as qtd_os,
  coalesce(sum(o.valor_orcamento), 0)  as valor_total
from public.os_comercial o
left join public.clientes c on c.id = o.cliente_id
where o.status <> 'cancelada'          -- faturamento cancelado NÃO é faturamento (alinha v_financeiro_kpis)
group by o.oficina_id, o.cliente_id, c.nome;

-- 3) [SEG-L1] orcamento_publico — remover observacoes/atualizado_em do payload -
--    Idêntica à 0021, MENOS os dois campos entregues ao `anon`. security definer
--    + search_path='' preservados; SÓ campos de VENDA (nunca custo/margem).
create or replace function public.orcamento_publico(p_token uuid)
returns setof jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'orcamento', jsonb_build_object(
      'id',           o.id,
      'numero',       oc.numero,            -- numero da OS (NULL até aprovar/gerar)
      'status',       o.status,
      'desconto',     o.desconto,
      'criado_em',    o.criado_em,
      -- total de VENDA do orçamento (Σ total_venda − desconto, nunca < 0):
      'total_venda',  greatest(
                        0,
                        coalesce((
                          select sum(i.total_venda)
                          from public.orcamento_itens i
                          where i.orcamento_id = o.id
                        ), 0) - coalesce(o.desconto, 0)
                      )
    ),
    'oficina', jsonb_build_object(
      'nome', of.nome
    ),
    'cliente', jsonb_build_object(
      'nome', c.nome
    ),
    'veiculo', jsonb_build_object(
      'marca',  v.marca,
      'modelo', v.modelo,
      'placa',  v.placa
    ),
    'itens', coalesce((
      select jsonb_agg(
               jsonb_build_object(
                 'descricao',      i.descricao,
                 'quantidade',     i.quantidade,
                 -- SOMENTE valores de VENDA. custo_unitario/total_custo/margem
                 -- são DELIBERADAMENTE omitidos.
                 'venda_unitaria', i.venda_unitaria,
                 'total_venda',    i.total_venda
               )
               order by i.criado_em asc
             )
      from public.orcamento_itens i
      where i.orcamento_id = o.id
    ), '[]'::jsonb)
  )
  from public.orcamentos o
  join public.oficinas of  on of.id = o.oficina_id
  left join public.clientes c on c.id = o.cliente_id
  left join public.veiculos v on v.id = o.veiculo_id
  left join public.os_comercial oc on oc.orcamento_id = o.id
  where o.share_token = p_token;
$$;

-- Reafirma os grants (create or replace preserva, mas explicitar é defensivo).
revoke execute on function public.orcamento_publico(uuid) from public;
grant  execute on function public.orcamento_publico(uuid) to anon, authenticated;

-- Fim da Migration 0022
