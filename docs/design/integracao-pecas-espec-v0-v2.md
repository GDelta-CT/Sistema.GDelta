# Espec — Busca do Eita Peças dentro do orçamento (v0 → v2)

> **Decidido pelo fundador (Eliel) em 2026-07-22.** Complementa (e em parte SUPERA) o
> brief `integracao-pecas-marketplace.md` de 2026-06-27: aquele brief propunha um
> marketplace NATIVO (schema `market` no banco do Gestão); a realidade contratual
> atual (2026-07: o Eita Peças é plataforma do sócio Ediberton — jae.sucatas/Peças.com,
> stack própria) muda o caminho do v1/v2 para INTEGRAÇÃO entre produtos. A decisão
> nativo × API fica para o v1; o v0 independe dela.

## A ideia (nas palavras do dono)

Quando o orçamentista da oficina estiver montando o orçamento no Eita Gestão, o
sistema busca a peça automaticamente no Eita Peças conforme ele digita, e ele
escolhe a condição da peça — a escolhida entra como CUSTO do item e a margem ao
vivo reage na hora.

## Taxonomia de condição — 3 opções (decidida)

| Opção | O que é | Fonte |
|---|---|---|
| Nova original | Peça genuína/OEM | Casa de peças |
| Nova paralela | Aftermarket | Casa de peças |
| Usada · desmanche | Original de fábrica, selo Desmonte Legal, distância | **Eita Peças** |

Excluídos de propósito: "usada paralela" (não existe como oferta séria) e
"recuperada/recondicionada" (fica para depois, se o piloto pedir). Usada de
desmanche é por definição a peça original do carro.

## Faseamento (decidido)

- **v0 — deep-link (AGORA):** botão "Buscar no Eita Peças" na linha de item do
  orçamento (tipo Peça), abrindo o marketplace com o termo pré-preenchido.
  Zero API, zero dependência do lado Peças.
  - URL base configurável: `NEXT_PUBLIC_EITA_PECAS_URL`
    (default `https://eitapecas.vercel.app/pecas`); termo vai em `?q=`.
  - Se o Peças ignorar `?q=`, o orçamentista cai na listagem com filtros —
    valor entregue mesmo assim; afinar o parâmetro depois é 1 linha.
- **v1 — busca inline:** API de busca read-only NO LADO PEÇAS
  (`termo + veículo/compatibilidade → resultados JSON`) + dropdown dentro do
  Gestão com as 3 condições; escolher preenche o custo do item. A chave de
  compatibilidade forte é o veículo da OS (placa → chassi/modelo via API de
  placa — espec conectada). Pré-requisito: endpoint no Peças (lado Ediberton;
  provavelmente "Código de Integração" nos termos do contrato de 2026-07).
- **v2 — pedido e prazo:** OS aprovada → reservar/pedir a peça no Peças →
  bloqueio "aguardando peça" com previsão de chegada visível no pátio (mata o
  gargalo nº 1 de prazo — ver pesquisa de domínio oficina-comprador-pecas).

## v3 — Suprimentos e tintas (visão do fundador, 2026-07-22)

**A ideia (nas palavras do dono):** a maioria das oficinas NÃO tem máquina de
tinta — compram de loja de tintas; e mesmo as que têm compram material fora.
Colocar **lojas de tintas e materiais** como vendedoras no Eita Peças faz a
oficina repor estoque SEM sair do ecossistema — "concentrando todas as oficinas
lá dentro", com o gestor passando mais tempo no nosso aplicativo.

**Por que é estrategicamente forte — dois motores de compra distintos:**

| Motor | Comprador | Gatilho | Frequência |
|---|---|---|---|
| Peça para a OS (v0-v2) | Orçamentista | Entrou orçamento/OS | Episódica |
| **Suprimentos/tintas (v3)** | Gestor/almoxarife | **Alerta de estoque mínimo** | **Recorrente (semanal)** |

A recorrência é o que cria hábito e tráfego; a peça pega carona. O loop matador
no lado Gestão: o módulo de **estoque já tem alerta de mínimo** → botão "Repor
pelo Eita Peças" no alerta → pedido/deep-link. A compra fecha o ciclo voltando
como entrada de estoque (o import de XML NF-e já existe).

**Implicações honestas:**
- Lado OFERTA é do Peças (Ediberton): nova categoria de vendedor
  ("Loja de tintas e materiais") e categoria de produto "Materiais/Consumíveis".
  O brief antigo já previa `fornecedores tipo IN ('desmanche','loja')` — estende.
- NADA a construir agora no Gestão: v3 entra DEPOIS do v1/v2 provados no piloto.
  Registrar ≠ executar. O que muda hoje é só a leitura do módulo Tintas: ele
  continua opcional para FÓRMULAS, mas o estoque de material de pintura vive no
  módulo Estoque comum — e é ele que dispara o "repor pelo Peças".

## Conexões

- **API de placa** (pedido do dono em 2026-07-22): placa → marca/modelo/ano/cor/
  chassi preenche o veículo e filtra a compatibilidade da busca de peças no v1.
  Rota `/api/placa` já existe provider-agnóstica; falta contratar provedor + env.
- **FIPE:** valor do veículo vira chip de contexto no orçamento ("X% da FIPE") —
  alerta de risco de perda total em OS de seguradora (~70-75% da FIPE). A
  cascata manual de marca/modelo vira fallback quando a placa preencher tudo.
- **Tintas:** módulo congelado como OPCIONAL (só oficina com sistema
  tintométrico); validar com a oficina piloto; se não usar, esconder da sidebar.
