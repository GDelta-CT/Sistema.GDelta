import type { ReactNode } from 'react';

/**
 * ArcoProporcao — variação do `Medidor` para PROPORÇÕES entre duas partes de um
 * todo (arco duplo): o mesmo arco-assinatura da GDelta, mas com DOIS segmentos
 * que somam 100% (ex.: despesas fixas × variáveis). Não é semáforo — é um
 * mostrador de composição; as cores devem ser de CATEGORIA (primary/neutro),
 * nunca verde/vermelho de estado (§2.3 do design system).
 *
 * Mesma geometria do `Medidor` (raio 52 num viewBox 120×70), mesma revelação por
 * `stroke-dashoffset` (motion-safe) e mesmas regras: cores SEMPRE via token/var.
 *
 * - `fracao` (0–1): a parte do segmento A (pintado por cima, a partir da esquerda).
 * - `corA` / `corB`: tokens/vars dos dois segmentos (ex.: `var(--primary)` e
 *   `var(--border-strong)`).
 * - `vazio`: quando `true`, mostra só o trilho neutro (sem dados ainda).
 * - `children`: leitura central sobreposta (ex.: "62%" + rótulo).
 */
export function ArcoProporcao({
  fracao,
  corA,
  corB,
  ariaLabel,
  vazio = false,
  children,
  className = 'max-w-[15rem]',
}: {
  fracao: number;
  corA: string;
  corB: string;
  ariaLabel: string;
  vazio?: boolean;
  children?: ReactNode;
  className?: string;
}) {
  const r = 52;
  const comprimento = Math.PI * r;
  const f = Math.max(0, Math.min(1, Number.isFinite(fracao) ? fracao : 0));

  return (
    <div className={`relative w-full ${className}`}>
      <svg viewBox="0 0 120 70" className="w-full" role="img" aria-label={ariaLabel}>
        {/* Trilho neutro — é o que aparece quando ainda não há dados. */}
        <path
          d="M 8 60 A 52 52 0 0 1 112 60"
          fill="none"
          stroke="var(--surface-sunken)"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {!vazio && (
          <>
            {/* Segmento B (o complemento) cobre o arco inteiro… */}
            <path
              d="M 8 60 A 52 52 0 0 1 112 60"
              fill="none"
              stroke={corB}
              strokeWidth="9"
              strokeLinecap="round"
            />
            {/* …e o segmento A é pintado por cima, na fração dele. */}
            <path
              d="M 8 60 A 52 52 0 0 1 112 60"
              fill="none"
              stroke={corA}
              strokeWidth="9"
              strokeLinecap="round"
              strokeDasharray={comprimento}
              strokeDashoffset={comprimento * (1 - f)}
              className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700 motion-safe:ease-out"
            />
          </>
        )}
      </svg>
      {children != null && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">{children}</div>
      )}
    </div>
  );
}
