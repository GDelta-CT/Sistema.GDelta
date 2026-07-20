-- =====================================================================
-- 0027 — Hook unificado (3 claims) — fundação do BANCO ÚNICO com o Totem
-- Decisão do fundador (2026-07-20): a integração Sistema↔Totem é por banco
-- único (não mais o contrato de API de dois bancos). Ver
-- docs/design/integracao-sistema-totem.md e a memória gdelta-banco-unico-decidido.
--
-- RISCO Nº 1 da fusão (documentado): os dois produtos definem
-- `public.custom_access_token_hook(event jsonb)` com a MESMA assinatura, mas
-- corpos DIFERENTES — o Sistema emite `oficina_id`+`user_role`; o Totem emite
-- `oficina_id`+`oficina_role`. Num banco único, o último `CREATE OR REPLACE`
-- vence e quebra o outro EM SILÊNCIO (RLS do perdedor para de receber o claim
-- que ela lê). Ordem sagrada aplicada à fusão: resolver o claim ANTES dela virar
-- um problema de RLS.
--
-- SOLUÇÃO: um hook único que emite os TRÊS claims — `oficina_id`, `user_role`
-- (o que o Sistema lê) e `oficina_role` (o que o Totem lê) — com o MESMO valor
-- de papel nos dois. Nenhum produto muda seu código de leitura.
--
-- Por que é seguro aplicar JÁ, mesmo sem o Totem no banco: é estritamente
-- ADITIVO ao token (um claim novo, `oficina_role`, que o Sistema não lê e
-- ignora) — nenhuma policy de RLS do Sistema depende de `oficina_role`, e
-- `oficina_id`/`user_role` continuam idênticos. Isso deixa o TESTE do Sistema
-- já pronto para a fusão futura, sem quebrar nada agora.
--
-- Aplicada no TESTE em 2026-07-20. PROD: pendente de OK explícito.
-- Idempotente (create or replace). Rollback: reverter para o corpo da 0006.
-- =====================================================================

create or replace function public.custom_access_token_hook(event jsonb)
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  claims        jsonb;
  v_oficina_id  uuid;
  v_role        text;
begin
  select uo.oficina_id, uo.role
    into v_oficina_id, v_role
  from public.user_oficinas uo
  where uo.user_id = (event->>'user_id')::uuid
  order by uo.criado_em asc
  limit 1;

  claims := coalesce(event->'claims', '{}'::jsonb);
  if v_oficina_id is not null then
    claims := jsonb_set(claims, '{oficina_id}', to_jsonb(v_oficina_id::text));
    claims := jsonb_set(claims, '{user_role}', to_jsonb(v_role));
    -- Claim extra para o dialeto do Totem (fusão futura). Mesmo valor de
    -- papel; o Sistema não lê `oficina_role` hoje, então isto é inerte aqui.
    claims := jsonb_set(claims, '{oficina_role}', to_jsonb(v_role));
  end if;
  event := jsonb_set(event, '{claims}', claims);
  return event;
end;
$$;

grant execute on function public.custom_access_token_hook(jsonb) to supabase_auth_admin;
revoke execute on function public.custom_access_token_hook(jsonb) from authenticated, anon, public;
