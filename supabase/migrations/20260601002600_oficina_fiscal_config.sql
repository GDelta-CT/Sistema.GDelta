-- =====================================================================
-- 0026 — Config fiscal da oficina (pronta-pra-certificado) · 2026-07-20
-- A oficina precisa dos dados fiscais MUNICIPAIS para a NFS-e ser montada
-- (a Focus NFe guarda o certificado/empresa; o payload da nota ainda pede
-- inscrição municipal, município IBGE, item da lista de serviço, alíquota ISS).
-- Tudo NULLABLE/aditivo — o fundador preenche QUANDO tiver o CNPJ/registro.
-- Sem esses campos + o token do agregador, a emissão fica inerte (não emite).
-- Aplicada no TESTE em 2026-07-20. PROD: pendente de OK.
-- =====================================================================

alter table public.oficinas
  add column if not exists inscricao_municipal         varchar(30);
alter table public.oficinas
  add column if not exists municipio_ibge              varchar(7);   -- código IBGE do município (7 díg.)
alter table public.oficinas
  add column if not exists item_lista_servico          varchar(10);  -- LC 116/2003 (ex.: "14.01")
alter table public.oficinas
  add column if not exists codigo_tributario_municipio varchar(20);  -- código de serviço da prefeitura
alter table public.oficinas
  add column if not exists aliquota_iss_pct            numeric(5,2);
alter table public.oficinas
  add column if not exists iss_retido                  boolean not null default false;
alter table public.oficinas
  add column if not exists discriminacao_padrao        text;         -- texto padrão da discriminação do serviço

alter table public.oficinas
  add column if not exists fiscal_ambiente             varchar(12) not null default 'homologacao';
alter table public.oficinas
  drop constraint if exists oficinas_fiscal_ambiente_check;
alter table public.oficinas
  add constraint oficinas_fiscal_ambiente_check
  check (fiscal_ambiente in ('homologacao', 'producao'));

comment on column public.oficinas.municipio_ibge is 'Código IBGE do município do prestador (7 dígitos), exigido no payload da NFS-e.';
comment on column public.oficinas.item_lista_servico is 'Item da lista de serviços LC 116/2003 (funilaria/pintura ~ 14.01).';
comment on column public.oficinas.fiscal_ambiente is 'homologacao (teste, padrão) | producao. Só emite de verdade em producao.';
