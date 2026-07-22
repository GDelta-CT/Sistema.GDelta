-- Rollback da 0029 — remove o saldo inicial de caixa da oficina.
-- A 0029 é puramente aditiva: dropar a coluna devolve o ambiente ao estado
-- 0028 (a projeção do Fluxo volta a partir de zero; nenhuma política muda).
alter table public.oficinas
  drop column if exists saldo_inicial_caixa;
