-- =====================================================================
-- Rollback 0022 — Correções pós-revisão
-- USO: TESTE. Em PROD, reverter exige decisão explícita do fundador
--   (o "Protocolo de Código Seguro" proíbe DROP silencioso em PROD).
-- Confirmar o ref de destino ANTES de rodar.
--
-- Reverte às definições da 0013 (v_ranking_clientes) e da 0021 (orcamento_publico)
-- e remove o trigger/função de data_entrega_real (0022). NÃO apaga dados: o
-- data_entrega_real já carimbado permanece (é dado legítimo). Idempotente.
-- =====================================================================

-- 1) Trigger + função de carimbo de data_entrega_real (0022) -------------------
drop trigger if exists trg_os_comercial_data_entrega on public.os_comercial;
drop function if exists public.set_data_entrega_real();

-- 2) v_ranking_clientes — restaura a definição da 0013 (SEM o filtro de status) -
create or replace view public.v_ranking_clientes
  with (security_invoker = true) as
select
  o.oficina_id,
  o.cliente_id,
  coalesce(c.nome, 'Sem cliente')      as cliente_nome,
  count(*)                             as qtd_os,
  coalesce(sum(o.valor_orcamento), 0)  as valor_total
from public.os_comercial o
left join public.clientes c on c.id = o.cliente_id
group by o.oficina_id, o.cliente_id, c.nome;

-- 3) orcamento_publico — restaura a definição da 0021 (COM observacoes/atualizado_em) -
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
      'numero',       oc.numero,
      'status',       o.status,
      'desconto',     o.desconto,
      'observacoes',  o.observacoes,
      'criado_em',    o.criado_em,
      'atualizado_em',o.atualizado_em,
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

revoke execute on function public.orcamento_publico(uuid) from public;
grant  execute on function public.orcamento_publico(uuid) to anon, authenticated;

-- Fim do Rollback 0022
