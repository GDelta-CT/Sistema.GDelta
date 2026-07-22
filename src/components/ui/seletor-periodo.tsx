'use client';

/**
 * SeletorPeriodo — as pills de recorte de tempo (Este mês / Mês passado /
 * 90 dias / Tudo), compartilhadas por DRE, Despesas e Pipeline Comercial.
 *
 * Acessível no padrão de toggles do repo: botões com `aria-pressed` (cada pill
 * diz se está ativa), alvo de toque ≥44px (`min-h-11`), foco visível herdado
 * do `:focus-visible` global e rótulo do grupo via `aria-label`. Só tokens
 * semânticos — sem cor crua, sem emoji. A fonte da verdade dos períodos é
 * `@/lib/periodo` (sem digitação dupla).
 */

import { PERIODOS, ROTULO_PERIODO, type Periodo } from '@/lib/periodo';

export function SeletorPeriodo({
  periodo,
  aoTrocar,
  rotulo = 'Período',
  className = '',
}: {
  /** Período atualmente selecionado. */
  periodo: Periodo;
  /** Chamado ao clicar numa pill diferente da ativa. */
  aoTrocar: (p: Periodo) => void;
  /** Rótulo visível do grupo (default: "Período"). */
  rotulo?: string;
  className?: string;
}) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-2 ${className}`}>
      <span className="text-caption font-medium text-fg-muted">{rotulo}</span>
      <div
        role="group"
        aria-label={rotulo}
        className="inline-flex flex-wrap gap-1 rounded-pill border border-border bg-surface-sunken p-1"
      >
        {PERIODOS.map((p) => {
          const ativo = p === periodo;
          return (
            <button
              key={p}
              type="button"
              aria-pressed={ativo}
              onClick={() => {
                if (!ativo) aoTrocar(p);
              }}
              className={`min-h-11 rounded-pill px-4 py-1.5 text-small font-medium transition-colors duration-150 ease-default ${
                ativo
                  ? 'bg-primary/10 text-primary shadow-xs'
                  : 'text-fg-muted hover:text-fg'
              }`}
            >
              {ROTULO_PERIODO[p]}
            </button>
          );
        })}
      </div>
    </div>
  );
}
