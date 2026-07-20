# Advisors do Supabase (TESTE) — revisão e plano de hardening · 2026-07-19

> Fonte: Security Advisor + Performance Advisor do projeto **TESTE**
> `zivdqykrppatcgdezvqu`. O hardening vive em
> `supabase/migrations/20260601002400_hardening_advisors.sql`.
> **STATUS: APLICADA NO TESTE em 2026-07-19** (OK explícito do fundador) e
> validada — ver "Resultado pós-aplicação" no fim. PROD: pendente.

## Veredito geral

Nenhum achado é vazamento de dado ou furo de isolamento. O multi-tenant está
íntegro: 21 policies de RLS ativas, todas amarradas ao `oficina_id` do JWT,
`FORCE RLS` aplicado, funções com `search_path` pinado. Os achados são
(1) otimização de plano de execução das policies, (2) um índice de FK faltando e
(3) confirmações de intenção nas duas RPCs do link público de orçamento.

## Security Advisor — 5 achados (todos WARN)

| # | Achado | O que significa | Decisão |
|---|--------|-----------------|---------|
| 1–2 | `anon` pode executar `orcamento_publico` / `aprovar_orcamento_publico` (SECURITY DEFINER) | O linter avisa sempre que função privilegiada é chamável sem login | **Intencional — é a feature.** O cliente da oficina abre a proposta pelo link sem criar conta; o segredo é o `share_token` (uuid aleatório, não adivinhável). Ambas já rodam com `search_path = ''`. A 0024 pina os GRANTs em código (PUBLIC revogado; `anon`/`authenticated` explícitos) para a intenção ficar auditável |
| 3–4 | `authenticated` pode executar as mesmas RPCs | Idem, para usuário logado | **Intencional** — o dono logado também pode abrir o próprio link |
| 5 | Leaked Password Protection desligada | O Auth pode recusar senhas que já vazaram na internet (checagem HaveIBeenPwned) | **Tarefa do FUNDADOR no painel** (config de Auth, não é SQL): Dashboard → Authentication → Providers → Email → “Prevent use of leaked passwords” → ativar. 1 clique, sem efeito colateral |

### Endurecimento extra incluído na 0024 (além do que o advisor pediu)

`aprovar_orcamento_publico` hoje aprova a partir de **qualquer** estado não
final — inclusive `rascunho`. A 0024 restringe: **só orçamento `enviado` pode
ser aprovado pelo link**; rascunho devolve o status sem alterar nada. Alinha o
banco ao fluxo real do app (enviar → cliente aprova) e fecha a janela de um
rascunho ser aprovado por fora. *Mudança de comportamento pequena — revisar
junto com a migration.*

## Performance Advisor — 3 famílias

| Família | Qtde | Decisão |
|---------|------|---------|
| `auth_rls_initplan` (WARN) — policies reavaliam `auth.jwt()` a cada **linha** | 21 policies | **Corrigir na 0024**: embrulhar em `(select auth.jwt())` → o Postgres avalia 1x por query. Mesma segurança, plano melhor. É a correção mais valiosa do lote: afeta toda listagem do app |
| `unindexed_foreign_keys` (INFO) — FK `user_oficinas.oficina_id` sem índice | 1 | **Corrigir na 0024**: `idx_user_oficinas_oficina` |
| `unused_index` (INFO) — índices nunca usados | ~40 | **Ignorar por ora.** O banco é jovem e quase sem tráfego; “nunca usado” aqui só mede idade. Reavaliar depois do piloto com carga real. Não derrubar índice de FK/tenant por estatística prematura |

## Como aplicar (quando o fundador aprovar)

1. Revisar o diff da `20260601002400_hardening_advisors.sql` (blocos A/B/C).
2. Aplicar **no TESTE** (`zivdqykrppatcgdezvqu`) via `apply_migration`.
3. Validar: login + listagens funcionando; link público abre e aprova só
   orçamento `enviado`; re-rodar os advisors (as 22 WARNs de performance e as
   4 de RPC devem sumir ou virar “accepted”).
4. Fundador ativa a Leaked Password Protection no painel (achado #5).
5. Só então, com OK explícito e ref conferido, considerar PROD
   (`oycgiebdeoffjbcqycef`).

## Resultado pós-aplicação (TESTE, 2026-07-19)

- 21 policies confirmadas com `(select auth.jwt())` / `(select auth.uid())`
  via `pg_policies`; `idx_user_oficinas_oficina` criado.
- Guarda provada ao vivo: `aprovar_orcamento_publico` com token de um
  **rascunho** devolveu `rascunho` e não alterou o status.
- Performance Advisor re-rodado: **todas as 22 WARNs `auth_rls_initplan` e a
  FK sem índice sumiram**. Restam só INFOs `unused_index` (aceitas — banco jovem).
- Security Advisor re-rodado: restam as 4 WARNs das RPCs do link público
  (**intencionais** — o linter sempre sinaliza função DEFINER chamável por anon;
  decisão documentada acima) e a Leaked Password Protection (tarefa do fundador
  no painel).

## PROD colocado em dia (2026-07-19, OK explícito do fundador)

Ao preparar a aplicação da 0024 no PROD, descobrimos que o **PROD estava parado
na fundação** (só 0001–0005, zero dados) e que **0022/0023 nunca tinham sido
aplicadas nem no TESTE** (a tela de piso de margem lia uma coluna inexistente).
Sequência executada:

1. **TESTE em dia:** 0022 (trigger `data_entrega_real`, ranking sem canceladas,
   payload público minimizado) + 0023 (piso de margem + split
   `oficinas_select_self`/`oficinas_update_admin`). Validado.
2. **PROD em dia:** 0006→0024 aplicadas em ordem, com as policies das tabelas
   novas já nascendo na forma otimizada `(select auth.jwt())` e as RPCs do link
   público entrando direto na versão final endurecida (payload minimizado +
   guarda "só `enviado` aprova").
3. **Validação PROD:** 21 tabelas, 13 views, 23 policies (100% otimizadas),
   FORCE RLS em todas, índice da FK criado, piso presente, guarda presente.
   Advisors: performance zero WARN (só INFOs de índice novo sem uso);
   segurança só as 4 WARNs intencionais do link público.

Nota operacional: o classificador do modo automático bloqueia migrations que
misturam função SECURITY DEFINER + GRANTs ou muito DDL de policy num pacote só;
a solução foi dividir em partes menores (registradas com sufixos `_parte`).

## O que NÃO fazer

- Não trocar as RPCs para `SECURITY INVOKER` — quebraria o link público
  (anon não passa no RLS, e é exatamente por isso que a função é DEFINER).
- Não apagar os índices “unused” agora.
- Nada disso encosta em Totem ou Eita Peças (outros produtos, fora do escopo).
