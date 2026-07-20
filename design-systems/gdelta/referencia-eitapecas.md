# Marca aprovada — Eita Peças → Eita Gestão (jul/2026)

> **Decisão do fundador (revoga a anterior).** A GDelta é a **dona da família "Eita"** (Eita Peças, Eita Car/Totem e este produto). Este sistema passa a se chamar **Eita Gestão** e adota a **linguagem visual do Eita Peças LITERAL** — não só a estrutura, mas **a paleta**.
> A regra antiga ("estrutura do Eita sim, **cores não**; azul-aço 256 exclusivo") está **REVOGADA**.
> Brandbook v2.0 em `C:/Users/Eliel/dev/_analise/eitapecas-demo/`; tokens de referência (só-leitura) em
> `C:/Users/Eliel/dev/jae-sucatas-front/jae.sucatas-front-main/src/app/globals.css`.
>
> **A única ressalva técnica:** o Eita Peças **não tem semáforo** (só verde-marca + vermelho). O **semáforo financeiro** deste produto (lucro verde-aceso / âmbar / vermelho) é o coração do app e fica **DISTINTO da marca**.

## O que foi adotado (literal) e como

| Eita Peças | Adoção no Eita Gestão | Estado |
|---|---|---|
| **Verde-floresta `#09732E`** como primary (marca) | **ADOTADO LITERAL** — `--primary` = `#09732E` em claro e escuro; botões, sidebar ativa, foco, links (claro) | ✅ regra |
| **Neutros cinza-PURO** (croma 0) | **ADOTADO** — troca os antigos neutros tintados de azul-aço por cinza neutro (claro `#fff`/`0.97`; escuro `0.20`/`0.23`/`0.28`) | ✅ regra |
| **Figtree** (display **e** body) + **Geist Mono** (números) | **ADOTADO** — substitui Space Grotesk/Plus Jakarta/IBM Plex; variáveis `--font-display/--font-body/--font-numeric` mantidas, apontando para as novas | ✅ regra |
| **Raio base `0.499rem`** + escala | **ADOTADO** — escala Eita mapeada em control/card/panel/pill | ✅ regra |
| Sidebar fixa com grupos + ícones + usuário no rodapé, trilho **verde** no ativo | `src/components/app-sidebar.tsx` — grupos Comercial/Produção/Financeiro | ✅ |
| **Escuro industrial por padrão** ("sólida como aço") | **Modo oficina**: escuro (`oklch(0.20 0 0)`) como padrão; claro é opt-in pelo toggle | ✅ |
| Vermelho `destructive` do Eita | Base do `danger` do semáforo (fill com texto branco; como texto no escuro, clarear + bold + ícone) | ✅ regra |
| Hero card forte por tela | PageHeader → hero panel em surface-raised | ⏳ |
| Overlines de seção em cor de acento | overlines em `text-primary` (verde-marca) nos headers | ⏳ |
| Logo porca sextavada + "!" | Eita Gestão mantém BrandMark próprio | regra |

## A ressalva do semáforo (o que o Eita NÃO tem)

O Eita Peças é verde-marca + vermelho. Este produto precisa de um **medidor de lucro** de três estados, **distinto da marca**:

| Estado | Cor | Distinção da marca |
|---|---|---|
| ✓ Lucrativo (≥20%) | **verde-ACESO** (`oklch(0.75 0.17 152)` escuro) | claramente **mais brilhante** que o verde-floresta `#09732E` (L 0.486) — nunca igual ao botão |
| ▲ Atenção (<20%) | **âmbar** (`oklch(0.82 0.14 82)`) | **novo** — o Eita não tem âmbar |
| ✕ Prejuízo (<0) | **vermelho** (`destructive` do Eita) | herdado do Eita |

## Regras que continuam invioláveis
- Cores SEMPRE via token (zero cor crua); budget cromático 70/20/8/2.
- **Semáforo DISTINTO da marca** e SEMPRE com ícone + label (nunca só cor).
- **Verde-marca `#09732E` nunca é a cor do semáforo**, e no escuro é **fill-only** (não serve como texto/ícone sobre o fundo — contraste ~21).
- Metáfora organizadora: **painel de instrumentos da oficina** (Medidor = assinatura).
- Contraste **re-validado** (fundador pediu **APCA ≥ 60** nos pares de texto, claro E escuro) — ver matriz e caveats em `design-system.md` §2.5.
