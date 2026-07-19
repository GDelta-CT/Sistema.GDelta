import type { ReactNode } from 'react';

/**
 * Medidor — a ASSINATURA visual da GDelta: um arco (manômetro/mostrador) que
 * traduz qualquer razão 0–100% na linguagem do "painel de instrumentos da
 * oficina" (a metáfora organizadora do design system).
 *
 * Extraído do `MedidorMargem` da tela Financeiro para reuso em TODO o Sistema
 * (KPIs, DRE, Comercial…), fechando o gap apontado pelo awwwards-judge: só a
 * tela Financeiro tinha essa assinatura. Comportamento idêntico ao original:
 * arco semicircular (raio 52 num viewBox 120×70), revelação por `stroke-dashoffset`,
 * motion-safe (respeita `prefers-reduced-motion`), traço via TOKEN (nunca cor crua).
 *
 * - `fracao` (0–1): quanto do arco preenche (valores fora da faixa são saturados).
 * - `traco`: cor do preenchimento — passe SEMPRE um token/var do semáforo/estado
 *   (ex.: `var(--success)`), nunca um hex cru.
 * - `children`: a leitura central sobreposta ao arco (número-herói, %, etc.).
 * - `className`: largura/escala (default `max-w-[15rem]`); use `max-w-[7rem]` p/ mini.
 */
export function Medidor({
  fracao,
  traco,
  ariaLabel,
  children,
  className = 'max-w-[15rem]',
}: {
  fracao: number;
  traco: string;
  ariaLabel: string;
  children?: ReactNode;
  className?: string;
}) {
  const r = 52;
  const comprimento = Math.PI * r;
  const f = Math.max(0, Math.min(1, Number.isFinite(fracao) ? fracao : 0));

  return (
    <div className={`relative w-full ${className}`}>
      <svg viewBox="0 0 120 70" className="w-full" role="img" aria-label={ariaLabel}>
        {/* Trilho do arco (neutro, via token). */}
        <path
          d="M 8 60 A 52 52 0 0 1 112 60"
          fill="none"
          stroke="var(--surface-sunken)"
          strokeWidth="9"
          strokeLinecap="round"
        />
        {/* Preenchimento (tom do estado, via token). */}
        <path
          d="M 8 60 A 52 52 0 0 1 112 60"
          fill="none"
          stroke={traco}
          strokeWidth="9"
          strokeLinecap="round"
          strokeDasharray={comprimento}
          strokeDashoffset={comprimento * (1 - f)}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700 motion-safe:ease-out"
        />
      </svg>
      {children != null && (
        <div className="absolute inset-x-0 bottom-0 flex flex-col items-center">{children}</div>
      )}
    </div>
  );
}
