# Banco Único — Fase A: relatório da migration 0030 (Totem nasce no banco do Gestão)

> **Decisão do fundador (2026-07-21):** o Eita Totem mora no MESMO banco Supabase do
> Eita Gestão (banco único = o TESTE do Gestão, ref `zivdqykrppatcgdezvqu`). Não há
> oficina piloto rodando o Totem — os dados do Totem antigo foram **descartados**;
> o schema nasce **limpo** no banco do Gestão.
>
> Arquivos desta fase (só ARQUIVOS — nada foi aplicado em banco):
> - `supabase/migrations/20260601003000_totem_banco_unico.sql`
> - `supabase/rollbacks/0030_rollback.sql`
> - este relatório
>
> Fonte fiel do schema do Totem: `C:\Users\Eliel\Documents\GDelta-Totem\supabase\test-setup\000_bootstrap_test.sql` + migrations `001..017` (repo READ-ONLY nesta fase).
> Desenho da integração: `docs/design/integracao-sistema-totem.md` (§3.1 superset, §3.2 hook, §3.3 elo).

---

## 1. De-para — o que na 0030 veio de qual migration do Totem

| Bloco da 0030 | Objeto | Origem no Totem | Observação |
|---|---|---|---|
| A | 19 colunas novas em `oficinas` (endereco, responsavel, capacidade_boxes, funcionarios_ativos, horas_dia_disponivel, hora_homem_venda/custo, meta_*, prazo_*, multa/juros/desconto, asaas_*) | `002_multi_tenant.sql` / bootstrap `000` | Mesmos tipos/defaults do Totem. `ADD COLUMN IF NOT EXISTS`; nenhuma coluna do Sistema alterada. |
| B | check de role em `user_oficinas` | `002` | **No-op documentado**: Sistema (0001) e Totem (002) têm o MESMO conjunto `('dono','gerente','operario','contador')`. Nenhum DDL. |
| C1 | `funcionarios` + `idx_funcionarios_oficina` | bootstrap `000` | — |
| C2 | `ordens_servico` (colunas base) | bootstrap `000` | `placa` **sem** UNIQUE total (ver 005 abaixo). |
| C2 | `data_prometida, tipo_cliente, valor_orcamento, ref_externa, etapa_atual, bloqueado, motivo_bloqueio` + checks `chk_os_tipo_cliente/etapa_atual/motivo_bloqueio` + `idx_os_data_prometida/idx_os_etapa_atual` | `003_campos_os_mvp.sql` | — |
| C2 | check `chk_os_status_geral` (4 valores) + default + **unique parcial `uq_os_placa_ativa` em `(oficina_id, placa) WHERE status_geral <> 'Entregue'`** | `005_status_os_e_placa_parcial.sql` | Regra de placa preservada EXATAMENTE (1 OS ativa por placa/oficina; entregue pode voltar). |
| C2 | `cliente_nome, cliente_whatsapp` + `idx_os_cliente_nome` | `015_cliente_contato.sql` | Ponte Delta/WhatsApp. |
| C2 | `chassi` | `016_chassi_os.sql` | — |
| D | `ordens_servico.os_comercial_id uuid REFERENCES os_comercial(id) ON DELETE SET NULL` + `idx_ordens_servico_os_comercial` | **NOVO** (não existe no Totem) | Decisão §3.3 do doc de integração: LINKAR, não fundir. 1:1 lógico, nullable. |
| C3 | `apontamentos` (colunas base + `chk_etapa_valida`) | bootstrap `000` / `002` | — |
| C3 | `editado_admin` | `006_correcao_anomalias_admin.sql` (parte 1) | O grant destrutivo da parte 2 da 006 NÃO entra (superado pela 010/017). |
| C3 | `retrabalho`, `complexidade` + `chk_complexidade_valida` | `012_retrabalho_complexidade.sql` | — |
| C3 | `etapa_concluida` | `013_etapa_concluida.sql` | — |
| C3 | `uq_apontamento_ativo_por_operario` (parcial: 1 'Em andamento' por operário/oficina) | `014_os_container.sql` (parte 3) | Rede de segurança do "OS como Container". |
| C4 | `pontos_eletronicos` + 3 índices | bootstrap `000` | — |
| C5 | `apontamento_correcoes` (append-only) + 2 índices | `010_apontamento_correcoes.sql` | — |
| F1 | triggers `trg_set_oficina_id` (before insert, 5 tabelas) | `009` (parte A) / `010` | **REUSA** `public.set_oficina_id_from_jwt` do Sistema (0003, hardened 0006). A função do Totem NÃO é recriada. |
| F2 | RLS enable + FORCE nas 5 tabelas | `001` / `002` / `010` | Padrão dos dois produtos. |
| F3 | policies `oficina_isolation_funcionarios/ordens_servico/apontamentos/pontos`, `correcoes_isolation_select`, `correcoes_insert_admin` | `002` / `010`, consolidadas pós-`007`/`017` | Reescritas no padrão otimizado do Sistema `((select auth.jwt()))` (advisors 0024-A). `correcoes_insert_admin` lê o claim `oficina_role` — emitido pelo hook unificado 0027. |
| E1/E2 | `fn_pausar_apontamento`, `fn_retomar_apontamento` | `011_relogio_servidor.sql` | Relógio do SERVIDOR (`now()` do banco), SECURITY DEFINER + WHERE oficina do JWT + `search_path = public, pg_temp`. |
| E3 | `fn_finalizar_apontamento(uuid, boolean default null)` | `017` (fold do `etapa_concluida` sobre a 011) | Assinatura antiga `(uuid)` dropada defensivamente (PostgREST ambíguo com as duas). |
| E4 | `fn_iniciar_apontamento(...)` | `014` (parte 2) | Guard anti FK cross-tenant + auto-pausa `troca_tarefa` + "último que iniciou vence" na `etapa_atual`. |
| G | grants: anon = ZERO nas 5 tabelas; authenticated = mínimo (SELECT nas 5; INSERT/UPDATE em os/funcionarios/apontamentos; INSERT em pontos e correcoes); RPCs EXECUTE só authenticated | `017_lockdown_final.sql` | Estado FINAL do lockdown. Ver §3 sobre o modelo de auth do device. |

## 2. O que foi deliberadamente EXCLUÍDO — e por quê

| Item do Totem | Por que NÃO entra na 0030 |
|---|---|
| **Hook da 009 (parte B)** — `custom_access_token_hook` do Totem (`oficina_id`+`oficina_role`) | O banco já tem o **HOOK UNIFICADO da 0027**, que emite os 3 claims (`oficina_id`+`user_role`+`oficina_role`). Recriar o do Totem sobrescreveria o unificado e quebraria o claim do Sistema em silêncio (risco nº 1 do doc §3.2). Proibido criar/substituir hook nesta migration. |
| Grants/policy do hook (`grant select on user_oficinas to supabase_auth_admin`, policy `auth_admin_read_user_oficinas`) | Já cobertos pela 0001 do Sistema (policy `auth_admin_le_user_oficinas` + grant). Duplicar criaria uma policy redundante com outro nome. |
| `oficinas` / `user_oficinas` (CREATE TABLE), trigger `trg_oficinas_atualizado`, função `set_atualizado_em` | Já existem no Sistema (0001/0006). O Totem convive com elas; só o superset de colunas entra. |
| Policies do Totem em `oficinas`/`user_oficinas` (`oficina_isolation_self`, `user_ve_proprios_vinculos`) | O Sistema já governa essas tabelas com `oficinas_select_self`/`oficinas_update_admin` (0023/0024) e `user_oficinas_self`. As do Totem seriam duplicatas permissivas concorrentes (e `oficina_isolation_self` FOR ALL reabriria escrita que a 0023 restringiu a dono/gerente). |
| Função `set_oficina_id_from_jwt` do Totem (009 parte A) | Mesma lógica já existe no Sistema (0003), endurecida com `search_path` fixo (0006). A 0030 **reusa** — só cria os triggers. |
| Policies abertas de `anon` do bootstrap ("anon pode ler …", `pontos_select_all/insert_all`) | Derrubadas pela própria 007 do Totem. O estado que vale é o lockdown final (017): anon sem policy nenhuma. |
| Grants de `anon` (bootstrap opção A e `008_prod_restore_anon_grants`) | Modelo antigo da PROD single-tenant (totem sem login). No banco único o device **loga** (= `authenticated` com `oficina_id` no JWT); a 017 zerou o anon. A 0030 nasce direto no estado final. |
| Grants intermediários das 004/006 (parte 2) | Superados pelo mapa mínimo da 017 (que já os consolida: INSERT/UPDATE em os/funcionarios/apontamentos, sem DELETE). |
| Limpeza de dados da 014 (parte 1) e normalização da 005 (passo 0) | Eram saneamento de dados legados do banco do Totem. Aqui não há dados (descartados por decisão do fundador) — nada a limpar. |
| Índice duplicado do bootstrap (`idx_apontamentos_status_funcionario`) | O bootstrap de teste espelhava uma anomalia de prod: **dois índices idênticos** em `(nome_funcionario, status_tarefa)`. A 0030 cria só `idx_apontamentos_funcionario_status`. |
| Seeds ("Oficina Demo", funcionários/OS de exemplo) | Dados descartáveis; o banco do Gestão tem suas próprias oficinas reais de teste. |
| `os_ref`/`totem_sync_status` como contrato de API | Scaffold da era dois-bancos (0009 do Sistema); permanecem na `os_comercial` mas o elo oficial é `os_comercial_id` (doc §3.3). Nenhum DDL. |
| Revoke de `anon` em `oficinas`/`user_oficinas` (017 parte 1) | Não replicado: os grants dessas duas tabelas são governados pelo Sistema, que nunca revogou os default privileges nelas. Inócuo na prática — RLS enable+FORCE sem policy de `anon` já bloqueia qualquer acesso. Opcional endurecer numa migration futura do Sistema (cinto-e-suspensório do estado final do Totem). |

**Adição deliberada (não existia no Totem):** `idx_apontamentos_ordem_servico` — índice na FK `apontamentos.ordem_servico_id`, seguindo o padrão dos advisors do Sistema (0024-B); as views de tempo real (Fase 5) agregam por OS.

## 3. Decisões de redação

1. **Estado final consolidado, não replay**: a 0030 materializa o pós-017 numa passada. Não há dados legados, então os passos de UPDATE/limpeza das migrations do Totem não têm o que sanear.
2. **Auth do device**: preservado o modelo FINAL do Totem (017) — o totem roda logado (DeviceAuthGate) como `authenticated` com `oficina_id` no JWT; `anon` não tem grant, policy nem EXECUTE em nada do Totem. Os revokes explícitos são necessários porque os default privileges do Supabase dão ALL a anon/authenticated em tabela nova e EXECUTE a PUBLIC em função nova.
3. **Policies no padrão otimizado**: os corpos vieram do Totem, mas com `((select auth.jwt()) ->> 'oficina_id')` (1 avaliação por query — advisors 0024-A), para o banco único já nascer sem WARN `auth_rls_initplan`.
4. **Nomes verificados contra colisão** (grep nas 0001–0028 do Sistema): nenhuma tabela, índice (`idx_*`/`uq_*`), função (`fn_*`) ou policy da 0030 colide com objeto existente. Triggers `trg_set_oficina_id` são por-tabela (tabelas novas) — sem colisão.
5. **`timestamp` sem fuso preservado** em `ordens_servico`/`apontamentos`/`pontos_eletronicos` (fidelidade ao schema do Totem; o app do Totem depende desse formato). `apontamento_correcoes` usa `timestamptz` como no original 010.
6. **Rollback estrito** (0030_rollback.sql): dropa RPCs → tabelas (dependentes primeiro) → 19 colunas de `oficinas`. Não toca em NADA do Sistema; check de role não foi alterado, logo não é revertido.

## 4. Checklist de aplicação no TESTE (SQL editor)

> Alvo: **TESTE do Gestão** (`zivdqykrppatcgdezvqu`). PROD só com OK explícito do fundador, confirmando o ref em voz alta. Nunca aplicar no banco do Totem antigo.

- [ ] **Pré**: confirmar que 0001..0029 estão aplicadas (em especial 0027 — hook unificado). `select proname from pg_proc where proname = 'custom_access_token_hook';`
- [ ] **Pré**: confirmar no painel Authentication → Hooks → Custom Access Token que o hook registrado é `public.custom_access_token_hook` (o unificado — um registro serve os dois produtos).
- [ ] Rodar `20260601003000_totem_banco_unico.sql` inteiro no SQL editor.
- [ ] **Replay-safe**: rodar a MESMA migration de novo — deve terminar sem erro (idempotência provada).
- [ ] **Verificação de schema**:
  - `select count(*) from information_schema.columns where table_name='oficinas';` — deve incluir as 19 novas (ex.: `capacidade_boxes`, `hora_homem_venda`, `asaas_customer_id`).
  - 5 tabelas novas existem; `ordens_servico.os_comercial_id` presente com FK para `os_comercial`.
  - `select indexname from pg_indexes where tablename='ordens_servico';` — inclui `uq_os_placa_ativa` (parcial) e `idx_ordens_servico_os_comercial`.
- [ ] **RLS**: `select relname, relrowsecurity, relforcerowsecurity from pg_class where relname in ('funcionarios','ordens_servico','apontamentos','pontos_eletronicos','apontamento_correcoes');` — tudo `true/true`.
- [ ] **GATE 1 — 3 claims no JWT**: logar com um usuário real e decodificar o access token: `oficina_id` + `user_role` + `oficina_role` presentes simultaneamente, com o mesmo valor de papel em `user_role`/`oficina_role`. **Nada avança sem isto.**
- [ ] **GATE 2 — login duplo**: login no **Sistema** (lê `user_role`) e no **Totem** (lê `oficina_role`) funcionando com o MESMO hook, no mesmo banco.
- [ ] **Isolamento**: com 2 oficinas de teste, oficina A não lê `ordens_servico`/`apontamentos` de B; INSERT em `ordens_servico` sem `oficina_id` explícito recebe o da JWT (trigger).
- [ ] **RPCs**: `fn_iniciar_apontamento` cria apontamento e pausa o anterior do mesmo operário; `fn_finalizar_apontamento` grava `hora_fim` com hora do servidor; chamada como `anon` falha (sem EXECUTE).
- [ ] **Regra de placa**: 2ª OS ativa com a mesma placa na mesma oficina → erro de unicidade; após `status_geral='Entregue'`, nova OS da mesma placa passa.
- [ ] **Advisors**: rodar Security + Performance Advisor — zero WARN novo (policies já nascem otimizadas).
- [ ] Registrar o resultado e só então discutir PROD com o fundador.

## 5. Dúvidas encontradas e como foram resolvidas

1. **Check de role do `user_oficinas`** — conferido caractere a caractere: idêntico nos dois produtos → no-op documentado (blocos B da migration e §1 aqui).
2. **Grants de `anon`** (bootstrap dava SELECT/INSERT ao anon) — resolvido pelo estado FINAL: a 017 zera o anon e declara "device = authenticated". A 0030 segue a 017; a 008 era band-aid da PROD antiga, descartada junto com os dados.
3. **Duas assinaturas de `fn_finalizar_apontamento`** — a 017 dropou `(uuid)` e criou `(uuid, boolean default null)`. A 0030 cria só a final, com drop defensivo da antiga (idempotência + PostgREST sem ambiguidade).
4. **Índice duplicado do bootstrap** — anomalia espelhada de prod; criado apenas um dos dois (documentado no §2).
5. **Policies de `oficinas`/`user_oficinas` do Totem** — NÃO recriadas: colidiriam em intenção (não em nome) com as do Sistema 0023, reabrindo escrita de oficina para papéis não-admin. O Totem, no banco único, passa a viver sob as policies do Sistema nessas duas tabelas (leitura self para todos os papéis; update só dono/gerente — compatível com o uso do Totem, que só lê).
6. **`tarefas_catalogo`** — citada no doc de integração como fonte futura de `meta_horas`, mas não existe em nenhuma migration/bootstrap do Totem → fora do escopo da Fase A.
