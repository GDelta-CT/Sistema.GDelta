'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CalendarBlank,
  ArrowDownLeft,
  ArrowUpRight,
  WarningOctagon,
  CheckCircle,
  Warning,
  CloudWarning,
  ArrowClockwise,
  type Icon,
} from '@phosphor-icons/react';
import { guardarSessao } from '@/lib/demo/session';
import { PainelSkeleton } from '@/components/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusChip } from '@/components/ui/status-chip';
import { Medidor } from '@/components/ui/medidor';
import type { ChipTone } from '@/lib/status';
import {
  carregarAging,
  ROTULO_FAIXA,
  AJUDA_FAIXA,
  ROTULO_LADO,
  SEVERIDADE_FAIXA,
  type Aging,
  type LadoAging,
  type LadoResultado,
  type FaixaResultado,
  type SeveridadeFaixa,
} from '@/lib/supabase/aging';

type Estado = 'carregando' | 'pronto';

/* ─────────────────────────── Formatação ──────────────────────────── */

const fmtMoeda = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const fmtPct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/* ─────────────────────────── Cor por severidade (tokens) ──────────────────── */

/** Cor da BARRA de cada faixa, por severidade (só tokens, sem cor crua). */
const BARRA_SEVERIDADE: Record<SeveridadeFaixa, string> = {
  saudavel: 'bg-success-bg',
  atencao: 'bg-warning-bg',
  alerta: 'bg-warning-bg',
  perigo: 'bg-danger-bg',
};

/** Cor do TEXTO do valor de cada faixa, por severidade (token). */
const TEXTO_SEVERIDADE: Record<SeveridadeFaixa, string> = {
  saudavel: 'text-fg',
  atencao: 'text-warning',
  alerta: 'text-warning',
  perigo: 'text-danger',
};

/** Cor do PONTO/marcador de cada faixa, por severidade (token). */
const PONTO_SEVERIDADE: Record<SeveridadeFaixa, string> = {
  saudavel: 'bg-success-bg',
  atencao: 'bg-warning-bg',
  alerta: 'bg-warning-bg',
  perigo: 'bg-danger-bg',
};

/**
 * Semáforo de SEVERIDADE como chip (ícone + rótulo) — para a saúde da faixa
 * NUNCA depender só da cor (régua do semáforo). O rótulo diz a severidade, não
 * a idade (que já vem em ROTULO_FAIXA); tom e ícone só via tokens.
 */
const CHIP_SEVERIDADE: Record<SeveridadeFaixa, { tone: ChipTone; icon: Icon; label: string }> = {
  saudavel: { tone: 'success', icon: CheckCircle, label: 'Saudável' },
  atencao: { tone: 'warning', icon: Warning, label: 'Atenção' },
  alerta: { tone: 'warning', icon: Warning, label: 'Alerta' },
  perigo: { tone: 'danger', icon: WarningOctagon, label: 'Perigo' },
};

/* ─────────────────────────── Linha de uma faixa ──────────────────────────── */

function LinhaFaixa({ faixa, lado }: { faixa: FaixaResultado; lado: LadoAging }) {
  const sev = SEVERIDADE_FAIXA[faixa.faixa];
  const chip = CHIP_SEVERIDADE[sev];
  const pct = faixa.pctDoLado ?? 0;
  const temValor = faixa.total > 0;

  return (
    <div className="px-4 py-3 sm:px-5">
      <div className="flex items-center justify-between gap-3">
        <span className="inline-flex flex-wrap items-center gap-2 text-small text-fg">
          <span
            aria-hidden
            className={`h-2 w-2 shrink-0 rounded-pill ${temValor ? PONTO_SEVERIDADE[sev] : 'bg-border-strong'}`}
          />
          {ROTULO_FAIXA[faixa.faixa]}
          {temValor && (
            <StatusChip tone={chip.tone} icon={chip.icon}>
              {chip.label}
            </StatusChip>
          )}
        </span>
        <span
          className={`shrink-0 font-numeric text-small font-semibold tabular-nums ${
            temValor ? TEXTO_SEVERIDADE[sev] : 'text-fg-subtle'
          }`}
        >
          {fmtMoeda(faixa.total)}
        </span>
      </div>

      {/* Barra de participação da faixa no total do lado. */}
      <div className="mt-2 h-1.5 overflow-hidden rounded-pill bg-surface-sunken">
        <div
          aria-hidden
          className={`h-full origin-left rounded-pill transition-transform duration-500 ease-default ${BARRA_SEVERIDADE[sev]}`}
          style={{ transform: `scaleX(${Math.max(0, Math.min(100, pct)) / 100})` }}
        />
      </div>

      <div className="mt-1.5 flex items-baseline justify-between gap-3 text-caption text-fg-subtle">
        {/* Ajuda POR LADO: receber = cobrar o cliente; pagar = priorizar/negociar
            o pagamento (a dívida é da própria oficina — nunca "cobrar"). */}
        <span>{AJUDA_FAIXA[lado][faixa.faixa]}</span>
        <span className="shrink-0 font-numeric tabular-nums">
          {faixa.pctDoLado === null ? '—' : fmtPct(faixa.pctDoLado)} ·{' '}
          {faixa.qtd} {faixa.qtd === 1 ? 'título' : 'títulos'}
        </span>
      </div>
    </div>
  );
}

/* ─────────────────────────── Seção de um lado ──────────────────────────── */

/** Ícone e acento de cada lado (recebíveis entram, pagáveis saem). */
const ICONE_LADO: Record<LadoAging, Icon> = {
  receber: ArrowDownLeft,
  pagar: ArrowUpRight,
};

function SecaoLado({ lado }: { lado: LadoResultado }) {
  const Icone = ICONE_LADO[lado.lado];
  // % do lado já vencido (provisão de risco) — saúde honesta do lado.
  const pctVencido = lado.total > 0 ? (lado.vencido / lado.total) * 100 : null;
  const temPerigo = lado.perigo > 0;

  // Traço do medidor de risco (token, nunca cor crua): perigo 60+ → danger;
  // algo vencido → warning; tudo a vencer → success; sem títulos → neutro.
  const tracoRisco =
    pctVencido === null
      ? 'var(--border-strong)'
      : temPerigo
        ? 'var(--danger)'
        : lado.vencido > 0
          ? 'var(--warning)'
          : 'var(--success)';
  const textoRisco =
    pctVencido === null
      ? 'text-fg-subtle'
      : temPerigo
        ? 'text-danger'
        : lado.vencido > 0
          ? 'text-warning'
          : 'text-success';

  return (
    <section className="overflow-hidden rounded-panel border border-border bg-surface shadow-sm">
      {/* Cabeçalho do lado: total-herói + provisão de risco. */}
      <header className="border-b border-border bg-surface-raised px-5 py-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-2 text-small font-medium text-fg">
            <Icone size={18} weight="duotone" aria-hidden className="text-primary" />
            {ROTULO_LADO[lado.lado]}
          </h2>
          <span className="font-numeric text-caption tabular-nums text-fg-subtle">
            {lado.qtd} {lado.qtd === 1 ? 'título em aberto' : 'títulos em aberto'}
          </span>
        </div>

        {/* Total-herói à esquerda; o MEDIDOR de risco (% já vencido) à direita —
            o instrumento do Aging: quanto do lado já passou do prazo. */}
        <div className="mt-3 flex items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="font-numeric text-metric leading-none tracking-tight tabular-nums text-fg">
              {fmtMoeda(lado.total)}
            </p>

            {/* Provisão de risco: quanto já está vencido (e quanto é perigo 60+). */}
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-caption">
              <span className="text-fg-subtle">
                Vencido{' '}
                <span
                  className={`font-numeric font-semibold tabular-nums ${
                    lado.vencido > 0 ? 'text-warning' : 'text-fg-muted'
                  }`}
                >
                  {fmtMoeda(lado.vencido)}
                </span>
              </span>
              <span
                className={`inline-flex items-center gap-1 ${
                  temPerigo ? 'text-danger' : 'text-fg-subtle'
                }`}
              >
                <WarningOctagon size={13} weight="fill" aria-hidden className="shrink-0" />
                <span>
                  60+{' '}
                  <span className="font-numeric font-semibold tabular-nums">
                    {fmtMoeda(lado.perigo)}
                  </span>
                </span>
              </span>
            </div>
          </div>

          <div className="flex shrink-0 flex-col items-center">
            <Medidor
              fracao={pctVencido !== null ? pctVencido / 100 : 0}
              traco={tracoRisco}
              ariaLabel={
                pctVencido === null
                  ? `${ROTULO_LADO[lado.lado]}: sem títulos em aberto`
                  : `${ROTULO_LADO[lado.lado]}: ${fmtPct(pctVencido)} do total já vencido`
              }
              className="max-w-[7rem]"
            >
              <span
                className={`font-numeric text-body font-semibold tabular-nums ${textoRisco}`}
              >
                {pctVencido === null ? '—' : fmtPct(pctVencido)}
              </span>
            </Medidor>
            <span className="mt-1 text-caption text-fg-subtle">vencido</span>
          </div>
        </div>
      </header>

      {/* As 4 faixas de idade. */}
      <div className="divide-y divide-border/60">
        {lado.faixas.map((f) => (
          <LinhaFaixa key={f.faixa} faixa={f} lado={lado.lado} />
        ))}
      </div>
    </section>
  );
}

/* ─────────────────────────── Página ──────────────────────────── */

export default function AgingPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  // FAIL-SOFT: carregarAging nunca lança; guardamos a estrutura completa. Num
  // erro de rede/timeout vem erroTransitorio:true — a tela pede nova tentativa.
  const [aging, setAging] = useState<Aging | null>(null);

  const carregar = useCallback(async () => {
    const dados = await carregarAging();
    setAging(dados);
    setEstado('pronto');
  }, []);

  useEffect(() => {
    guardarSessao(router, () => carregar());
  }, [router, carregar]);

  // Tentar de novo após um erro transitório: volta ao skeleton e relê a fonte.
  const recarregar = useCallback(() => {
    setEstado('carregando');
    carregar();
  }, [carregar]);

  if (estado === 'carregando' || !aging) {
    return <PainelSkeleton maxWidth="max-w-4xl" />;
  }

  const receber = aging.lados.find((l) => l.lado === 'receber') as LadoResultado;
  const pagar = aging.lados.find((l) => l.lado === 'pagar') as LadoResultado;

  // Saldo líquido em aberto (a receber − a pagar): leitura de fôlego de caixa.
  const liquido = receber.total - pagar.total;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · Aging"
        titulo="Idade de recebíveis e pagáveis"
        descricao="Quanto você tem a receber e a pagar, por faixa de idade — do que está a vencer ao vencido há mais de 60 dias, com a provisão de risco à vista."
        acao={<VoltarPainel />}
      />

      {aging.erroTransitorio ? (
        /* ERRO TRANSITÓRIO: a leitura falhou (timeout/rede) — o zero NÃO é
           "sem títulos". Dizemos a verdade e oferecemos tentar de novo, em vez
           de exibir um falso "ainda não há títulos". */
        <EmptyState
          icon={CloudWarning}
          titulo="Não foi possível atualizar agora"
          descricao="O aging não pôde ser carregado (conexão instável ou tempo esgotado). Isso não significa que não há títulos em aberto — é só uma falha temporária. Tente de novo."
          acao={
            <button
              type="button"
              onClick={recarregar}
              className="inline-flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-4 py-2 text-small font-medium text-fg transition-colors duration-150 ease-default hover:border-border-strong hover:text-fg"
            >
              <ArrowClockwise size={16} weight="bold" aria-hidden />
              Tentar de novo
            </button>
          }
        />
      ) : aging.aguardandoDados ? (
        /* Estado vazio HONESTO: a fonte (v_aging) ainda não respondeu títulos. */
        <EmptyState
          icon={CalendarBlank}
          titulo="Aguardando dados"
          descricao="Ainda não há recebíveis nem pagáveis em aberto para envelhecer. Assim que você começar a lançar contas a receber e a pagar, esta tela preenche sozinha — sem você digitar nada de novo."
        />
      ) : (
        <>
          {/* Resumo: saldo líquido em aberto + nº de títulos no cálculo. */}
          <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card border border-border bg-surface-raised px-5 py-4 shadow-sm">
            <span className="inline-flex items-center gap-2">
              <CalendarBlank
                size={18}
                weight="duotone"
                aria-hidden
                className="text-primary"
              />
              <span className="text-small text-fg-muted">
                Saldo líquido em aberto{' '}
                <span
                  className={`font-numeric font-semibold tabular-nums ${
                    liquido >= 0 ? 'text-success' : 'text-danger'
                  }`}
                >
                  {fmtMoeda(liquido)}
                </span>
              </span>
            </span>
            <span className="text-small text-fg-subtle">
              <span className="font-numeric font-semibold text-fg-muted">{aging.qtdTitulos}</span>{' '}
              {aging.qtdTitulos === 1 ? 'título em aberto' : 'títulos em aberto'} (a receber + a pagar)
            </span>
          </div>

          {/* Os dois lados: A receber × A pagar. */}
          <div className="grid gap-5 md:grid-cols-2">
            <SecaoLado lado={receber} />
            <SecaoLado lado={pagar} />
          </div>
        </>
      )}

      {/* Honestidade de medição: de onde vêm os números e o que falta. */}
      <p className="mt-8 text-caption leading-relaxed text-fg-subtle">
        Cada título em aberto é classificado pela distância de hoje ao vencimento — a faixa{' '}
        <span className="text-fg-muted">60+ dias</span> é a de maior risco (provisão alta). Os números
        nascem das suas contas a receber e a pagar; enquanto não houver títulos lançados, a tela
        mostra <span className="text-fg-muted">aguardando dados</span> — então preenche sozinha, sem
        mudar o layout. As faixas espelham a aba Aging da planilha.
      </p>
    </main>
  );
}
