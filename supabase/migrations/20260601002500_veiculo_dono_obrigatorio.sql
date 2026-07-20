-- =====================================================================
-- 0025 — Veículo SEMPRE amarrado a um cliente (regra do fundador, 2026-07-20)
-- "O carro tem que estar amarrado ao cliente na hora do cadastro; do contrário
--  não sei de quem é o carro no pátio."
--
-- O que faz:
--   1) veiculos.cliente_id vira NOT NULL — carro sem dono deixa de existir.
--   2) FK passa de ON DELETE SET NULL para ON DELETE RESTRICT — apagar um
--      cliente que ainda tem carro é bloqueado (protege o histórico; primeiro
--      transfere/remove os carros, depois apaga o cliente).
--
-- Pré-checagem feita antes de aplicar: TESTE tinha 0 veículos órfãos; PROD
-- tinha 0 veículos. A camada de dados (criarVeiculo) e as telas já validam
-- e orientam ("todo carro precisa de dono") — o banco é a garantia final.
-- Aplicada no TESTE em 2026-07-20. PROD: pendente de OK explícito.
-- =====================================================================

alter table public.veiculos
  alter column cliente_id set not null;

alter table public.veiculos
  drop constraint if exists veiculos_cliente_id_fkey;

alter table public.veiculos
  add constraint veiculos_cliente_id_fkey
  foreign key (cliente_id) references public.clientes(id) on delete restrict;
