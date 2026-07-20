# Re-Score Awwwards — Elevacao Premium do Painel GDelta

## ATUALIZACAO (2026-07-19, noite) — INSTRUMENTO-HEROI: **8.9 / 10**

> Trajetoria honesta: **8.0 → 8.5 → 8.9 (SOTD-competitive; ainda nao e o 9.5).**

O `MedidorLucro` (src/components/ui/medidor-lucro.tsx) respondeu a recomendacao
#1 deste relatorio: o manometro de lucro em escala grande dominando o Painel de
Lucro do Orcamento — arco lendo a margem com `ease-spring`, lucro em
`text-metric-lg`, piso da oficina como redline, pulso 1x ao cruzar faixa, glow
ao acender, verdict humano (DS §8). Novo scorecard do juri: Design 9.0 ·
Usability 8.7 · Creativity 8.6 · Content 9.3 → **8.9**. Hard rejects: nenhum.
Auditorias objetivas: 993 KB de src, 145 cores in-gamut, 20/20 APCA, zero cor
crua nos arquivos-heroi. Pos-julgamento, os 5 nits do code-review foram
aplicados (teto adaptativo do arco p/ piso configuravel, clamps da etiqueta,
tipo via token, glow animando junto do fill).

**O que ainda segura o 9.5 (novo top-2 do juri):**
1. Coerencia tick↔cor (o tick marca o piso ~15%, mas a luz so vira verde ≥20%)
   e PROPAGAR a assinatura de motion (spring/pulso/boot) para KPIs/DRE/Financeiro.
2. Elevar o resto do app (hierarquia focal + display-type em escala) e fechar a
   divida de foco 3px nos inputs / alvos de toque 44px.

---


> Juiz: Awwwards jury (brutalmente honesto) · Data: 2026-07-19 · Baseline anterior: **8.0 (Honorable Mention)**
> Criterios reais: **Design 40 · Usability 30 · Creativity 20 · Content 10** · Evidencia arquivo:linha
> Escopo: 5 telas alteradas + design-system.md canonico + app-sidebar.tsx + componentes compartilhados (medidor.tsx, status-chip.tsx, status.ts, use-animated-number.ts, globals.css).

---

## NOTA GERAL: **8.5 / 10**
## VEREDITO: **Honorable Mention forte — com meritos de Developer Award (engenharia fail-soft + sistema de tokens/Medidor).** Ainda NAO e SOTD.

| Criterio | Peso | Nota | Contribuicao |
|---|---|---|---|
| Design | 40% | 8.5 | 3.40 |
| Usability | 30% | 8.7 | 2.61 |
| Creativity | 20% | 7.8 | 1.56 |
| Content | 10% | 9.2 | 0.92 |
| **Total ponderado** | | | **8.49 -> 8.5** |

Movimento honesto: **8.0 -> 8.5**. A elevacao e real (Medidor compartilhado, DRE assimetrica, honestidade da proposta), mas nao e o salto para SOTD. Falta **um** momento de art-direction singular e uma execucao de motion com assinatura propria — o que separa 8.5 de 9.5.

---

## Hard rejects (varredura) — NENHUM disparado

| Item proibido | Resultado | Evidencia |
|---|---|---|
| Lenis / Locomotive / scroll-hijacking | LIMPO | package.json:13-19 sem dep |
| GSAP toggleActions / once / ScrollTrigger | LIMPO | grep sem ocorrencia em src |
| Lorem ipsum | LIMPO | copy 100% PT-BR real e de dominio |
| Stock photo | LIMPO | zero img; so BrandMark/BrandLogo (SVG) |
| Cor como unico portador | LIMPO | semaforo sempre icone+label via StatusChip (status-chip.tsx:47) |
| Cor crua (hex/rgb/hsl) | LIMPO | grep em src/app/painel -> 0 ocorrencias; tudo via token |
| Preto/branco puros no escuro | LIMPO | DS fundo tintado oklch(0.17 0.018 256) (design-system.md:88) |
| prefers-reduced-motion ausente | LIMPO | globals.css:278-284; use-animated-number.ts:38-40; medidor.tsx:57 |

---

## DESIGN — 8.5 / 10

### Pontos fortes (com evidencia)
- **Disciplina de sistema award-caliber.** Zero cor crua nas telas do painel (grep sem hex/rgb/hsl em src/app/painel). Tudo via tokens OKLCH brand-hue 256, neutros tintados (design-system.md:19).
- **Assinatura do Medidor agora compartilhada** — resolve o gap do score anterior (so Financeiro a tinha). Componente unico medidor.tsx:20 reaproveitado em KPIs (kpis/page.tsx:143), DRE mini (dre/page.tsx:269), Financeiro margem/ROI (financeiro/page.tsx:123,218). Traco via var token, stroke-dashoffset motion-safe (medidor.tsx:55-57).
- **Layout assimetrico correto** — respeita a proibicao de 1fr 1fr 1fr (design-system.md:282): grid 12-col + aside sticky na DRE (dre/page.tsx:207-210) e no Financeiro (financeiro/page.tsx:538-543).
- **Hub agrupado por dominio + wash de profundidade** — gradiente radial via color-mix decorativo e aria-hidden (painel/page.tsx:212-215); brilho de marca no hover, so opacidade (painel/page.tsx:260-263).
- **Numeros tabulares em toda metrica** (font-numeric tabular-nums), fiel ao DS secao 3.
- **Proposta publica** — total-heroi em text-metric tabular (proposta-publica.tsx:282), selo de transparencia (:290-294), mobile-first (max-w-2xl).

### Fraquezas (jurado brutal)
- **Falta UM momento de art-direction inesquecivel.** O Medidor aparece majoritariamente em escala utilitaria (max-w mini em KPIs/DRE — kpis/page.tsx:147, dre/page.tsx:273). O unico momento expressivo grande e o gauge de margem/ROI do Financeiro. O resto e grade competente de cards de peso visual equivalente — premium, porem seguro.
- **Tipografia display subutilizada.** Space Grotesk quase nunca em escala expressiva (predomina text-h3/text-h2); sem momento tipografico que faca parar o scroll.
- **Tensao verde-CTA vs. verde e ESTADO nao decoracao** (design-system.md:282). O botao Aprovar e verde full-width grande (proposta-publica.tsx:341). Defensavel, mas purista sinaliza — a marca e azul-aco.
- **Hierarquia focal plana.** Muitos cards de peso igual; falta foco compositivo dominante alem do aside sticky.

**Veredito Design:** disciplina de sistema 9+, ousadia visual 7.5. Media honesta **8.5**.

---

## USABILITY — 8.7 / 10

### Pontos fortes
- **Fail-soft exemplar (merito Developer Award).** Financeiro degrada secao-a-secao via tipo Bloco (financeiro/page.tsx:66); patio fail-soft (financeiro/page.tsx:445-447); DRE/KPIs nunca lancam (dre/page.tsx:163, kpis/page.tsx:178).
- **Estados honestos e completos** — Skeleton, EmptyState com acao (financeiro/page.tsx:521-536), erro role alert + retry (proposta-publica.tsx:190-196).
- **Acessibilidade solida** — aria-current page (app-sidebar.tsx:82), role img + aria-label no Medidor (medidor.tsx:39), role status/alert, sr-only, decorativos aria-hidden.
- **Semaforo nunca so cor** — icone+label (status-chip.tsx:42-50; icones por status kpis/page.tsx:72-77).
- **Reduced-motion total** — global + hook + Medidor.
- **Honestidade de produto** — rascunho NAO oferece o botao aprovar, alinhado a RPC que so aprova status enviado (proposta-publica.tsx:321-334). Zero acao sem-saida.
- **Count-up + tabular nums** evitam layout shift.

### Fraquezas
- **Alvos de toque abaixo do proprio DS (44px).** Sidebar e Sair min-h-10 = 40px (app-sidebar.tsx:83,152); inputs do ROI ~38px (financeiro/page.tsx:170). O DS exige 44px (design-system.md:243).
- **Navegacao mobile em paginas internas.** Sidebar oculta abaixo de lg (app-sidebar.tsx:115); telas profundas dependem do Voltar ao painel — falta top bar/drawer.
- **pathname.startsWith(item.href)** (app-sidebar.tsx:140) pode marcar rota-pai como ativa em subrotas — edge case menor.

**Veredito Usability:** fail-soft + honestidade sao nivel de premio. Descontado pelos alvos sub-44 e nav mobile. **8.7**.

---

## CREATIVITY — 7.8 / 10

### Pontos fortes
- **Metafora painel de instrumentos genuinamente executada** — Medidor como manometro, semaforo como luz literal, gauge do ROI como leitura de instrumento. Conceito especifico da categoria, nao decoracao generica.
- **ROI O software se paga interativo** (financeiro/page.tsx:236) — calculadora ao vivo com gauge e count-up, 100% local. Distintiva, memoravel, util na venda.
- **Detalhe de conversao** — valor dentro do botao de aprovar (proposta-publica.tsx:346) + selo de transparencia.

### Fraquezas (brutal)
- **Conceito forte, execucao conservadora.** Cards, aside sticky e gauges sao premium-convencionais. Nada aqui faria um jurado de SOTD parar o scroll: sem art-direction ousada, sem assinatura de motion inesperada, sem risco editorial de layout.
- **Motion apenas funcional** (correto pro produto, mas limita o wow). As excecoes previstas no DS (pulso 1x ao cruzar limiar, spring no contador — design-system.md:154) nao aparecem consistentemente aplicadas.

**Veredito Creativity:** bom conceito, execucao segura. **7.8**.

---

## CONTENT — 9.2 / 10

### Pontos fortes
- **Voz PT-BR exemplar, dinheiro na frente, zero jargao** (design-system.md:17). Ex.: Monte propostas e veja o lucro em tempo real (painel/page.tsx:104); Aprove e produza OS para a DRE comecar a respirar (dre/page.tsx:294).
- **Honestidade de medicao em toda tela** — DRE aguardando dados na lingua do dono (dre/page.tsx:358-368); margem real como aproximacao (financeiro/page.tsx:851-854); KPIs idem (kpis/page.tsx:253-257).
- **Microcopy de estados** caloroso e claro.
- **Zero lorem ipsum**; strings reais e de dominio.

### Fraquezas
- Alguns paragrafos de honestidade sao densos (rodape da DRE) — leitura longa. Menor.

**Veredito Content:** ponto forte real do build. **9.2**.

---

## O que AINDA falta para SOTD 9.5+ (priorizado por impacto no score)

1. **[Design · +0.4 a 0.6] Um heroi art-directado singular.** O Medidor hoje e utilitario-pequeno. Crie UM momento expressivo em grande escala — o Painel de Lucro ao vivo do Orcamento (heroi do proprio DS secao 8) ou um cluster de instrumentos full-width no topo do Financeiro/hub — com display em escala metric-lg e o semaforo como luz focal dominante. E o divisor entre 8.5 e 9.5.
2. **[Creativity · +0.3] Assinatura de motion dentro das regras do DS.** Aplique consistentemente o pulso 1x ao cruzar limiar + spring no count-up dos gauges (design-system.md:154) e uma sequencia de boot dos instrumentos no aside (o stagger dos KPIs ja existe — kpis/page.tsx:242).
3. **[Usability · +0.1 a 0.2 · barato] Corrigir alvos de toque para os 44px do proprio DS.** Sidebar e Sair min-h-10 -> min-h-11 (app-sidebar.tsx:83,152); inputs do ROI para min-h-11 (financeiro/page.tsx:170).
4. **[Usability · +0.2] Navegacao mobile em paginas internas.** Top bar/drawer compacto para telas profundas, para o mobile nao depender so do Voltar ao painel.
5. **[Design/Content · +0.2] Resolver a tensao do CTA verde e apertar a hierarquia focal.** Reavaliar o Aprovar full-green como primary + acento success; reduzir a monotonia de cards de peso igual com enfase primaria/secundaria clara.

---

## Confianca da avaliacao: **Alta**
Razao: leitura direta do codigo-fonte das 5 telas, do DS canonico, da sidebar e dos componentes compartilhados, com evidencia arquivo:linha e varredura objetiva de hard-rejects (deps, cor crua, reduced-motion, semaforo). Limite: sem execucao de runtime (regra de somente-leitura), entao motion/contraste real foi inferido do codigo e dos alvos APCA do DS (secao 2.5), nao medido ao vivo.
