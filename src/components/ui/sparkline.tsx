'use client';

import { useEffect, useState } from 'react';

/**
 * Sparkline — traço de trajetória do painel GDelta (ex.: saldo acumulado do
 * fluxo de caixa, semana a semana). Complementa o `Medidor` (razões 0–100%)
 * cobrindo SÉRIES: para onde o número está indo.
 *
 * Regras da casa: cores SEMPRE via token/var (nunca cor crua); revelação do
 * traço é motion-safe (com `prefers-reduced-motion` a linha aparece pronta);
 * `role="img"` + `ariaLabel` descrevem a trajetória para leitores de tela.
 *
 * - `valores`: a série (ordem cronológica). Valores não finitos viram 0 (fail-soft).
 * - `indiceDestaque`: índice do ponto de ALERTA (ex.: primeira semana em que o
 *   caixa vira negativo) — ganha um ponto em `--danger` com anel.
 * - A linha de base (zero) é pontilhada, em `--border-strong`.
 */
export function Sparkline({
  valores,
  indiceDestaque = null,
  ariaLabel,
  className = '',
}: {
  valores: number[];
  indiceDestaque?: number | null;
  ariaLabel: string;
  className?: string;
}) {
  // Revelação 1× na montagem: dashoffset 1 → 0 sobre `pathLength` normalizado.
  // Sem motion (reduced), as classes `motion-safe:` não aplicam transição e o
  // traço simplesmente aparece completo — nunca some.
  const [revelado, setRevelado] = useState(false);
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => setRevelado(true));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const LARGURA = 200;
  const ALTURA = 56;
  const PAD = 6;

  const vs = valores.map((v) => (Number.isFinite(v) ? v : 0));
  if (vs.length === 0) return null;

  // Escala vertical SEMPRE inclui o zero — a linha de base é a referência
  // ("caixa zero") que dá sentido à trajetória.
  const min = Math.min(0, ...vs);
  const max = Math.max(0, ...vs);
  const faixa = max - min || 1;

  const x = (i: number) =>
    vs.length === 1 ? LARGURA / 2 : PAD + (i / (vs.length - 1)) * (LARGURA - PAD * 2);
  const y = (v: number) => PAD + ((max - v) / faixa) * (ALTURA - PAD * 2);

  const caminho = vs
    .map((v, i) => `${i === 0 ? 'M' : 'L'} ${x(i).toFixed(1)} ${y(v).toFixed(1)}`)
    .join(' ');

  const yZero = y(0);
  const iAlerta =
    indiceDestaque !== null && indiceDestaque >= 0 && indiceDestaque < vs.length
      ? indiceDestaque
      : null;
  const fim = vs[vs.length - 1];
  const corFim = fim < 0 ? 'var(--danger)' : 'var(--primary)';

  return (
    <svg
      viewBox={`0 0 ${LARGURA} ${ALTURA}`}
      role="img"
      aria-label={ariaLabel}
      className={`w-full ${className}`}
    >
      {/* Linha de base (zero): a régua do "caixa zero". */}
      <line
        x1={PAD}
        x2={LARGURA - PAD}
        y1={yZero}
        y2={yZero}
        stroke="var(--border-strong)"
        strokeWidth="1"
        strokeDasharray="3 3"
      />

      {/* A trajetória (revelada da esquerda para a direita, motion-safe). */}
      {vs.length > 1 && (
        <path
          d={caminho}
          fill="none"
          stroke="var(--primary)"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
          strokeDasharray={1}
          strokeDashoffset={revelado ? 0 : 1}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700 motion-safe:ease-out"
        />
      )}

      {/* Ponto final: onde a janela termina. */}
      <circle cx={x(vs.length - 1)} cy={y(fim)} r="2.75" fill={corFim} />

      {/* Ponto de ALERTA: a primeira virada negativa ganha anel de destaque. */}
      {iAlerta !== null && (
        <g
          className={`motion-safe:transition-opacity motion-safe:duration-300 motion-safe:delay-500 ${
            revelado ? 'opacity-100' : 'motion-safe:opacity-0'
          }`}
        >
          <circle
            cx={x(iAlerta)}
            cy={y(vs[iAlerta])}
            r="6"
            fill="none"
            stroke="var(--danger)"
            strokeWidth="1.5"
            opacity="0.45"
          />
          <circle cx={x(iAlerta)} cy={y(vs[iAlerta])} r="3.25" fill="var(--danger)" />
        </g>
      )}
    </svg>
  );
}
