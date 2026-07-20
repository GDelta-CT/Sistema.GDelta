import type { ReactNode } from 'react';

/**
 * MedidorLucro — o INSTRUMENTO-HERÓI da GDelta: o manômetro de lucro em escala
 * grande, o momento art-directado da tela de Orçamento (o herói do próprio
 * design system, §8). Onde o `Medidor` utilitário é pequeno (KPIs/DRE), este é
 * a peça dominante: o arco preenche com a MARGEM, o lucro mora no centro em
 * escala `metric-lg`, e o limiar da meta (verde/âmbar) é marcado como o
 * "redline" do mostrador.
 *
 * Fiel ao DS: mesma linguagem de arco do `Medidor` (semicírculo, revelação por
 * `stroke-dashoffset`), traço SEMPRE via token (nunca cor crua), brilho sutil
 * quando o instrumento "acende" (lucrativo), e motion-safe — o preenchimento
 * anima com a mola (`ease-spring`) e some sob `prefers-reduced-motion`.
 *
 * Mapa de escala: a margem enche o arco de 0 até `sweepMax` (o teto de sweep);
 * com o default `sweepMax=40` e `metaPct=20`, a meta cai no CENTRO do arco (12h)
 * — a leitura "arco na metade = você está na meta" fica imediata. Margem negativa
 * (prejuízo) esvazia o arco.
 *
 * - `margemPct`: a margem (%) que dirige o preenchimento e a posição da meta.
 * - `traco`: cor do arco — passe SEMPRE um token/var do semáforo (ex.: `var(--success)`).
 * - `metaPct` (default 20): posição do tick de referência (o limiar/piso).
 * - `metaLabel` (default "meta"): rótulo do tick (ex.: "piso").
 * - `sweepMax` (default 40): margem que preenche o arco inteiro.
 * - `aceso`: quando true (lucrativo), o arco ganha o brilho do instrumento aceso.
 * - `children`: a leitura central (margem %, chip do semáforo).
 */
export function MedidorLucro({
  margemPct,
  traco,
  ariaLabel,
  metaPct = 20,
  metaLabel = 'meta',
  sweepMax = 40,
  aceso = false,
  children,
}: {
  margemPct: number;
  traco: string;
  ariaLabel: string;
  metaPct?: number;
  metaLabel?: string;
  sweepMax?: number;
  aceso?: boolean;
  children?: ReactNode;
}) {
  const cx = 100;
  const cy = 100;
  const r = 84;
  const comprimento = Math.PI * r;

  const margem = Number.isFinite(margemPct) ? margemPct : 0;
  // Teto ADAPTATIVO: o piso é configurável por oficina (migration 0023); se
  // alguém configurar piso > sweepMax, o teto cresce junto (1.5× o piso) para o
  // tick nunca travar no extremo e o arco continuar distinguindo as faixas.
  const metaSegura = Number.isFinite(metaPct) ? Math.max(0, metaPct) : 0;
  const teto = Math.max(sweepMax > 0 ? sweepMax : 40, metaSegura * 1.5);
  const f = Math.max(0, Math.min(1, margem / teto));

  // Posição do tick da meta sobre o arco. Fração da meta no sweep → ângulo
  // (semicírculo: fração 0 = 180°/esquerda, 1 = 0°/direita), medido do eixo x.
  const fMeta = Math.max(0, Math.min(1, metaSegura / teto));
  const anguloMeta = (1 - fMeta) * Math.PI;
  const cosM = Math.cos(anguloMeta);
  const sinM = Math.sin(anguloMeta);
  const tickX1 = cx + (r - 13) * cosM;
  const tickY1 = cy - (r - 13) * sinM;
  const tickX2 = cx + (r + 9) * cosM;
  const tickY2 = cy - (r + 9) * sinM;
  // Posição da etiqueta "meta" (um pouco além do tick), em % do viewBox p/ o
  // HTML — CLAMPADA pra nunca transbordar o container (tick a 12h empurraria o
  // topo pra fora; piso 0% empurraria pela esquerda).
  const rotuloEsq = Math.max(6, Math.min(94, ((cx + (r + 20) * cosM) / 200) * 100));
  const rotuloTopo = Math.max(5, ((cy - (r + 20) * sinM) / 116) * 100);

  const arco = `M ${cx - r} ${cy} A ${r} ${r} 0 0 1 ${cx + r} ${cy}`;

  return (
    <div className="relative w-full">
      <svg viewBox="0 0 200 116" className="w-full" role="img" aria-label={ariaLabel}>
        {/* Trilho do arco (neutro, via token). */}
        <path d={arco} fill="none" stroke="var(--surface-sunken)" strokeWidth="14" strokeLinecap="round" />

        {/* Brilho do instrumento aceso — duplicata borrada do preenchimento, só
            quando lucrativo. Estático (sem custo de motion); some se f=0. */}
        {aceso && f > 0 && (
          <path
            d={arco}
            fill="none"
            stroke={traco}
            strokeWidth="14"
            strokeLinecap="round"
            strokeDasharray={comprimento}
            strokeDashoffset={comprimento * (1 - f)}
            style={{ filter: 'blur(6px)', opacity: 0.5 }}
            className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700 motion-safe:ease-spring"
          />
        )}

        {/* Preenchimento (tom do estado, via token) — anima com a mola. */}
        <path
          d={arco}
          fill="none"
          stroke={traco}
          strokeWidth="14"
          strokeLinecap="round"
          strokeDasharray={comprimento}
          strokeDashoffset={comprimento * (1 - f)}
          className="motion-safe:transition-[stroke-dashoffset] motion-safe:duration-700 motion-safe:ease-spring"
        />

        {/* Tick da META (o "redline" do mostrador) — linha radial + ponto. */}
        <line
          x1={tickX1}
          y1={tickY1}
          x2={tickX2}
          y2={tickY2}
          stroke="var(--border-strong)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>

      {/* Etiqueta da meta, ancorada ao tick (HTML p/ herdar fonte/token). */}
      <span
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 whitespace-nowrap font-numeric text-caption font-medium uppercase tracking-wide text-fg-muted"
        style={{ left: `${rotuloEsq}%`, top: `${rotuloTopo}%` }}
        aria-hidden
      >
        {metaLabel} {metaPct}%
      </span>

      {/* Leitura central (lucro herói + margem + chip). */}
      {children != null && (
        <div className="absolute inset-x-0 bottom-1 flex flex-col items-center">{children}</div>
      )}
    </div>
  );
}
