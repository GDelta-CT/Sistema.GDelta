-- Rollback da 0028 — remove a RPC de recusa pública.
-- A 0028 é puramente aditiva: dropar a função devolve o ambiente ao estado 0027.
drop function if exists public.recusar_orcamento_publico(uuid);
