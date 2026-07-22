-- =====================================================================
-- Migration 0030 — BANCO ÚNICO: schema do Eita Totem nasce no banco do Gestão
-- ALVO: TESTE primeiro (GDelta-Sistema-Teste, ref zivdqykrppatcgdezvqu).
-- >>> PROD somente com OK explícito do fundador. <<<
-- Rollback: supabase/rollbacks/0030_rollback.sql
--
-- DECISÃO DO FUNDADOR (2026-07-21): o Eita Totem passa a morar no MESMO banco
-- Supabase do Eita Gestão (banco único = o TESTE do Gestão). NÃO há oficina
-- piloto rodando o Totem — os dados do Totem antigo foram DESCARTADOS por
-- decisão do fundador; o schema nasce LIMPO aqui. Ver
-- docs/design/integracao-sistema-totem.md e
-- docs/design/banco-unico-fase-a-relatorio.md (de-para completo).
--
-- O QUE ESTA MIGRATION FAZ (estado FINAL do Totem pós-017, consolidado — não
-- é replay das 17 migrations do Totem):
--   A) oficinas vira SUPERSET: adiciona as colunas que o Totem tem além das
--      do Sistema (aditivo; nunca altera tipo nem dropa coluna existente).
--   B) user_oficinas: check de role JÁ é idêntico nos dois produtos — no-op
--      documentado (nenhum DDL).
--   C) Tabelas do Totem: funcionarios, ordens_servico, apontamentos,
--      pontos_eletronicos, apontamento_correcoes — estado final consolidado.
--   D) ELO do banco único: ordens_servico.os_comercial_id -> os_comercial(id)
--      (decisão do doc §3.3: LINKAR, não fundir; 1:1 lógico; nullable).
--   E) RPCs fn_*_apontamento (011/014/017): relógio do SERVIDOR (now() do
--      banco, nunca do cliente), SECURITY DEFINER + WHERE oficina do JWT +
--      search_path fixo.
--   F) RLS enable+FORCE em todas as tabelas novas; policies de isolamento por
--      oficina_id no padrão otimizado do Sistema ((select auth.jwt())).
--   G) Grants no estado final do lockdown 017: anon = ZERO; authenticated =
--      mínimo que o app usa (device do totem loga = authenticated).
--
-- O QUE NÃO ENTRA (deliberado):
--   • O hook da migration 009 do Totem — o banco já tem o HOOK UNIFICADO da
--     0027 (oficina_id + user_role + oficina_role). PROIBIDO recriar/substituir
--     qualquer hook aqui.
--   • oficinas/user_oficinas/policies/trigger de atualizado_em — já existem
--     (0001/0002/0023/0024); NÃO recriar, NÃO tocar em grants delas.
--   • set_oficina_id_from_jwt — REUSA a função do Sistema (0003, endurecida
--     na 0006 com search_path fixo); não redefinir.
--   • Políticas abertas de anon do bootstrap do Totem (derrubadas na 007) e
--     grants de anon (008 era band-aid de PROD antiga) — o estado que vale é
--     o do lockdown 017: anon sem nada.
--
-- Idempotente/replay-safe: create table if not exists / add column if not
-- exists / create index if not exists / create or replace function /
-- drop policy if exists + create policy. Roda num banco limpo pós-0029 E
-- num banco que já rodou esta própria migration.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- (A) OFICINAS = SUPERSET DO TOTEM
--     Colunas do Totem (002/bootstrap) que o Sistema ainda não tem.
--     Mesmos tipos/defaults do Totem. Aditivo: nada existente é alterado.
-- ---------------------------------------------------------------------
alter table public.oficinas
  add column if not exists endereco                text,
  add column if not exists responsavel             varchar(120),
  add column if not exists capacidade_boxes        int          not null default 10,
  add column if not exists funcionarios_ativos     int          not null default 1,
  add column if not exists horas_dia_disponivel    numeric(4,2) not null default 8.8,
  add column if not exists hora_homem_venda        numeric(10,2) not null default 85.00,
  add column if not exists hora_homem_custo        numeric(10,2) not null default 28.00,
  add column if not exists meta_faturamento_mensal numeric(12,2) default 120000.00,
  add column if not exists meta_margem_liquida     numeric(5,2)  default 20.00,
  add column if not exists meta_retrabalho_max     numeric(5,2)  default 5.00,
  add column if not exists meta_prazo_max_dias     int           default 35,
  add column if not exists meta_ticket_medio       numeric(10,2) default 4000.00,
  add column if not exists prazo_seguradora_dias   int           default 30,
  add column if not exists prazo_particular_dias   int           default 0,
  add column if not exists multa_atraso_pct        numeric(5,2)  default 2.00,
  add column if not exists juros_mensal_pct        numeric(5,2)  default 1.00,
  add column if not exists desconto_avista_pct     numeric(5,2)  default 5.00,
  add column if not exists asaas_customer_id       varchar(60),
  add column if not exists asaas_subscription_id   varchar(60);

-- ---------------------------------------------------------------------
-- (B) USER_OFICINAS — compatibilidade do check de role
--     Sistema (0001):  role in ('dono','gerente','operario','contador')
--     Totem   (002):   role in ('dono','gerente','operario','contador')
--     IDÊNTICOS -> NO-OP documentado. Nenhum DDL necessário.
-- ---------------------------------------------------------------------

-- ---------------------------------------------------------------------
-- (C1) FUNCIONARIOS (bootstrap 000, estado final pós-007/017)
-- ---------------------------------------------------------------------
create table if not exists public.funcionarios (
  id           uuid primary key default gen_random_uuid(),
  nome         varchar(100) not null,
  cargo        varchar(50)  not null,
  nivel_acesso varchar(20)  default 'Nível C',
  ativo        boolean      default true,
  oficina_id   uuid not null references public.oficinas(id)
);

create index if not exists idx_funcionarios_oficina on public.funcionarios(oficina_id);

-- ---------------------------------------------------------------------
-- (C2) ORDENS_SERVICO (bootstrap 000 + 003 + 005 + 015 + 016, consolidado)
--      placa SEM unique total (a 005 trocou pela unique PARCIAL abaixo).
-- ---------------------------------------------------------------------
create table if not exists public.ordens_servico (
  id              uuid primary key default gen_random_uuid(),
  placa           varchar(7)   not null,
  modelo_veiculo  varchar(100) not null,
  status_geral    varchar(50)  default 'Aguardando Produção',
  data_entrada    timestamp    default now(),
  oficina_id      uuid not null references public.oficinas(id),
  -- 003 (campos MVP da OS):
  data_prometida  date,
  tipo_cliente    text,
  valor_orcamento numeric(12,2),
  ref_externa     text,
  etapa_atual     text,
  bloqueado       boolean not null default false,
  motivo_bloqueio text,
  -- 015 (contato do cliente -> ponte Delta/WhatsApp):
  cliente_nome     text,
  cliente_whatsapp text,
  -- 016 (chassi):
  chassi          text
);

-- replay-safe: se a tabela veio de um bootstrap antigo, garante as colunas
alter table public.ordens_servico
  add column if not exists data_prometida   date,
  add column if not exists tipo_cliente     text,
  add column if not exists valor_orcamento  numeric(12,2),
  add column if not exists ref_externa      text,
  add column if not exists etapa_atual      text,
  add column if not exists bloqueado        boolean not null default false,
  add column if not exists motivo_bloqueio  text,
  add column if not exists cliente_nome     text,
  add column if not exists cliente_whatsapp text,
  add column if not exists chassi           text;

-- CHECKs (003 + 005), padrão drop+add (idempotente)
alter table public.ordens_servico drop constraint if exists chk_os_tipo_cliente;
alter table public.ordens_servico add constraint chk_os_tipo_cliente
  check (tipo_cliente is null or tipo_cliente in
    ('seguradora','cooperativa','particular'));

alter table public.ordens_servico drop constraint if exists chk_os_etapa_atual;
alter table public.ordens_servico add constraint chk_os_etapa_atual
  check (etapa_atual is null or etapa_atual in
    ('Desmontagem','Funilaria','Preparacao','Pintura',
     'Polimento','Montagem','Qualidade','Entrega'));

alter table public.ordens_servico drop constraint if exists chk_os_motivo_bloqueio;
alter table public.ordens_servico add constraint chk_os_motivo_bloqueio
  check (motivo_bloqueio is null or motivo_bloqueio in
    ('aguardando_peca','em_outro_setor','aguardando_aprovacao','aguardando_cura'));

alter table public.ordens_servico
  alter column status_geral set default 'Aguardando Produção';

alter table public.ordens_servico drop constraint if exists chk_os_status_geral;
alter table public.ordens_servico add constraint chk_os_status_geral
  check (status_geral in
    ('Aguardando Produção','Em Produção','Pronto para Entrega','Entregue'));

-- REGRA DE PLACA (005) — preservada EXATAMENTE: uma OS ATIVA por placa por
-- oficina; carro entregue pode voltar e abrir OS nova.
alter table public.ordens_servico drop constraint if exists ordens_servico_placa_key;
create unique index if not exists uq_os_placa_ativa
  on public.ordens_servico (oficina_id, placa)
  where status_geral <> 'Entregue';

-- Índices (bootstrap + 003 + 015)
create index if not exists idx_ordens_servico_oficina     on public.ordens_servico(oficina_id);
create index if not exists idx_ordens_servico_placa_upper on public.ordens_servico(upper(placa::text));
create index if not exists idx_os_data_prometida          on public.ordens_servico(data_prometida);
create index if not exists idx_os_etapa_atual             on public.ordens_servico(etapa_atual);
create index if not exists idx_os_cliente_nome            on public.ordens_servico(cliente_nome);

-- ---------------------------------------------------------------------
-- (D) ELO DO BANCO ÚNICO (novo — doc integracao-sistema-totem.md §3.3):
--     LINKAR, não fundir. FK nullable, 1:1 lógico, ON DELETE SET NULL
--     (apagar a OS comercial não derruba a OS de pátio).
-- ---------------------------------------------------------------------
alter table public.ordens_servico
  add column if not exists os_comercial_id uuid references public.os_comercial(id) on delete set null;

create index if not exists idx_ordens_servico_os_comercial
  on public.ordens_servico(os_comercial_id);

-- ---------------------------------------------------------------------
-- (C3) APONTAMENTOS (bootstrap 000 + 006 + 012 + 013, consolidado)
-- ---------------------------------------------------------------------
create table if not exists public.apontamentos (
  id                uuid primary key default gen_random_uuid(),
  ordem_servico_id  uuid references public.ordens_servico(id),
  nome_funcionario  varchar(100) not null,
  cargo_funcionario varchar(50)  not null,
  hora_inicio       timestamp default now(),
  hora_fim          timestamp,
  status_tarefa     varchar(50) default 'Em andamento',
  etapa             varchar(50),
  motivo_pausa      varchar(50),
  pausado_em        timestamp,
  tempo_pausado_seg integer default 0,
  oficina_id        uuid not null references public.oficinas(id),
  -- 006 (marca "tem correção do admin"):
  editado_admin     boolean not null default false,
  -- 012 (retrabalho + complexidade):
  retrabalho        boolean not null default false,
  complexidade      text    not null default 'simples',
  -- 013 (sinal explícito de etapa concluída):
  etapa_concluida   boolean not null default false
);

alter table public.apontamentos
  add column if not exists editado_admin   boolean not null default false,
  add column if not exists retrabalho      boolean not null default false,
  add column if not exists complexidade    text    not null default 'simples',
  add column if not exists etapa_concluida boolean not null default false;

alter table public.apontamentos drop constraint if exists chk_etapa_valida;
alter table public.apontamentos add constraint chk_etapa_valida
  check (etapa is null or etapa in
    ('Orcamento','AguardandoPeca','Desmontagem','Funilaria','Preparacao',
     'Pintura','Polimento','Montagem','Qualidade','Entrega','Outros'));

alter table public.apontamentos drop constraint if exists chk_complexidade_valida;
alter table public.apontamentos add constraint chk_complexidade_valida
  check (complexidade in ('simples','medio','complexo'));

-- Índices (bootstrap; o par duplicado do bootstrap virou UM só — ver relatório)
create index if not exists idx_apontamentos_oficina            on public.apontamentos(oficina_id);
create index if not exists idx_apontamentos_etapa              on public.apontamentos(etapa);
create index if not exists idx_apontamentos_funcionario_status on public.apontamentos(nome_funcionario, status_tarefa);
-- FK sem índice (padrão advisors do Sistema, 0024-B; as views 2b vão agregar por OS):
create index if not exists idx_apontamentos_ordem_servico      on public.apontamentos(ordem_servico_id);

-- 014 (OS como Container): no máximo 1 'Em andamento' por (oficina, operário)
create unique index if not exists uq_apontamento_ativo_por_operario
  on public.apontamentos (oficina_id, nome_funcionario)
  where status_tarefa = 'Em andamento';

-- ---------------------------------------------------------------------
-- (C4) PONTOS_ELETRONICOS (bootstrap 000)
-- ---------------------------------------------------------------------
create table if not exists public.pontos_eletronicos (
  id                uuid primary key default gen_random_uuid(),
  nome_funcionario  varchar(120) not null,
  cargo_funcionario varchar(60),
  tipo              varchar(20) not null,
  registrado_em     timestamp not null default now(),
  observacao        text,
  oficina_id        uuid not null references public.oficinas(id)
);

create index if not exists idx_pontos_eletronicos_oficina on public.pontos_eletronicos(oficina_id);
create index if not exists idx_pontos_funcionario_data    on public.pontos_eletronicos(nome_funcionario, registrado_em desc);
create index if not exists idx_pontos_tipo                on public.pontos_eletronicos(tipo);

-- ---------------------------------------------------------------------
-- (C5) APONTAMENTO_CORRECOES (010 — trilha APPEND-ONLY, auditável)
-- ---------------------------------------------------------------------
create table if not exists public.apontamento_correcoes (
  id              uuid primary key default gen_random_uuid(),
  apontamento_id  uuid not null references public.apontamentos(id) on delete cascade,
  oficina_id      uuid not null,                      -- carimbado pelo trigger do JWT
  admin_user_id   uuid not null default auth.uid(),   -- QUEM corrigiu
  corrigido_em    timestamptz not null default now(), -- QUANDO (relógio do servidor)
  acao            text not null check (acao in ('ajustar_fim','descartar','confirmar')),
  valor_original  jsonb,
  valor_corrigido jsonb,
  motivo          text not null check (length(btrim(motivo)) > 0),
  motivo_codigo   text check (motivo_codigo in
                    ('esqueceu_parar','saiu_sem_registrar','erro_toque','outro'))
);

create index if not exists idx_apont_correcoes_apont   on public.apontamento_correcoes(apontamento_id);
create index if not exists idx_apont_correcoes_oficina on public.apontamento_correcoes(oficina_id);

-- ---------------------------------------------------------------------
-- (F1) TRIGGERS de carimbo de oficina_id — REUSA public.set_oficina_id_from_jwt
--      (Sistema 0003, search_path fixo na 0006). Nome trg_set_oficina_id é o do
--      Totem (009/010); trigger é por-tabela, sem colisão com o Sistema.
-- ---------------------------------------------------------------------
drop trigger if exists trg_set_oficina_id on public.funcionarios;
create trigger trg_set_oficina_id before insert on public.funcionarios
  for each row execute function public.set_oficina_id_from_jwt();

drop trigger if exists trg_set_oficina_id on public.ordens_servico;
create trigger trg_set_oficina_id before insert on public.ordens_servico
  for each row execute function public.set_oficina_id_from_jwt();

drop trigger if exists trg_set_oficina_id on public.apontamentos;
create trigger trg_set_oficina_id before insert on public.apontamentos
  for each row execute function public.set_oficina_id_from_jwt();

drop trigger if exists trg_set_oficina_id on public.pontos_eletronicos;
create trigger trg_set_oficina_id before insert on public.pontos_eletronicos
  for each row execute function public.set_oficina_id_from_jwt();

drop trigger if exists trg_set_oficina_id on public.apontamento_correcoes;
create trigger trg_set_oficina_id before insert on public.apontamento_correcoes
  for each row execute function public.set_oficina_id_from_jwt();

-- ---------------------------------------------------------------------
-- (F2) RLS: enable + FORCE em todas as tabelas novas
-- ---------------------------------------------------------------------
alter table public.funcionarios          enable row level security;
alter table public.funcionarios          force  row level security;
alter table public.ordens_servico        enable row level security;
alter table public.ordens_servico        force  row level security;
alter table public.apontamentos          enable row level security;
alter table public.apontamentos          force  row level security;
alter table public.pontos_eletronicos    enable row level security;
alter table public.pontos_eletronicos    force  row level security;
alter table public.apontamento_correcoes enable row level security;
alter table public.apontamento_correcoes force  row level security;

-- ---------------------------------------------------------------------
-- (F3) POLICIES — estado FINAL do lockdown do Totem (007/017: anon SEM
--      policy nenhuma; só isolamento por oficina p/ authenticated), no
--      padrão otimizado do Sistema ((select auth.jwt()) — advisors 0024-A).
--      oficinas/user_oficinas: policies do Sistema (0023/0024) permanecem
--      como estão — NÃO recriar oficina_isolation_self /
--      user_ve_proprios_vinculos / auth_admin_read_user_oficinas do Totem.
-- ---------------------------------------------------------------------
drop policy if exists "oficina_isolation_funcionarios" on public.funcionarios;
create policy "oficina_isolation_funcionarios"
  on public.funcionarios for all to authenticated
  using      (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

drop policy if exists "oficina_isolation_ordens_servico" on public.ordens_servico;
create policy "oficina_isolation_ordens_servico"
  on public.ordens_servico for all to authenticated
  using      (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

drop policy if exists "oficina_isolation_apontamentos" on public.apontamentos;
create policy "oficina_isolation_apontamentos"
  on public.apontamentos for all to authenticated
  using      (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

drop policy if exists "oficina_isolation_pontos" on public.pontos_eletronicos;
create policy "oficina_isolation_pontos"
  on public.pontos_eletronicos for all to authenticated
  using      (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid)
  with check (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

-- correções: leitura da própria oficina; INSERT só gerente/dono (claim
-- oficina_role — emitido pelo hook unificado 0027). Sem UPDATE/DELETE =
-- append-only: a trilha nunca é alterada nem apagada.
drop policy if exists "correcoes_isolation_select" on public.apontamento_correcoes;
create policy "correcoes_isolation_select"
  on public.apontamento_correcoes for select to authenticated
  using (oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid);

drop policy if exists "correcoes_insert_admin" on public.apontamento_correcoes;
create policy "correcoes_insert_admin"
  on public.apontamento_correcoes for insert to authenticated
  with check (
    oficina_id = (((select auth.jwt()) ->> 'oficina_id'))::uuid
    and ((select auth.jwt()) ->> 'oficina_role') in ('gerente','dono')
  );

-- ---------------------------------------------------------------------
-- (E) RPCs DO TOTEM (011 + 014 + 017 fold) — RELÓGIO DO SERVIDOR.
--     SECURITY DEFINER -> o RLS não filtra sozinho: cada função restringe no
--     WHERE à oficina do JWT. search_path fixo (public, pg_temp) — defesa
--     contra hijack em SECURITY DEFINER. Sem oficina no JWT -> no-op seguro.
-- ---------------------------------------------------------------------

-- (E1) PAUSAR — pausado_em = now() do servidor (011)
create or replace function public.fn_pausar_apontamento(
  p_id uuid,
  p_motivo text
)
returns public.apontamentos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_oficina uuid := (auth.jwt() ->> 'oficina_id')::uuid;
  v_row public.apontamentos;
begin
  if v_oficina is null then
    return null;  -- sem oficina no JWT: no-op seguro (não vaza, não grava)
  end if;

  update public.apontamentos
     set status_tarefa = 'Pausado',
         motivo_pausa  = p_motivo,
         pausado_em    = now()           -- <<< relógio do SERVIDOR
   where id = p_id
     and oficina_id = v_oficina          -- isolamento explícito (SECURITY DEFINER)
     and status_tarefa = 'Em andamento'  -- só pausa o que está rodando
  returning * into v_row;

  return v_row;  -- NULL se nada bateu (outra oficina / não estava em andamento)
end;
$$;

-- (E2) RETOMAR — acumula a janela de pausa com epoch do servidor (011)
create or replace function public.fn_retomar_apontamento(
  p_id uuid
)
returns public.apontamentos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_oficina uuid := (auth.jwt() ->> 'oficina_id')::uuid;
  v_row public.apontamentos;
begin
  if v_oficina is null then
    return null;
  end if;

  update public.apontamentos
     set tempo_pausado_seg =
           coalesce(tempo_pausado_seg, 0)
           + greatest(0, floor(extract(epoch from (now() - pausado_em)))::int),  -- <<< servidor
         status_tarefa = 'Em andamento',
         motivo_pausa  = null,
         pausado_em    = null
   where id = p_id
     and oficina_id = v_oficina
     and status_tarefa = 'Pausado'
     and pausado_em is not null
  returning * into v_row;

  return v_row;
end;
$$;

-- (E3) FINALIZAR — versão FINAL da 017 (fold do sinal etapa_concluida).
--      A assinatura antiga (uuid) da 011 NÃO entra (a 017 a dropou; manter as
--      duas deixaria a chamada do PostgREST ambígua). Drop defensivo:
drop function if exists public.fn_finalizar_apontamento(uuid);

create or replace function public.fn_finalizar_apontamento(
  p_id uuid,
  p_etapa_concluida boolean default null
)
returns public.apontamentos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_oficina uuid := (auth.jwt() ->> 'oficina_id')::uuid;
  v_row public.apontamentos;
begin
  if v_oficina is null then
    return null;  -- sem oficina no JWT: no-op seguro
  end if;

  update public.apontamentos
     set tempo_pausado_seg =
           coalesce(tempo_pausado_seg, 0)
           + case
               when status_tarefa = 'Pausado' and pausado_em is not null
               then greatest(0, floor(extract(epoch from (now() - pausado_em)))::int)
               else 0
             end,
         status_tarefa   = 'Finalizado',
         hora_fim        = now(),          -- <<< relógio do SERVIDOR
         pausado_em      = null,
         etapa_concluida = coalesce(p_etapa_concluida, etapa_concluida)
   where id = p_id
     and oficina_id = v_oficina
     and status_tarefa in ('Em andamento', 'Pausado')
  returning * into v_row;

  return v_row;
end;
$$;

-- (E4) INICIAR — OS como Container: 1 apontamento ativo por operário (014).
--      Pausa o ativo anterior DO MESMO operário; guard anti FK cross-tenant.
create or replace function public.fn_iniciar_apontamento(
  p_os_id        uuid,
  p_nome         text,
  p_cargo        text,
  p_etapa        text,
  p_retrabalho   boolean,
  p_complexidade text
)
returns public.apontamentos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_oficina uuid := (auth.jwt() ->> 'oficina_id')::uuid;
  v_row public.apontamentos;
begin
  if v_oficina is null then
    return null;  -- sem oficina no JWT: no-op seguro (não vaza, não grava)
  end if;

  -- GUARD multi-tenant: a OS precisa ser DESTA oficina (integridade cross-tenant)
  if not exists (
    select 1 from public.ordens_servico
     where id = p_os_id and oficina_id = v_oficina
  ) then
    return null;
  end if;

  -- (a) pausa o(s) 'Em andamento' DESTE operário NESTA oficina (server now())
  update public.apontamentos
     set status_tarefa = 'Pausado',
         motivo_pausa  = 'troca_tarefa',
         pausado_em    = now()
   where oficina_id       = v_oficina
     and nome_funcionario = p_nome
     and status_tarefa    = 'Em andamento';

  -- (b) cria o novo apontamento. oficina_id EXPLÍCITO (defesa dupla, além do
  --     trigger). hora_inicio vem do DEFAULT now() (servidor).
  insert into public.apontamentos (
    oficina_id, ordem_servico_id, nome_funcionario, cargo_funcionario,
    status_tarefa, etapa, retrabalho, complexidade, tempo_pausado_seg
  ) values (
    v_oficina, p_os_id, p_nome, p_cargo,
    'Em andamento', p_etapa, p_retrabalho, p_complexidade, 0
  )
  returning * into v_row;

  -- (c) "último que iniciou vence": alinha a coluna do kanban da OS
  update public.ordens_servico
     set etapa_atual = p_etapa
   where id = p_os_id
     and oficina_id = v_oficina;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------
-- (G) GRANTS — estado FINAL do lockdown 017.
--     Modelo de auth do device: o totem loga (DeviceAuthGate) = authenticated
--     com oficina_id no JWT. anon = ZERO (os grants de anon do bootstrap/008
--     eram o modelo antigo de PROD single-tenant, descartado).
--     Os default privileges do Supabase dão ALL a anon/authenticated em tabela
--     nova — por isso o revoke explícito abaixo é necessário, não decorativo.
--     oficinas/user_oficinas: grants intocados (governados pelo Sistema).
-- ---------------------------------------------------------------------

-- anon: nada, em nenhuma tabela nova
revoke all privileges on table public.funcionarios          from anon;
revoke all privileges on table public.ordens_servico        from anon;
revoke all privileges on table public.apontamentos          from anon;
revoke all privileges on table public.pontos_eletronicos    from anon;
revoke all privileges on table public.apontamento_correcoes from anon;

-- authenticated: zera e concede o MÍNIMO que o app usa (mapa da 017):
--   SELECT nas 5; INSERT/UPDATE em ordens_servico, funcionarios, apontamentos;
--   INSERT em pontos_eletronicos e apontamento_correcoes. Sem DELETE em nada.
revoke all privileges on table public.funcionarios          from authenticated;
revoke all privileges on table public.ordens_servico        from authenticated;
revoke all privileges on table public.apontamentos          from authenticated;
revoke all privileges on table public.pontos_eletronicos    from authenticated;
revoke all privileges on table public.apontamento_correcoes from authenticated;

grant select, insert, update on public.funcionarios          to authenticated;
grant select, insert, update on public.ordens_servico        to authenticated;
grant select, insert, update on public.apontamentos          to authenticated;
grant select, insert         on public.pontos_eletronicos    to authenticated;
grant select, insert         on public.apontamento_correcoes to authenticated;

-- RPCs: EXECUTE só para authenticated (017 tirou o anon; default do Postgres
-- concede EXECUTE a PUBLIC em função nova — revogar é necessário).
revoke execute on function public.fn_pausar_apontamento(uuid, text)  from public, anon;
revoke execute on function public.fn_retomar_apontamento(uuid)       from public, anon;
revoke execute on function public.fn_finalizar_apontamento(uuid, boolean) from public, anon;
revoke execute on function public.fn_iniciar_apontamento(uuid, text, text, text, boolean, text) from public, anon;

grant execute on function public.fn_pausar_apontamento(uuid, text)   to authenticated;
grant execute on function public.fn_retomar_apontamento(uuid)        to authenticated;
grant execute on function public.fn_finalizar_apontamento(uuid, boolean) to authenticated;
grant execute on function public.fn_iniciar_apontamento(uuid, text, text, text, boolean, text) to authenticated;

commit;

-- Fim da Migration 0030
