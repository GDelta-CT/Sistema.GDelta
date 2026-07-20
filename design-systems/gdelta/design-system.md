# Eita Gestão — Design System

> Produto: **Eita Gestão** (por **GDelta**) · SaaS de gestão para oficinas de **funilaria e pintura** (Brasil) · confiança global: **High**
> **A GDelta é a dona da família "Eita"** (Eita Peças, Eita Car/Totem e este produto). Este sistema é o **Eita Gestão** e adota a **linguagem visual do Eita Peças** (shadcn/ui limpo): verde-floresta de marca, tipografia Figtree, neutros cinza-puro.
> Promessa: **"a inteligência que faz a oficina dar lucro."**
> Herói do produto: tela de **Orçamento** com **lucro e margem AO VIVO** + semáforo.
> **A ressalva técnica que define este DS:** o Eita Peças **não tem semáforo** (só verde-marca + vermelho). Aqui o **semáforo financeiro** (lucro verde-aceso / âmbar / vermelho) é o **coração do produto** e fica **DISTINTO da marca**. Adotamos a cara do Eita, mas o medidor de lucro tem cor própria.
> Este documento é auto-suficiente: qualquer agente o lê e reproduz a linguagem visual sem voltar ao brief.

---

## 1. Identidade

- **Onliness:** o único sistema de gestão para funilaria/pintura que mostra **lucro e margem ao vivo** enquanto o orçamento é montado.
- **Emoção primária:** **trust** (confiança) com um traço de **sophistication**. O dono precisa sentir, em 3 segundos, "isto é sério, é preciso, e está do meu lado".
- **Arquétipo:** **Sage** (a inteligência que orienta a decisão) com a **disciplina de Ruler** (autoridade e controle financeiro). Não é um app fofo; é um instrumento.
- **WHY:** dar ao dono de oficina o controle financeiro que ele nunca teve — transformar trabalho em **lucro visível**, antes de fechar o negócio.
- **Metáfora organizadora:** **o painel de instrumentos da oficina.** Um medidor de precisão (manômetro/velocímetro) que converte trabalho em lucro. O **semáforo** é a leitura literal desse medidor. Tudo se justifica por ela:
  - o **verde-floresta** da marca é a **tinta da cabine de pintura** — a assinatura Eita, coerente com "funilaria e **pintura**";
  - o **cinza-grafite** dos neutros é o **aço/metal** da ferramenta e da bancada;
  - o **verde-aceso / âmbar / vermelho** do semáforo é a **luz do painel** que acende quando o número muda.
- **Voz (pt-BR, dono não-técnico):** direta, concreta, sem jargão. "Este orçamento dá **R$ 1.240 de lucro** (margem 23%)." Verbos no presente, números na frente. Zero "leverage", "otimize seu workflow". Fala de **dinheiro**, **peça**, **mão de obra**, **prazo**.

**Teste de irreplaceabilidade:** remova o nome e ainda se reconhece — o **verde-floresta #09732E** de marca sobre neutros **cinza-puro** (croma 0), a tipografia **Figtree**, os números em **Geist Mono** tabular, e o **semáforo de lucro em verde-aceso/âmbar/vermelho** como elemento estrutural (não enfeite) são a assinatura. É o clima Eita — limpo, sólido, "aço" — com um medidor financeiro que o Eita Peças não tem.

---

## 2. Cores

**Decisão do fundador (jul/2026 — revoga a anterior).** A regra antiga ("estrutura do Eita sim, cores não; azul-aço 256 exclusivo; neutros tintados de azul") está **REVOGADA**. Agora adotamos a **paleta Eita LITERAL**:
- **Marca (primary):** **verde-floresta `#09732E`** (`oklch(0.486 0.136 148)`) — o mesmo verde do Eita Peças, em **claro e escuro**.
- **Neutros:** **cinza-PURO** (croma 0), como o Eita — troca os antigos neutros tintados de azul-aço por cinza neutro.
- **Ressalva inviolável:** o **semáforo financeiro** é **DISTINTO da marca** (§2.3). O Eita Peças não tem semáforo; o verde-aceso de "lucro" **nunca** pode ser igual ao verde-floresta de botão.

> Fonte canônica dos valores: `design-tokens.json` / `tokens.css`. Referência viva da marca: `referencia-eitapecas.md`. Este é o alvo — não o azul-aço.

Budget cromático **70/20/8/2**: 70% estrutura (verde-marca + neutros cinza) + 20% apoio + 8% profundidade + **2% reservado para o semáforo** (o estado é raro e afiado, por isso salta).

### 2.1 Marca — verde-floresta (primary)

O Eita Peças não define um ramp completo: usa **um** primary sólido + tints do verde. Ancoramos nos valores reais do Eita e derivamos os passos intermediários por lightness (croma segue o hue ~148).

| Passo | OKLCH | Hex (ref.) | Origem | Uso |
|---|---|---|---|---|
| tint | `0.957 0.021 148` | `#e8f5e9` | **Eita (real)** | wash de fundo, seleção suave, track de scrollbar |
| hover | `0.539 0.150 149` | `#0a8538` | **Eita (real)** | hover/estado mais claro do botão |
| **base** | `0.486 0.136 148` | **`#09732E`** | **Eita (real)** | **ação primária, sidebar ativa, foco, links (claro)** |
| pressed | `~0.42 0.120 148` | `~#065b24` | derivado | active/pressed, headings de marca |
| deep | `~0.32 0.055 152` | `~#1a3a24` | **Eita (real, dark track)** | superfície de marca profunda / track escuro |

- `--primary-foreground` = `oklch(0.985 0 0)` (quase-branco) — texto sobre o verde, em claro **e** escuro.
- **No escuro o primary é o MESMO `#09732E`** (não é elevado). Consequência técnica dura em §2.5: o verde-marca só funciona como **preenchimento com texto branco**; **não** serve como cor de texto/ícone sobre o fundo escuro (contraste ~21).

### 2.2 Neutros — cinza-PURO (croma 0)

Cinza neutro puro (croma 0), idêntico ao Eita. Sem tinta de hue.

**Claro** · bg `oklch(1 0 0)` `#ffffff` · card `oklch(1 0 0)` · secondary/muted/accent `oklch(0.97 0 0)` · fg `oklch(0.145 0 0)` · muted-fg `oklch(0.556 0 0)` · border/input `oklch(0.922 0 0)` · ring `oklch(0.708 0 0)`

**Escuro** · bg `oklch(0.20 0 0)` · card `oklch(0.23 0 0)` · secondary/muted/accent `oklch(0.28 0 0)` · fg `oklch(0.985 0 0)` · muted-fg `oklch(0.708 0 0)` · border `oklch(1 0 0 / 12%)` · input `oklch(1 0 0 / 18%)` · ring `oklch(0.556 0 0)`

*(os hexes são referência; a fonte canônica é OKLCH no `design-tokens.json`)*

### 2.3 Semáforo do Orçamento (2% reservado — DISTINTO da marca)

A regra do produto: **verde ≥ 20% de margem · âmbar < 20% · vermelho margem negativa.** O semáforo **não existe no Eita Peças** e é a razão de ser deste DS — por isso tem **cor própria, separada do verde-marca**.

**Princípio da distinção (regra dura):** o `success` é um verde **claramente mais BRILHANTE** que o verde-floresta da marca — lê como "aceso/bom", nunca como um botão. A distinção é de **lightness + croma**, não de hue:
- **marca** = `oklch(0.486 …)` (escuro, sóbrio);
- **success** = `oklch(≥0.72 …)` (claro, luminoso).

> **Regra inviolável:** cor **nunca** é o único portador. O estado sempre vem com **ícone + label**: ✓ **Lucrativo** / ▲ **Atenção** / ✕ **Prejuízo**.

| Estado | Hue | Alvo escuro (texto/número sobre o fundo) | Alvo claro | Origem |
|---|---|---|---|---|
| **Sucesso** (≥20%) | 152 | `oklch(0.75 0.17 152)` — verde-aceso (**≥ brilho que a marca**) | fill `~oklch(0.58 0.15 152)` + texto branco, ou texto `~oklch(0.52 0.15 152)` | derivado do alvo da fundação (ex. `0.72`) para clarear ≥60 |
| **Atenção** (<20%) | 82 | `oklch(0.82 0.14 82)` — âmbar | fill âmbar + texto grafite | **novo** (o Eita não tem âmbar) |
| **Prejuízo** (<0) | ~22–27 | texto `~oklch(0.82 0.16 22)` **bold + ícone**; fill `oklch(0.704 0.191 22.216)` + texto branco | fill `oklch(0.577 0.245 27.325)` + texto branco | **destructive do Eita** |

> **Por que "alvo" e não valor fechado:** o exemplo da fundação (`success` escuro `~oklch(0.72 …)`) mede **APCA 56** sobre o fundo escuro — abaixo do piso ≥60. A lightness que **fecha ≥60** é `~0.75` (mede 61). Os valores acima são os **alvos a fixar na re-validação** (§2.5); o engenheiro de cor trava o token final. Não inventar; derivar do hue/croma até bater o alvo.

### 2.4 Papéis (o que a UI realmente consome)

| Papel | Claro | Escuro |
|---|---|---|
| `--bg` | `#ffffff` `oklch(1 0 0)` | `oklch(0.20 0 0)` |
| `--surface` / `--card` | `#ffffff` | `oklch(0.23 0 0)` |
| `--muted` / `--accent` | `oklch(0.97 0 0)` | `oklch(0.28 0 0)` |
| `--border` | `oklch(0.922 0 0)` | `oklch(1 0 0 / 12%)` |
| `--fg` (texto) | `oklch(0.145 0 0)` | `oklch(0.985 0 0)` |
| `--fg-muted` (secundário) | `oklch(0.556 0 0)` | `oklch(0.708 0 0)` |
| `--primary` (ação) | `#09732E` | `#09732E` (mesmo verde) |
| `--on-primary` | `oklch(0.985 0 0)` | `oklch(0.985 0 0)` |
| `--ring` (foco) | `oklch(0.708 0 0)` | `oklch(0.556 0 0)` |

**Dark mode:** fundo **cinza-grafite** `oklch(0.20 0 0)` (não `#000`), card `oklch(0.23 0 0)`. O **primary é o mesmo verde** dos dois lados — a "elevação luminosa" do azul-aço antigo **não existe mais**; quem "acende" sobre o escuro é o **semáforo** (verde-aceso/âmbar), não a marca.

### 2.5 Matriz de contraste (APCA — medida sobre os valores Eita reais)

Alvos: **body ≥ 75 · large ≥ 60 · ui ≥ 45**; piso do fundador para pares de texto do semáforo: **≥ 60**. Medições com a math do `oklch-validate.ts` (APCA 0.1.9), sobre os tokens Eita literais.

| Par | Contexto | Lc | Veredito |
|---|---|---|---|
| `fg 0.145` sobre `bg #fff` | body | 105.8 | passa folgado |
| `fg-muted 0.556` sobre `bg #fff` | body | 72.9 | **quase** (large ✓; body 75 por 2.1 — ver caveat) |
| branco sobre `primary #09732E` | body | 81.3 | passa (texto de botão) |
| `primary #09732E` sobre `bg #fff` | body | 79.4 | passa (link/ícone no claro) |
| branco sobre `destructive` (claro) | large | 72.2 | passa (chip/botão de prejuízo) |
| **dark** `fg 0.985` sobre `bg 0.20` | body | 103.6 | passa |
| **dark** `fg-muted 0.708` sobre `bg` | — | 50.3 | **NÃO passa** (ver caveat) |
| **dark** branco sobre `primary #09732E` | body | 81.3 | passa (texto de botão) |
| **dark** `primary #09732E` sobre `bg` | — | 21.5 | **NÃO** — verde-marca é **fill-only** no escuro |
| **dark** `success 0.72/0.17/152` sobre `bg` | large | 56.0 | ⚠️ sob o piso — subir p/ `0.75` (→ 61) |
| **dark** `warning 0.82/0.14/82` sobre `bg` | large | 69.6 | passa |
| **dark** `danger 0.704/0.19/22` como TEXTO sobre `bg` | — | 47.2 | **NÃO** como texto — clarear p/ `~0.82` (→ 61) + bold + ícone |

> **Caveats honestos (limites reais dos valores Eita, declarados — não defeito):**
> 1. **`fg-muted` do Eita é justo.** No claro mede 72.9 (passa `large`, fica 2.1 abaixo do `body` 75); no **escuro** mede **50.3** — bom para rótulo/UI grande, **insuficiente para corpo**. Onde `--fg-muted` carregar texto longo, o engenheiro de cor deve escurecer (claro → `~0.52`, mede 77) / clarear (escuro → `~0.75`, mede 57 / `0.78` mede 63). **Item aberto para a re-validação.**
> 2. **Verde-marca não é cor de texto no escuro** (Lc 21.5). No escuro, o `primary` só aparece como **preenchimento** (texto branco = 81.3), barra da sidebar ativa e ícone **sobre fill**, nunca como texto/ícone solto sobre o fundo. Para acento-texto no escuro, use `--fg` ou o **semáforo**.
> 3. **Semáforo precisa de trava final.** `success` escuro fecha ≥60 em `L≈0.75`; `danger` como **texto** no escuro precisa clarear para `L≈0.82` (+ bold + ícone) — como **fill** com texto branco já passa. Estes são os **alvos** de §2.3; a fixação dos tokens é do engenheiro de cor + QA.
>
> **Re-validação obrigatória (o fundador pediu ≥60 nos pares de texto, claro e escuro):**
> `bun .claude/skills/frontend-build-modes/scripts/oklch-validate.ts design-systems/gdelta/design-tokens.json`

---

## 3. Tipografia

Adotamos a tipografia do **Eita Peças**: **Figtree** (display **e** body) e **Geist Mono** (numérico/tabular). Substitui Space Grotesk / Plus Jakarta Sans / IBM Plex Mono. As variáveis `--font-display` / `--font-body` / `--font-numeric` **permanecem** (menos churn nos consumidores), apenas **apontam para as novas fontes**.

- **Display — `Figtree`** (grotesca humanista, moderna, limpa). Headings, números de marca, overlines. Lê como o Eita: sólido e direto.
- **Body — `Figtree`** (a mesma família). Uma família só de texto dá a unidade shadcn/Eita. Legível e calorosa para o dono não-técnico.
- **Numérica — `Geist Mono`** (tabular). **Crítica para o produto:** R$, lucro, margem e a tabela do orçamento alinham na vertical e não "dançam" quando o valor muda ao vivo. Use em toda métrica financeira.

**Razão de escala 1.2 (minor third)** — apertada, **densidade de produto/dashboard**. Tudo fluido com `clamp()`, sem breakpoints de font-size.

| Nível | Token / `clamp()` | Família | Peso |
|---|---|---|---|
| display | `--text-display` 2.75→4.5rem | Figtree | 700 |
| metric / metric-lg | `--text-metric(-lg)` 2.5→5.5rem | **Geist Mono** (tnum) | 600 |
| h1 | `--text-h1` 2→3rem | Figtree | 700 |
| h2 | `--text-h2` 1.5→2.25rem | Figtree | 600 |
| h3 | `--text-h3` 1.25→1.5rem | Figtree | 600 |
| body-lg | `--text-body-lg` 1.06→1.125rem | Figtree | 400 |
| body | `--text-body` 0.94→1rem | Figtree | 400 |
| small | `--text-small` 0.81→0.875rem | Figtree | 400/500 |
| caption | `--text-caption` 0.75→0.81rem | Figtree | 500 |
| overline | `--text-overline` 0.69→0.75rem · `tracking 0.08em` · UPPER | Figtree | 600 |

- **Measure:** `68ch` para texto corrido.
- **Leading:** display 1.02 · heading 1.12 · body 1.55. **Tracking:** display −0.02em · heading −0.01em · overline +0.08em.
- **Tabular nums obrigatório** em valores: classe `.tabular` aplica `font-variant-numeric: tabular-nums` (Geist Mono).

---

## 4. Espaçamento, raio, elevação, motion

- **Espaço — base 8px** (incrementos de 4 no ajuste fino): `3xs 2 · 2xs 4 · xs 8 · sm 12 · md 16 · lg 24 · xl 32 · 2xl 48 · 3xl 64 · 4xl 96`. Conteúdo `clamp(1rem,4vw,2rem)`, seção `clamp(2.5rem,6vh,4rem)`. Densidade de produto.
- **Raio — base `--radius: 0.499rem`** (o valor do Eita Peças). A escala segue a do Eita e mapeia nos papéis do produto:

  | Token Eita | Cálculo | ≈ | Papel no produto |
  |---|---|---|---|
  | `--radius-sm` | `r − 4px` | ~4px | chips pequenos, badges |
  | `--radius-md` | `r − 2px` | ~6px | **control** (botões/inputs) |
  | `--radius-lg` | `r` | ~8px | **card** |
  | `--radius-xl` / `2xl` | `r + 4/8px` | ~12–16px | **panel** (painel de lucro) |
  | `pill` | `999px` | — | chips do semáforo |

  Industrial-sofisticado, coerente com o Eita: cantos definidos, não pílula geral (exceto os chips do semáforo).
- **Elevação — sombras NEUTRAS** (croma 0, acompanhando os neutros cinza-puro; **sem** a tinta de hue do azul-aço antigo). `xs · sm · md · lg · xl` + `focus`. No escuro, sombra preta + anel de foco no `--ring` neutro.
- **Motion — personalidade `tech`:** rápido, funcional, **sem bounce decorativo**. `--ease: cubic-bezier(0.4,0,0.2,1)`. Durações: instant 100 · fast 150 · normal 240 · slow 360ms.
  - **Exceções de propósito (a metáfora do medidor):** o **contador de lucro/margem ao vivo** anima com `--ease-spring` em ~600ms (`--dur-counter`) ao recalcular; o **semáforo pulsa 1×** ao **trocar de faixa** (ex.: cruzar 20%). Nada de scroll-hijacking.
  - **Exceção documentada — revelação do arco (assinatura):** o **Medidor** (`medidor.tsx`, `medidor-lucro.tsx`, `arco-proporcao.tsx`) revela o arco animando `stroke-dashoffset`, e não `transform/opacity`. É a assinatura literal do "mostrador enchendo". Fica motion-safe e é **desligada** por `prefers-reduced-motion` (o arco aparece no valor final, instantâneo). Esta é a **única** propriedade fora de `transform/opacity` autorizada a animar no DS.
  - `prefers-reduced-motion` **obrigatório**: desliga tudo (binário), inclusive o contador — o número troca instantâneo.

---

## 5. Como aplicar (Next.js 16 + Tailwind v4)

### 5.1 Fontes (next/font) — Figtree + Geist Mono, substitui o boilerplate

Em `src/app/layout.tsx`:

```tsx
import { Figtree } from "next/font/google";
import { GeistMono } from "geist/font/mono"; // ou next/font/google -> Geist_Mono
import "./globals.css";

const figtree = Figtree({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-figtree",
  display: "swap",
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="pt-BR"
      // "Modo oficina": escuro é o padrão; claro é opt-in pelo toggle (anti-flash lê o tema antes da hidratação).
      className={`${figtree.variable} ${GeistMono.variable} h-full antialiased`}
      suppressHydrationWarning
    >
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
```

> **Conecte as fontes aos tokens.** No `tokens.css`, os três `--font-*` do produto apontam para as novas fontes, mantendo os fallbacks:
> ```css
> --font-display: var(--font-figtree), ui-sans-serif, system-ui, -apple-system, sans-serif;
> --font-body:    var(--font-figtree), ui-sans-serif, system-ui, -apple-system, sans-serif;
> --font-numeric: var(--font-geist-mono), ui-monospace, monospace;
> ```
> *(Display e body são a MESMA família — Figtree — de propósito: é a unidade shadcn/Eita.)*

### 5.2 CSS

`src/app/globals.css` já tem `@import "tailwindcss";`. **Cole o conteúdo de `tokens.css` logo abaixo** (ele já inclui `@theme inline`, base, foco, reduced-motion). Substitui o `:root`/`@theme`/`body` do boilerplate (que usa Arial — remover).

### 5.3 Dark mode

O `tokens.css` define o escuro em `.dark, [data-theme="dark"]`. Integração com utilitários `dark:` do Tailwind v4:

```css
/* logo após @import "tailwindcss"; */
@custom-variant dark (&:where(.dark, .dark *));
```

**Modo oficina:** o escuro é o **padrão** (herança do Eita "sólido como aço"); o claro é opt-in pelo toggle. Anti-flash: defina a classe no `<html>` via script inline lendo `localStorage`/`prefers-color-scheme` antes da hidratação.

### 5.4 Utilitários gerados (exemplos)

`@theme` produz classes mapeadas aos papéis — **funcionam em light e dark automaticamente**:

```
bg-background  bg-card  text-foreground  text-muted-foreground  border-border
bg-primary  text-primary-foreground  hover:bg-primary/90  ring-ring
text-success  bg-success/10   (idem warning / danger)   ← tokens do semáforo, DISTINTOS do primary
rounded-md  rounded-lg  rounded-xl  rounded-pill
shadow-sm  shadow-md  shadow-lg
font-sans  font-mono  text-metric  text-h2  text-overline
ease-spring
```

---

## 6. Atoms (especificação)

- **Botão primário:** `bg-primary` (#09732E) + `text-primary-foreground` (branco), `rounded-md`, peso 600, `min-height 44px`, padding `12px 20px`. Hover `bg-primary/90` (≈ `#0a8538`); active `scale-[0.98]`. Foco: anel `--ring` 3px. No **escuro** o fill é o **mesmo verde** (texto branco passa body/large).
- **Botão secundário:** `bg-secondary` (`oklch(0.97 0 0)` / dark `0.28`), `text-foreground`, `border-border`; hover leve.
- **Link:** `primary` (#09732E) em corpo no claro; underline no hover. **No escuro, link não usa o verde-marca como texto** (contraste 21) — usa `--fg` sublinhado ou o verde só como realce de fundo/ícone sobre fill.
- **Input:** `border-border`, `rounded-md`, altura 44px, label acima (`text-foreground`), ajuda em `text-muted-foreground`, erro em `text-danger` + ícone. Foco: borda `--ring` + anel.
- **Chip do semáforo:** `rounded-pill`, ícone + label. Lucrativo → verde-**aceso** (`success`, ≠ verde-marca) / Atenção → âmbar (`warning`) / Prejuízo → vermelho (`danger`). Fill sólido com texto legível ou tint + texto-cor conforme §2.5.

## 7. Molecules / Organisms

- **KPI card (medidor):** `card` + `shadow-sm`, `rounded-lg`. Rótulo `overline` (UPPER, tracking +), valor em **`text-metric` Geist Mono tabular**, delta com ícone ↑/↓ colorido pelo semáforo (com sinal +/−, nunca só cor).
- **Painel de Lucro (herói do Orçamento):** ver §8.
- **Tabela de itens:** linhas com `border-border`, números à direita em `.tabular` (Geist Mono), zebra com `bg-muted`. Touch ≥44px nas ações de linha.
- **Header/Sidebar (dashboard-shell):** sidebar `card` com `border-border`, item ativo com **barra verde-marca à esquerda** + peso 600 (padrão Eita); topbar com busca e toggle de tema. Grupos Comercial/Produção/Financeiro.

---

## 8. Aplicação na tela de Orçamento (herói)

Layout **assimétrico** (proibido `1fr 1fr 1fr`): **formulário denso à esquerda** (itens, peças, mão de obra, tinta) + **Painel de Lucro fixo/sticky à direita** (`rounded-xl`, `card`/surface-raised, `shadow-lg`).

No Painel de Lucro, **ao vivo**:
1. **Lucro (R$)** em `text-metric-lg` Geist Mono tabular, cor pelo semáforo (verde-aceso/âmbar/vermelho — **nunca o verde-marca**).
2. **Margem (%)** em `text-metric` mono, com o **chip de estado** (ícone+label).
3. **Barra de margem** com marca dos 20% (limiar verde/âmbar) e do 0% (âmbar/vermelho).
4. Recalcula com `--ease-spring` / `--dur-counter`; **pulso 1×** ao cruzar um limiar.

Mapa de estado → token (semáforo, DISTINTO da marca):

| Margem | Estado | Claro | Escuro (alvo) |
|---|---|---|---|
| **≥ 20%** | ✓ Lucrativo | verde-aceso `success` (fill `~0.58/0.15/152` + branco) | `oklch(0.75 0.17 152)` |
| **0–20%** | ▲ Atenção | âmbar `warning` (fill + grafite) | `oklch(0.82 0.14 82)` |
| **< 0%** | ✕ Prejuízo | vermelho `danger` (fill `0.577/0.245/27` + branco) | texto `~0.82/0.16/22` **bold** / fill `0.704/0.19/22` |

Tom do copy: **"Margem 23% — este orçamento dá R$ 1.240 de lucro."** / **"Margem 11% — atenção: abaixo da sua meta de 20%."** / **"Prejuízo de R$ 380 — revise peças ou mão de obra."**

---

## 9. Proibições (respeitadas)

Fontes-clichê (Inter/Roboto/Arial) como escolha estética · **roxo/purple** (cliché de "AI slop") · **verde-marca #09732E como cor do semáforo** (o "lucro" tem verde-aceso próprio — nunca o verde de botão) · **verde-marca como texto/ícone sobre o fundo escuro** (fill-only no dark) · neutros tintados (agora cinza-PURO croma 0) · grids `1fr 1fr 1fr` no Orçamento · cor como único portador (semáforo sempre com ícone+label) · `#000`/`#fff` puros no fundo escuro (usar `oklch(0.20 0 0)`) · `outline:none` sem substituto (foco 3px sempre) · touch < 44px · scroll-hijacking (Lenis/Locomotive) · animar top/left/width/height (só transform/opacity; exceção: `stroke-dashoffset` do Medidor).

## 10. Validação e gaps

- **Marca/neutros:** valores **literais do Eita Peças** (`#09732E`, cinza croma 0, radius 0.499rem, Figtree, Geist Mono) — não derivados de brief. Fonte: `referencia-eitapecas.md` + `globals.css` do Eita (só-leitura).
- **APCA medido** (§2.5): brand/neutros passam nos papéis principais; **3 caveats honestos** abertos para o engenheiro de cor + QA — `fg-muted` justo (escuro 50.3), verde-marca fill-only no escuro, e trava final do semáforo (`success` L≈0.75, `danger`-texto L≈0.82+bold). O fundador pediu **re-validação ≥60** nos pares de texto (claro e escuro).
- **Semáforo:** hues distintos e perceptualmente separados (verde 152 / âmbar 82 / vermelho ~22–27), **claramente mais brilhantes que a marca** — casam com a regra de margem (≥20% / <20% / <0) e **nunca** colidem com o verde-floresta de botão. Sempre ícone+label.
- **Re-temar:** a marca é um **valor fixo** (#09732E), não um `--brand-hue` paramétrico como antes; trocar a marca é trocar o token, não re-tingir um sistema single-hue. Os semânticos do semáforo têm hue próprio e **não** migram (o significado não pode mudar).
- **Re-rodar validação oficial:** `bun .claude/skills/frontend-build-modes/scripts/oklch-validate.ts design-systems/gdelta/design-tokens.json`.
- **Logo/wordmark:** fora do escopo deste DS (tokens de cor/tipo/motion). O Eita Gestão mantém BrandMark próprio; quando aplicado sobre cor, usar verde-marca sobre claro / `--fg` sobre escuro.
