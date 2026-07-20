/**
 * Marca GDelta — VETOR (SVG), assinatura "Instrumento": o arco do Medidor (o
 * mostrador da oficina) + o delta (a mudança que faz dar lucro). Escala perfeito
 * de favicon a outdoor e adapta ao tema via tokens (var(--primary)/--fg), sem
 * cor crua. Componentes puramente visuais, sem estado → server-safe.
 *
 * Dimensione SEMPRE pela ALTURA (ex.: `h-8`); a largura usa `w-auto` p/ manter
 * a proporção. `alt=""` trata como decorativo (quando o texto ao lado já nomeia).
 */

type BrandProps = {
  /** Classe de tamanho/posição. Defina a ALTURA aqui (ex.: "h-8"). */
  className?: string;
  /** Texto alternativo. Passe `alt=""` (decorativo) quando houver texto "GDelta" ao lado. */
  alt?: string;
};

/** Símbolo isolado (arco do medidor + delta). Para sidebar/cabeçalhos compactos. */
export function BrandMark({ className, alt = 'GDelta' }: BrandProps) {
  const decor = alt === '';
  return (
    <svg
      viewBox="0 0 72 52"
      fill="none"
      className={`w-auto select-none ${className ?? ''}`}
      role={decor ? undefined : 'img'}
      aria-label={decor ? undefined : alt}
      aria-hidden={decor || undefined}
    >
      {/* trilho do mostrador (sutil, adapta) */}
      <path d="M 8 44 A 28 28 0 0 1 64 44" stroke="var(--border-strong)" strokeWidth="6.5" strokeLinecap="round" />
      {/* arco preenchido (azul-aço) */}
      <path d="M 8 44 A 28 28 0 0 1 52 21" stroke="var(--primary)" strokeWidth="6.5" strokeLinecap="round" />
      {/* delta — a leitura no centro */}
      <path d="M 36 24 L 45 42 L 27 42 Z" fill="var(--primary)" />
    </svg>
  );
}

/** Logo completo: símbolo + wordmark "GDelta". Para login/hero/proposta. */
export function BrandLogo({ className, alt = 'GDelta' }: BrandProps) {
  const decor = alt === '';
  return (
    <svg
      viewBox="0 0 208 56"
      fill="none"
      className={`w-auto select-none ${className ?? ''}`}
      role={decor ? undefined : 'img'}
      aria-label={decor ? undefined : alt}
      aria-hidden={decor || undefined}
    >
      {/* símbolo */}
      <path d="M 6 46 A 24 24 0 0 1 54 46" stroke="var(--border-strong)" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M 6 46 A 24 24 0 0 1 44 25" stroke="var(--primary)" strokeWidth="5.5" strokeLinecap="round" />
      <path d="M 30 28 L 38 44 L 22 44 Z" fill="var(--primary)" />
      {/* wordmark */}
      <text
        x="72"
        y="41"
        style={{ fontFamily: 'var(--font-display), system-ui, sans-serif', fontWeight: 700, fontSize: '34px', letterSpacing: '-0.6px' }}
      >
        <tspan fill="var(--primary)">G</tspan>
        <tspan fill="var(--fg)">Delta</tspan>
      </text>
    </svg>
  );
}
