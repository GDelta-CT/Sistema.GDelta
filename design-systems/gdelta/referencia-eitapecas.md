# Referência aprovada — Eita Peças (jul/2026)

> O fundador aprovou a linguagem do **Eita Peças** (ex-JAE Sucatas; brandbook v2.0 em
> `C:/Users/Eliel/dev/_analise/eitapecas-demo/`) como referência de estrutura e clima
> para o Sistema GDelta. **Não é adoção de paleta** — é tradução para a identidade GDelta.

## O que foi absorvido (e como traduzimos)

| Eita Peças | Tradução GDelta | Estado |
|---|---|---|
| Sidebar fixa com grupos + ícones + usuário no rodapé | `src/components/app-sidebar.tsx` — grupos Comercial/Produção/Financeiro, trilho aceso no ativo | ✅ |
| **Escuro industrial por padrão** ("sólida como aço") | **Modo oficina**: tema escuro aço-256 como padrão (`layout.tsx`, anti-flash `t!=='light'`); claro é opt-in pelo toggle | ✅ |
| Âmbar como acento de marca | **NÃO adotado como marca** — o acento GDelta é o azul-aço 256; âmbar permanece exclusivo do semáforo (warning) | regra |
| Hero card forte por tela ("Central de operação e confiança") | PageHeader → hero panel em surface-raised (fila do squad layout) | ⏳ |
| Overlines de seção em cor de acento | overlines em `text-primary` nos headers de seção | ⏳ |
| Logo porca sextavada + "!" | GDelta mantém o BrandMark próprio (G|Δ) | regra |

## Regras que continuam invioláveis
- Cores SEMPRE via token (zero cor crua); budget cromático 70/20/8/2.
- Semáforo com ícone + label (nunca só cor).
- Metáfora organizadora: **painel de instrumentos da oficina** (Medidor = assinatura).
- APCA ≥ 75 nos pares de texto (claro E escuro).
