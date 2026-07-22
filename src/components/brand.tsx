/**
 * Marca Eita Gestão — lockups OFICIAIS do design system do grupo Eita (skill
 * eita-design): "EITA" pesado (Chakra Petch, vetorizado — não depende de fonte)
 * + "!" desenhado como parafuso com faíscas + sufixo GESTÃO. O símbolo compacto
 * é o ícone "E!" do GRUPO (tile iron, compartilhado pelos três produtos).
 *
 * Os SVGs têm cores fixas por tema (regra de marca: nunca recolorir o logo);
 * a troca claro/escuro é feita trocando o ASSET via variante `dark:`.
 * Componentes puramente visuais, sem estado → server-safe.
 *
 * Dimensione SEMPRE pela ALTURA (ex.: `h-8`); a largura usa `w-auto` p/ manter
 * a proporção. `alt=""` trata como decorativo (quando o texto ao lado já nomeia).
 */

type BrandProps = {
  /** Classe de tamanho/posição. Defina a ALTURA aqui (ex.: "h-8"). */
  className?: string;
  /** Texto alternativo. Passe `alt=""` (decorativo) quando houver texto "Eita Gestão" ao lado. */
  alt?: string;
};

/** Símbolo isolado: ícone "E!" do grupo Eita (tile iron — funciona nos 2 temas).
    Para sidebar/cabeçalhos compactos. */
export function BrandMark({ className, alt = 'Eita Gestão' }: BrandProps) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- SVG estático da marca, sem otimização a ganhar
    <img
      src="/brand/eita-icon.svg"
      alt={alt}
      className={`w-auto select-none ${className ?? ''}`}
      draggable={false}
    />
  );
}

/** Logo completo: lockup "EITA! GESTÃO". Para login/hero/proposta.
    Escuro → logo-dark; claro → logo-light (regra da skill eita-design). */
export function BrandLogo({ className, alt = 'Eita Gestão' }: BrandProps) {
  const cls = `w-auto select-none ${className ?? ''}`;
  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático da marca */}
      <img src="/brand/eita-gestao-light.svg" alt={alt} className={`${cls} dark:hidden`} draggable={false} />
      {/* eslint-disable-next-line @next/next/no-img-element -- SVG estático da marca */}
      <img src="/brand/eita-gestao-dark.svg" alt={alt} className={`${cls} hidden dark:block`} draggable={false} />
    </>
  );
}
