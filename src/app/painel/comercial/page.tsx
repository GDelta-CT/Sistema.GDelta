'use client';

/**
 * Pipeline Comercial — funil de orçamentos (aba 🎯 Orçamentos da Planilha v2.0).
 *
 * Responde a UMA pergunta de gestão: "do que orcei, quanto fecha — e por qual
 * canal?". Mostra TAXA DE CONVERSÃO (aprovados ÷ decididos), TICKET MÉDIO (dos
 * aprovados), o recorte por CANAL (Seguradora × Particular × Cooperativa) e o
 * FUNIL por status. Tudo derivado dos orçamentos que JÁ existem — fail-soft.
 *
 * Estados tratados: carregando (skeleton) · erro transitório (painel "não foi
 * possível atualizar" + Tentar de novo) · vazio (sem orçamentos) · pronto. A
 * camada de dados nunca lança, mas sinaliza `erroTransitorio` quando a leitura
 * falha por rede/timeout — a tela NUNCA afirma "sem orçamentos" nesse caso.
 *
 * Mesma qualidade/estrutura da tela de KPIs: PageHeader + VoltarPainel, banda de
 * resumo, grid de cards com acento por status, só tokens (sem cor crua, sem emoji).
 */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Target,
  CheckCircle,
  Receipt,
  Funnel,
  Hourglass,
  Warning,
  XCircle,
  Clock,
  CloudWarning,
  ArrowClockwise,
  type Icon,
} from '@phosphor-icons/react';
import { guardarSessao } from '@/lib/demo/session';
import { DEMO } from '@/lib/demo/mode';
import { PainelSkeleton } from '@/components/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { EmptyState } from '@/components/ui/empty-state';
import { StatusChip } from '@/components/ui/status-chip';
import { Medidor } from '@/components/ui/medidor';
import { SeletorPeriodo } from '@/components/ui/seletor-periodo';
import { FRASE_PERIODO, type Periodo } from '@/lib/periodo';
import { statusOrcamento, tipoCliente, type ChipTone } from '@/lib/status';
import {
  avaliarKpi,
  TOM_STATUS,
  ROTULO_STATUS,
  type KpiStatus,
} from '@/lib/supabase/kpis';
import {
  carregarPipeline,
  ROTULO_CANAL,
  ROTULO_STATUS_FUNIL,
  type PipelineComercial,
  type RecorteCanal,
  type EtapaFunil,
  type CanalComercial,
} from '@/lib/supabase/comercial';

type Estado = 'carregando' | 'pronto';

/* ─────────────────────────── Formatação ──────────────────────────── */

const fmtMoeda = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
/** Percentual com 1 casa, mas inteiro quando redondo (ex.: 67% e não 67,0%). */
const fmtPct = (n: number) =>
  `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const fmtNum = (n: number) => n.toLocaleString('pt-BR');

/* ─────────────────────────── Aparência por canal ──────────────────────────── */

/** Tom do chip do canal — reusa a fonte única (@/lib/status); neutro p/ sem cliente. */
function tomCanal(canal: CanalComercial): ChipTone {
  return canal === 'sem_cliente' ? 'neutral' : tipoCliente(canal).tone;
}

/* ─────────────────────────── Medidor de conversão ──────────────────────────── */

/**
 * Meta padrão de conversão (1 em cada 2 orçamentos decididos fecha). É um limiar
 * REAL — o verde só acende quando a conversão o atinge (nada de verde decorativo).
 * Default de apresentação, no mesmo espírito das `METAS` dos KPIs: vira
 * configurável depois sem mexer na tela.
 */
const META_CONVERSAO_PCT = 50;

/** Cor do traço do Medidor por status (token/var, nunca cor crua). */
const TRACO_STATUS: Record<KpiStatus, string> = {
  atingida: 'var(--success)',
  atencao: 'var(--warning)',
  abaixo: 'var(--danger)',
  aguardando: 'var(--border-strong)',
};

/** Cor do texto central do Medidor por status (token). */
const TEXTO_STATUS: Record<KpiStatus, string> = {
  atingida: 'text-success',
  atencao: 'text-warning',
  abaixo: 'text-danger',
  aguardando: 'text-fg-subtle',
};

/** Acento do topo do card por status (token) — nunca verde fixo. */
const ACENTO_STATUS: Record<KpiStatus, string> = {
  atingida: 'bg-success-bg',
  atencao: 'bg-warning-bg',
  abaixo: 'bg-danger-bg',
  aguardando: 'bg-border-strong',
};

/** Ícone do chip por status — o texto do chip é quem rotula (ícone decora). */
const ICONE_STATUS: Record<KpiStatus, Icon> = {
  atingida: CheckCircle,
  atencao: Warning,
  abaixo: XCircle,
  aguardando: Clock,
};

/**
 * Card-herói da taxa de conversão com o MEDIDOR (a assinatura GDelta): o arco
 * preenche a conversão real; o semáforo compara com a meta via `avaliarKpi`
 * (mesma régua dos KPIs: ≥ meta acende verde, a 10% dela âmbar, abaixo vermelho).
 */
function CardConversao({
  pipeline,
  frasePeriodo,
}: {
  pipeline: PipelineComercial;
  /** O período por extenso ("este mês") — agregados agora são DO PERÍODO. */
  frasePeriodo: string;
}) {
  const decidido = pipeline.decididos > 0;
  const status: KpiStatus = decidido
    ? avaliarKpi(pipeline.conversaoPct, { sentido: 'maior', alvo: META_CONVERSAO_PCT }).status
    : 'aguardando';
  const IconeChip = ICONE_STATUS[status];

  return (
    <article className="relative flex flex-col overflow-hidden rounded-card border border-border bg-surface p-5 shadow-sm transition-[border-color,box-shadow] duration-200 ease-default hover:border-border-strong hover:shadow-md">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-0.5 ${ACENTO_STATUS[status]}`} />

      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Target size={18} weight="duotone" aria-hidden className="text-primary" />
          <h2 className="text-small font-medium leading-snug text-fg">
            Conversão · {frasePeriodo}
          </h2>
        </div>
        {/* Semáforo com ícone + label (a cor nunca é o único portador). */}
        <StatusChip tone={TOM_STATUS[status]} icon={IconeChip}>
          {ROTULO_STATUS[status]}
        </StatusChip>
      </div>

      <div className="mt-4 flex items-center gap-4">
        <Medidor
          fracao={decidido ? pipeline.conversaoPct / 100 : 0}
          traco={TRACO_STATUS[status]}
          ariaLabel={
            decidido
              ? `Taxa de conversão: ${fmtPct(pipeline.conversaoPct)} dos orçamentos decididos aprovados (meta: ${fmtPct(META_CONVERSAO_PCT)})`
              : 'Taxa de conversão: aguardando o primeiro orçamento decidido'
          }
          className="max-w-[8.5rem] shrink-0"
        >
          <span
            className={`font-numeric text-h3 font-semibold tabular-nums ${TEXTO_STATUS[status]}`}
          >
            {decidido ? fmtPct(pipeline.conversaoPct) : '—'}
          </span>
        </Medidor>
        <div className="min-w-0 flex-1 text-caption">
          <p className="text-fg-subtle">Meta</p>
          <p className="font-numeric font-medium tabular-nums text-fg-muted">
            ≥ {fmtPct(META_CONVERSAO_PCT)}
          </p>
        </div>
      </div>

      <p className="mt-3 text-caption leading-relaxed text-fg-subtle">
        {decidido
          ? `${fmtNum(pipeline.aprovados)} aprovados de ${fmtNum(pipeline.decididos)} decididos (aprovado + recusado).`
          : 'Aguardando o primeiro orçamento decidido (aprovado ou recusado).'}
      </p>
    </article>
  );
}

/* ─────────────────────────── Card de métrica-herói ──────────────────────────── */

function CardMetrica({
  titulo,
  valor,
  legenda,
  icone: Icone,
  acento,
}: {
  titulo: string;
  valor: string;
  legenda: string;
  icone: typeof Target;
  acento: string;
}) {
  return (
    <article className="relative flex flex-col overflow-hidden rounded-card border border-border bg-surface p-5 shadow-sm transition-[border-color,box-shadow] duration-200 ease-default hover:border-border-strong hover:shadow-md">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-0.5 ${acento}`} />

      <div className="flex items-center gap-2">
        <Icone size={18} weight="duotone" aria-hidden className="text-primary" />
        <h2 className="text-small font-medium leading-snug text-fg">{titulo}</h2>
      </div>

      <p className="mt-4 font-numeric text-h3 font-semibold tabular-nums text-fg">
        {valor}
      </p>

      <p className="mt-3 text-caption leading-relaxed text-fg-subtle">{legenda}</p>
    </article>
  );
}

/* ─────────────────────────── Linha do funil ──────────────────────────── */

function LinhaFunil({
  etapa,
  maxQtd,
  total,
}: {
  etapa: EtapaFunil;
  maxQtd: number;
  total: number;
}) {
  const ap = statusOrcamento(etapa.status); // rótulo + tom da fonte única
  // Largura da barra proporcional à maior etapa (apresentação pura).
  const largura = maxQtd > 0 ? Math.round((etapa.quantidade / maxQtd) * 100) : 0;
  // Participação da etapa no funil inteiro (sempre visível; o hover só realça).
  const pctDoFunil = total > 0 ? (etapa.quantidade / total) * 100 : 0;
  // Tom → classe de preenchimento da barra (só tokens, sem cor crua).
  const fill: Record<ChipTone, string> = {
    primary: 'bg-primary',
    success: 'bg-success-bg',
    warning: 'bg-warning-bg',
    danger: 'bg-danger-bg',
    neutral: 'bg-border-strong',
  };

  return (
    /* Microinteração de hover: a linha ganha fundo sutil (nada de informação
       só-no-hover — acessível). */
    <div className="group -mx-2 flex flex-col gap-2 rounded-control px-2 py-3 transition-colors duration-150 ease-default hover:bg-surface-sunken/60">
      <div className="flex items-center justify-between gap-3">
        <StatusChip tone={ap.tone}>{ROTULO_STATUS_FUNIL[etapa.status]}</StatusChip>
        <div className="flex items-baseline gap-3">
          <span className="font-numeric text-caption tabular-nums text-fg-subtle transition-colors duration-150 ease-default group-hover:text-fg-muted">
            {fmtPct(pctDoFunil)} do funil
          </span>
          <span className="font-numeric text-small font-semibold tabular-nums text-fg">
            {fmtNum(etapa.quantidade)}
          </span>
          <span className="font-numeric text-caption tabular-nums text-fg-subtle">
            {fmtMoeda(etapa.valor)}
          </span>
        </div>
      </div>
      <div className="h-1.5 overflow-hidden rounded-pill bg-surface-sunken">
        <div
          className={`h-full origin-left rounded-pill transition-transform duration-500 ease-default ${fill[ap.tone]}`}
          style={{ transform: `scaleX(${largura / 100})` }}
          aria-hidden
        />
      </div>
    </div>
  );
}

/* ─────────────────────────── Card de canal ──────────────────────────── */

function CardCanal({ recorte }: { recorte: RecorteCanal }) {
  return (
    <article className="flex flex-col gap-4 rounded-card border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-small font-medium text-fg">{ROTULO_CANAL[recorte.canal]}</h3>
        <StatusChip tone={tomCanal(recorte.canal)}>
          {fmtNum(recorte.total)} {recorte.total === 1 ? 'orçamento' : 'orçamentos'}
        </StatusChip>
      </div>

      <div className="grid grid-cols-2 gap-4">
        <div>
          <p className="text-caption text-fg-subtle">Conversão</p>
          <p className="mt-1 font-numeric text-h3 font-semibold tabular-nums text-fg">
            {recorte.decididos > 0 ? fmtPct(recorte.conversaoPct) : '—'}
          </p>
          <p className="mt-0.5 text-caption text-fg-subtle">
            {fmtNum(recorte.aprovados)} de {fmtNum(recorte.decididos)} decididos
          </p>
        </div>
        <div>
          <p className="text-caption text-fg-subtle">Ticket médio</p>
          <p className="mt-1 font-numeric text-h3 font-semibold tabular-nums text-fg">
            {recorte.aprovados > 0 ? fmtMoeda(recorte.ticketMedio) : '—'}
          </p>
          <p className="mt-0.5 font-numeric text-caption tabular-nums text-fg-subtle">
            {fmtMoeda(recorte.valorAprovado)} fechado
          </p>
        </div>
      </div>
    </article>
  );
}

/* ─────────────────────────── Página ──────────────────────────── */

export default function ComercialPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  // FAIL-SOFT: carregarPipeline nunca lança; vem zerado (temDados:false) se
  // vazio, e com erroTransitorio:true quando a leitura falhou por rede/timeout.
  const [pipeline, setPipeline] = useState<PipelineComercial | null>(null);
  // Período das pills (default: Este mês) — TODOS os agregados são do período.
  // Em DEMO, o dataset é um retrato all-time que IGNORA o recorte: a pill nasce
  // em "Tudo" para o rótulo bater com o dado (achado M1 da revisão — "este mês"
  // sobre números de junho era mentira visível num pitch).
  const [periodo, setPeriodo] = useState<Periodo>(DEMO ? 'tudo' : 'mes_atual');

  const carregar = useCallback(async (p: Periodo) => {
    const dados = await carregarPipeline(p);
    setPipeline(dados);
    setEstado('pronto');
  }, []);

  // Guard de sessão + recarga a cada troca de período.
  useEffect(() => {
    guardarSessao(router, () => carregar(periodo));
  }, [router, carregar, periodo]);

  // Troca o período: volta ao skeleton e recarrega o recorte novo.
  const trocarPeriodo = useCallback((p: Periodo) => {
    setEstado('carregando');
    setPeriodo(p);
  }, []);

  // Tentar de novo após um erro transitório: recarrega o MESMO período atual.
  const recarregar = useCallback(() => {
    setEstado('carregando');
    carregar(periodo);
  }, [carregar, periodo]);

  if (estado === 'carregando' || !pipeline) {
    return <PainelSkeleton maxWidth="max-w-5xl" />;
  }

  const frase = FRASE_PERIODO[periodo];

  const cabecalho = (
    <>
      <PageHeader
        overline="Eita Gestão · Comercial"
        titulo="Funil comercial"
        descricao="O funil dos seus orçamentos — conversão, ticket médio e o recorte por canal, direto do que você já orça. Os números são do período selecionado."
        acao={<VoltarPainel />}
      />
      {/* Período do recorte: conversão, ticket, funil e canais são DO período. */}
      <SeletorPeriodo periodo={periodo} aoTrocar={trocarPeriodo} className="mb-6" />
    </>
  );

  // ERRO TRANSITÓRIO: a leitura falhou (timeout/rede/token) — o zero NÃO é
  // "sem orçamentos". Dizemos a verdade e oferecemos tentar de novo; as pills
  // seguem visíveis para o usuário trocar o recorte se quiser.
  if (pipeline.erroTransitorio) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {cabecalho}
        <EmptyState
          icon={CloudWarning}
          titulo="Não foi possível atualizar agora"
          descricao="O funil comercial não pôde ser carregado (conexão instável ou tempo esgotado). Isso não significa que você está sem orçamentos — é só uma falha temporária. Tente de novo."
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
      </main>
    );
  }

  // ESTADO VAZIO honesto: nenhum orçamento no período (vazio real ou fonte
  // ainda ausente no ambiente). As pills continuam visíveis para o usuário
  // alargar o recorte (ex.: "Tudo").
  if (!pipeline.temDados) {
    return (
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
        {cabecalho}
        <EmptyState
          icon={Target}
          titulo={periodo === 'tudo' ? 'Sem orçamentos ainda' : `Sem orçamentos criados · ${frase}`}
          descricao={
            periodo === 'tudo'
              ? 'Quando você criar orçamentos, este funil mostra sozinho a taxa de conversão, o ticket médio e a divisão por canal — sem você digitar nada de novo.'
              : 'Nenhum orçamento foi criado neste período. Troque para "Tudo" para ver o histórico completo do funil.'
          }
        />
      </main>
    );
  }

  const maxQtd = pipeline.funil.reduce((m, e) => Math.max(m, e.quantidade), 0);

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      {cabecalho}

      {/* Banda de resumo: total, decididos, em aberto. */}
      <div className="mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card border border-border bg-surface-raised px-5 py-4 shadow-sm">
        <span className="inline-flex items-center gap-2">
          <Funnel size={18} weight="duotone" aria-hidden className="text-primary" />
          <span className="text-small text-fg-muted">
            <span className="font-numeric font-semibold text-fg">{fmtNum(pipeline.total)}</span>{' '}
            {pipeline.total === 1 ? 'orçamento' : 'orçamentos'} · {frase}
          </span>
        </span>
        <span className="text-small text-fg-subtle">
          <span className="font-numeric font-semibold text-fg-muted">{fmtNum(pipeline.aprovados)}</span>{' '}
          aprovados ·{' '}
          <span className="font-numeric font-semibold text-fg-muted">{fmtNum(pipeline.recusados)}</span>{' '}
          recusados ·{' '}
          <span className="font-numeric font-semibold text-fg-muted">{fmtNum(pipeline.emAberto)}</span>{' '}
          em aberto
        </span>
      </div>

      {/* Métricas-herói: o MEDIDOR de conversão (assinatura GDelta) + ticket médio. */}
      <div className="grid gap-4 sm:grid-cols-2">
        <CardConversao pipeline={pipeline} frasePeriodo={frase} />
        <CardMetrica
          titulo={`Ticket médio · ${frase}`}
          valor={pipeline.aprovados > 0 ? fmtMoeda(pipeline.ticketMedio) : '—'}
          legenda={
            pipeline.aprovados > 0
              ? `${fmtMoeda(pipeline.valorAprovado)} fechados em ${fmtNum(pipeline.aprovados)} ${pipeline.aprovados === 1 ? 'orçamento' : 'orçamentos'}.`
              : 'Aprove um orçamento para o ticket médio aparecer.'
          }
          icone={Receipt}
          acento="bg-primary"
        />
      </div>

      {/* Funil por status do orçamento. */}
      <section className="mt-8">
        <div className="mb-3 flex items-center gap-2">
          <Funnel size={18} weight="duotone" aria-hidden className="text-fg-muted" />
          <h2 className="font-display text-h3 text-fg">Funil por status · {frase}</h2>
        </div>
        <div className="divide-y divide-border rounded-card border border-border bg-surface px-5 py-1 shadow-sm">
          {pipeline.funil.map((etapa) => (
            <LinhaFunil key={etapa.status} etapa={etapa} maxQtd={maxQtd} total={pipeline.total} />
          ))}
        </div>
      </section>

      {/* Recorte por canal (Seguradora × Particular × Cooperativa). */}
      <section className="mt-8">
        <div className="mb-3 flex items-center gap-2">
          <Target size={18} weight="duotone" aria-hidden className="text-fg-muted" />
          <h2 className="font-display text-h3 text-fg">Por canal · {frase}</h2>
        </div>
        {pipeline.canais.length === 0 ? (
          <div className="flex items-center gap-3 rounded-card border border-dashed border-border bg-surface px-5 py-6 text-small text-fg-muted">
            <Hourglass size={20} weight="duotone" aria-hidden className="shrink-0 text-fg-subtle" />
            Vincule um cliente aos orçamentos para ver a divisão entre seguradora e particular.
          </div>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {pipeline.canais.map((recorte) => (
              <CardCanal key={recorte.canal} recorte={recorte} />
            ))}
          </div>
        )}
      </section>

      {/* Honestidade de medição: como conversão e ticket são contados. */}
      <p className="mt-8 text-caption leading-relaxed text-fg-subtle">
        Todos os números são do período selecionado ({frase}), recortado pela data de{' '}
        <span className="text-fg-muted">criação</span> do orçamento — quando ele entrou no funil. A{' '}
        <span className="text-fg-muted">conversão</span> conta só o que foi decidido (aprovado ou
        recusado) — orçamentos em rascunho ou enviados ainda não pesam. O{' '}
        <span className="text-fg-muted">ticket médio</span> e os valores por canal usam o mesmo total
        (itens − desconto) que você vê ao montar o orçamento. Tudo nasce do que você já registra; o
        funil cresce sozinho conforme novos orçamentos entram. O recorte por canal usa o tipo do
        cliente; orçamentos sem cliente aparecem como <span className="text-fg-muted">sem cliente</span>.
      </p>
    </main>
  );
}
