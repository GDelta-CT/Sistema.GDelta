-- =====================================================================
-- Migration 0028 — Recusa pública: o CLIENTE pode dizer NÃO pelo link
-- ALVO: TESTE primeiro (zivdqykrppatcgdezvqu). PROD só após validar + OK do fundador.
-- >>> NÃO APLICAR EM PRODUÇÃO sem OK explícito do fundador <<<
-- Pré-requisito: 0021 (share_token + RPCs públicas) e 0024 (hardening: só
--   ENVIADO é aprovável de fora).
--
-- OBJETIVO (fecha o ciclo do link de WhatsApp):
--   Hoje a proposta pública só tem caminho de APROVAR. A recusa é informação
--   comercial valiosa (o dono para de esperar e liga pro cliente) — e sem ela
--   o cliente que não quer o serviço simplesmente some. Esta migration cria a
--   RPC espelho `recusar_orcamento_publico(p_token)`, com as MESMAS regras de
--   segurança da aprovação (0021/0024):
--     • SECURITY DEFINER + search_path='' + escopo ancorado no token exato.
--     • Estado final é imutável: 'aprovado'/'recusado' não re-decidem.
--     • Rascunho não é decidível de fora (paridade com o hardening da 0024):
--       só proposta ENVIADA pode ser recusada pelo link.
--     • GRANTs pinados: PUBLIC fora; anon/authenticated dentro, de propósito.
--
-- Aditiva e idempotente (create or replace; revoke/grant re-executáveis).
-- Rollback: supabase/rollbacks/0028_rollback.sql
-- =====================================================================

create or replace function public.recusar_orcamento_publico(p_token uuid)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_id     uuid;
  v_status text;
begin
  -- Resolve pelo token EXATO e trava a linha (serializa cliques concorrentes
  -- e corrida aprovar×recusar no mesmo link). Token inexistente => null.
  select o.id, o.status
    into v_id, v_status
  from public.orcamentos o
  where o.share_token = p_token
  for update;

  if not found then
    return null;  -- token inexistente/revogado: nenhuma escrita
  end if;

  -- Estado final é imutável pelo link (mesma regra da aprovação).
  if v_status in ('aprovado', 'recusado') then
    return v_status;
  end if;

  -- Paridade com a 0024: rascunho não é decidível de fora. Só ENVIADO recusa.
  if v_status <> 'enviado' then
    return v_status;
  end if;

  -- Transição ancorada na linha travada. Um orçamento ENVIADO não tem OS
  -- (a OS nasce na aprovação), então o trigger de cancelamento da 0010 é
  -- no-op neste caminho — nada a cancelar. Mesma paridade da recusa feita
  -- pelo dono no painel sobre um orçamento enviado.
  update public.orcamentos
     set status = 'recusado'
   where id = v_id;

  return 'recusado';
end;
$$;

revoke execute on function public.recusar_orcamento_publico(uuid) from public;
grant  execute on function public.recusar_orcamento_publico(uuid) to anon, authenticated;

-- Fim da Migration 0028
