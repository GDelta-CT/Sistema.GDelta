'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Wallet,
  Repeat,
  CurrencyDollar,
  Tag,
  ArrowsClockwise,
  Receipt,
  ChartDonut,
} from '@phosphor-icons/react';
import { guardarSessao } from '@/lib/demo/session';
import { PainelSkeleton } from '@/components/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { StatusChip } from '@/components/ui/status-chip';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { ArcoProporcao } from '@/components/ui/arco-proporcao';
import { SeletorPeriodo } from '@/components/ui/seletor-periodo';
import { FRASE_PERIODO, type Periodo } from '@/lib/periodo';
import { DEMO } from '@/lib/demo/mode';
import {
  carregarDespesas,
  criarDespesa,
  ROTULO_TIPO,
  ROTULO_PERIODICIDADE,
  type ResumoDespesas,
  type Despesa,
  type GrupoCategoria,
  type TipoDespesa,
} from '@/lib/supabase/despesas';
import { Plus } from '@phosphor-icons/react';

/** Categorias comuns — clique preenche (menos digitação). */
const CATEGORIAS_RAPIDAS = ['Aluguel', 'Energia', 'Água', 'Material', 'Marketing', 'Salário', 'Contador', 'Internet'];

/** Título do estado vazio por período (frase natural em PT-BR). */
const TITULO_VAZIO_PERIODO: Record<Periodo, string> = {
  mes_atual: 'Nenhuma despesa este mês',
  mes_anterior: 'Nenhuma despesa no mês passado',
  ultimos_90: 'Nenhuma despesa nos últimos 90 dias',
  tudo: 'Nenhuma despesa lançada ainda',
};

type Estado = 'carregando' | 'pronto';

/* ─────────────────────────── Formatação ──────────────────────────── */

const fmtMoeda = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const fmtMoedaExata = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

const fmtPct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/** Competência ISO (YYYY-MM-DD) → "mês/aaaa" curto (sem fuso, lê só a string). */
function fmtCompetencia(iso: string): string {
  const [ano, mes] = iso.split('-');
  const meses = [
    'jan', 'fev', 'mar', 'abr', 'mai', 'jun',
    'jul', 'ago', 'set', 'out', 'nov', 'dez',
  ];
  const i = Number(mes) - 1;
  if (!ano || i < 0 || i > 11) return iso;
  return `${meses[i]}/${ano}`;
}

/* ─────────────── Instrumento: proporção fixa × variável (arco duplo) ──────── */

/**
 * Legenda de um segmento do arco: ponto na cor do segmento + rótulo + valor.
 * Cores de CATEGORIA (primário p/ fixa, neutro p/ variável) — categoria não
 * carrega semáforo; verde/vermelho ficam reservados para estado de verdade.
 */
function LegendaSegmento({
  rotulo,
  valor,
  qtd,
  pct,
  ponto,
  Icone,
}: {
  rotulo: string;
  valor: number;
  qtd: number;
  /** % do total geral (null quando não há total). */
  pct: number | null;
  /** Classe do ponto-legenda (mesma cor do segmento do arco; token). */
  ponto: string;
  Icone: typeof Wallet;
}) {
  return (
    <div className="min-w-0">
      <p className="inline-flex items-center gap-2 text-caption font-medium text-fg-muted">
        <span aria-hidden className={`h-2 w-2 shrink-0 rounded-pill ${ponto}`} />
        <Icone size={14} weight="duotone" aria-hidden className="shrink-0 text-fg-subtle" />
        {rotulo}
      </p>
      <p className="mt-1.5 font-numeric text-body-lg font-semibold leading-none tabular-nums text-fg">
        {fmtMoeda(valor)}
      </p>
      <p className="mt-1.5 font-numeric text-caption tabular-nums text-fg-subtle">
        {pct === null ? 'sem lançamentos' : `${fmtPct(pct)} do total`} · {qtd}{' '}
        {qtd === 1 ? 'lançamento' : 'lançamentos'}
      </p>
    </div>
  );
}

/* ─────────────────────────── Linha de despesa ──────────────────────────── */

function LinhaDespesa({ despesa }: { despesa: Despesa }) {
  return (
    <div className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-1 px-4 py-3 sm:px-5">
      <div className="min-w-0">
        <p className="truncate text-small text-fg">{despesa.descricao}</p>
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-caption text-fg-subtle">{fmtCompetencia(despesa.data_competencia)}</span>
          <Chip tone={despesa.tipo === 'fixa' ? 'primary' : 'neutral'}>
            {ROTULO_TIPO[despesa.tipo]}
          </Chip>
          {despesa.recorrente && despesa.periodicidade && (
            <Chip tone="neutral" icon={ArrowsClockwise}>
              {ROTULO_PERIODICIDADE[despesa.periodicidade]}
            </Chip>
          )}
        </div>
      </div>
      <span className="justify-self-end font-numeric text-small font-medium tabular-nums text-fg">
        {fmtMoedaExata(despesa.valor)}
      </span>
    </div>
  );
}

/* ─────────────────────────── Grupo por categoria ──────────────────────────── */

function GrupoCategoriaBloco({
  grupo,
  pctDoTotal,
}: {
  grupo: GrupoCategoria;
  pctDoTotal: number | null;
}) {
  return (
    <section className="overflow-hidden rounded-panel border border-border bg-surface shadow-sm">
      <div className="flex items-center justify-between gap-3 border-b border-border bg-surface-sunken px-4 py-3 sm:px-5">
        <h3 className="inline-flex items-center gap-2 text-small font-medium text-fg">
          <Tag size={16} weight="duotone" aria-hidden className="text-primary" />
          {grupo.rotulo}
          <span className="font-numeric text-caption tabular-nums text-fg-subtle">
            ({grupo.qtd})
          </span>
        </h3>
        <div className="text-right">
          <p className="font-numeric text-small font-semibold tabular-nums text-fg">
            {fmtMoeda(grupo.total)}
          </p>
          {pctDoTotal !== null && (
            <p className="font-numeric text-caption tabular-nums text-fg-subtle">
              {fmtPct(pctDoTotal)}
            </p>
          )}
        </div>
      </div>
      <div className="divide-y divide-border/60">
        {grupo.itens.map((d) => (
          <LinhaDespesa key={d.id} despesa={d} />
        ))}
      </div>
    </section>
  );
}

/* ─────────────────────────── Página ──────────────────────────── */

export default function DespesasPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  // FAIL-SOFT: carregarDespesas nunca lança; guardamos o resumo completo.
  const [resumo, setResumo] = useState<ResumoDespesas | null>(null);
  // Período das pills (default: Este mês — a leitura do dia a dia).
  const [periodo, setPeriodo] = useState<Periodo>('mes_atual');

  const carregar = useCallback(async (p: Periodo) => {
    const dados = await carregarDespesas(p);
    setResumo(dados);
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

  // Formulário "Lançar despesa" — o que faltava: a tela só mostrava, não deixava
  // lançar. Menos digitação: categoria por chips, competência = hoje (default do
  // banco), tipo padrão "variável".
  const [aberto, setAberto] = useState(false);
  const [fDescricao, setFDescricao] = useState('');
  const [fValor, setFValor] = useState('');
  const [fTipo, setFTipo] = useState<TipoDespesa>('variavel');
  const [fCategoria, setFCategoria] = useState('');
  const [fRecorrente, setFRecorrente] = useState(false);
  const [salvandoDespesa, setSalvandoDespesa] = useState(false);
  const [avisoDespesa, setAvisoDespesa] = useState<{ tom: 'erro' | 'info'; texto: string } | null>(null);

  async function lancarDespesa() {
    if (salvandoDespesa) return;
    setSalvandoDespesa(true);
    setAvisoDespesa(null);
    const r = await criarDespesa({
      descricao: fDescricao,
      valor: Number(fValor.replace(',', '.')) || 0,
      tipo: fTipo,
      categoria: fCategoria || null,
      recorrente: fRecorrente,
      periodicidade: fRecorrente ? 'mensal' : null,
    });
    setSalvandoDespesa(false);
    if (r.status === 'success') {
      setFDescricao('');
      setFValor('');
      setFCategoria('');
      setFRecorrente(false);
      setAberto(false);
      await carregar(periodo);
    } else {
      setAvisoDespesa({ tom: DEMO ? 'info' : 'erro', texto: r.message });
    }
  }

  if (estado === 'carregando' || !resumo) {
    return <PainelSkeleton maxWidth="max-w-4xl" />;
  }

  const { porTipo, totalGeral, qtdTotal, porCategoria, aguardandoDados, temDados } = resumo;
  const pctFixa = totalGeral > 0 ? (porTipo.fixa.total / totalGeral) * 100 : null;
  const pctVariavel = totalGeral > 0 ? (porTipo.variavel.total / totalGeral) * 100 : null;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · Despesas"
        titulo="Despesas fixas e variáveis"
        descricao="Os gastos operacionais da oficina por competência — fixas (aluguel, software) e variáveis (caixa), agrupadas por categoria. É o que alimenta a linha de Despesas Operacionais da DRE."
        acao={<VoltarPainel />}
      />

      {/* Período do recorte: tudo abaixo (arco, total, categorias) é do período. */}
      <SeletorPeriodo periodo={periodo} aoTrocar={trocarPeriodo} className="mb-6" />

      {/* LANÇAR DESPESA — a ação principal da tela (era o que faltava: só mostrava). */}
      <section className="mb-6 overflow-hidden rounded-panel border border-primary/25 bg-surface-raised shadow-sm">
        <button
          type="button"
          onClick={() => { setAberto((v) => !v); setAvisoDespesa(null); }}
          aria-expanded={aberto}
          className="flex w-full items-center gap-3 px-6 py-4 text-left transition-colors hover:bg-surface-sunken/50"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary ring-1 ring-inset ring-primary/15">
            <Plus size={22} weight="bold" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-body font-semibold text-fg">Lançar despesa</span>
            <span className="block text-caption text-fg-subtle">Aluguel, energia, material, marketing — o gasto entra na DRE na hora.</span>
          </span>
          <span className="text-small font-medium text-primary">{aberto ? 'Fechar' : 'Abrir'}</span>
        </button>

        {aberto && (
          <div className="space-y-3 border-t border-border p-6">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                value={fDescricao}
                onChange={(e) => setFDescricao(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lancarDespesa(); } }}
                placeholder="Descrição (ex.: Aluguel do galpão)"
                aria-label="Descrição da despesa"
                className="flex-[2] rounded-control border border-border bg-surface px-3 py-2 text-small text-fg outline-none transition-colors focus:border-primary"
                autoFocus
              />
              <div className="flex flex-1 items-center rounded-control border border-border bg-surface px-3 focus-within:border-primary">
                <span className="text-small text-fg-subtle">R$</span>
                <input
                  value={fValor}
                  onChange={(e) => setFValor(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lancarDespesa(); } }}
                  placeholder="0,00"
                  inputMode="decimal"
                  aria-label="Valor da despesa"
                  className="min-w-0 flex-1 bg-transparent px-2 py-2 text-right font-numeric text-small text-fg outline-none"
                />
              </div>
            </div>

            {/* Tipo: fixa × variável (toggle, sem digitar). */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-caption text-fg-subtle">Tipo:</span>
              {(['variavel', 'fixa'] as TipoDespesa[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => { setFTipo(t); if (t === 'variavel') setFRecorrente(false); }}
                  aria-pressed={fTipo === t}
                  className={`inline-flex min-h-11 items-center rounded-control border px-3 text-caption font-medium transition-colors ${
                    fTipo === t ? 'border-primary bg-primary/10 text-primary' : 'border-border text-fg-muted hover:border-border-strong'
                  }`}
                >
                  {ROTULO_TIPO[t]}
                </button>
              ))}
              {fTipo === 'fixa' && (
                <label className="ml-1 inline-flex min-h-11 items-center gap-1.5 px-1 text-caption text-fg-muted">
                  <input type="checkbox" checked={fRecorrente} onChange={(e) => setFRecorrente(e.target.checked)} className="accent-primary" />
                  repete todo mês
                </label>
              )}
            </div>

            {/* Categoria: chips que preenchem (menos digitação). */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-caption text-fg-subtle">Categoria:</span>
              {CATEGORIAS_RAPIDAS.map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setFCategoria(fCategoria === c ? '' : c)}
                  aria-pressed={fCategoria === c}
                  className={`inline-flex min-h-11 items-center rounded-control border px-2.5 text-caption transition-colors ${
                    fCategoria === c ? 'border-primary bg-primary/10 text-primary' : 'border-border text-fg-muted hover:border-border-strong'
                  }`}
                >
                  {c}
                </button>
              ))}
              <input
                value={CATEGORIAS_RAPIDAS.includes(fCategoria) ? '' : fCategoria}
                onChange={(e) => setFCategoria(e.target.value)}
                placeholder="outra…"
                aria-label="Categoria personalizada"
                className="min-h-11 w-24 rounded-control border border-border bg-surface px-2.5 text-caption text-fg outline-none focus:border-primary"
              />
            </div>

            {avisoDespesa && (
              <p role={avisoDespesa.tom === 'erro' ? 'alert' : 'status'} className={`text-caption ${avisoDespesa.tom === 'erro' ? 'text-danger' : 'text-fg-muted'}`}>
                {avisoDespesa.texto}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={lancarDespesa}
                disabled={salvandoDespesa}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-primary px-4 text-small font-semibold text-on-primary shadow-sm transition-colors hover:bg-primary-hover disabled:opacity-60"
              >
                {salvandoDespesa ? 'Lançando…' : 'Lançar despesa'}
              </button>
              <button type="button" onClick={() => { setAberto(false); setAvisoDespesa(null); }} className="text-small text-fg-muted transition-colors hover:text-fg">
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      {/* O INSTRUMENTO da tela: arco duplo com a proporção fixa × variável —
          quanto do gasto é compromisso recorrente e quanto respira com o mês.
          Sempre visível (zera honesto: sem dados, o arco fica no trilho neutro). */}
      <section
        aria-label="Proporção entre despesas fixas e variáveis"
        className="mb-6 rounded-panel border border-border bg-surface-raised p-6 shadow-sm"
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="inline-flex items-center gap-2 text-small font-medium text-fg">
            <ChartDonut size={18} weight="duotone" aria-hidden className="text-primary" />
            Fixas × variáveis · {FRASE_PERIODO[periodo]}
          </h2>
          <span className="font-numeric text-caption tabular-nums text-fg-subtle">
            {qtdTotal} {qtdTotal === 1 ? 'lançamento' : 'lançamentos'}
          </span>
        </div>

        <div className="mt-5 flex flex-col items-center gap-x-8 gap-y-5 sm:flex-row">
          <div className="flex shrink-0 flex-col items-center">
            <ArcoProporcao
              fracao={pctFixa !== null ? pctFixa / 100 : 0}
              vazio={pctFixa === null}
              corA="var(--primary)"
              corB="var(--border-strong)"
              ariaLabel={
                pctFixa === null
                  ? 'Sem despesas no período ainda'
                  : `Despesas: ${fmtPct(pctFixa)} fixas e ${fmtPct(pctVariavel ?? 0)} variáveis`
              }
              className="max-w-[10rem]"
            >
              <span className="font-numeric text-h2 font-semibold leading-none tabular-nums text-fg">
                {pctFixa === null ? '—' : fmtPct(pctFixa)}
              </span>
            </ArcoProporcao>
            <span className="mt-1 text-caption text-fg-subtle">fixas</span>
          </div>

          <div className="grid w-full flex-1 grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
            <LegendaSegmento
              rotulo="Despesas fixas"
              valor={porTipo.fixa.total}
              qtd={porTipo.fixa.qtd}
              pct={pctFixa}
              ponto="bg-primary"
              Icone={Repeat}
            />
            <LegendaSegmento
              rotulo="Despesas variáveis"
              valor={porTipo.variavel.total}
              qtd={porTipo.variavel.qtd}
              pct={pctVariavel}
              ponto="bg-border-strong"
              Icone={CurrencyDollar}
            />
          </div>
        </div>
      </section>

      {/* Faixa de total geral: a leitura única que a aba 💸 sempre mostra. */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-2 rounded-card border border-border bg-surface px-5 py-4 shadow-sm">
        <span className="inline-flex items-center gap-2">
          <Wallet size={18} weight="duotone" aria-hidden className="text-primary" />
          <span className="text-small text-fg-muted">
            <span className="font-numeric font-semibold text-fg">{qtdTotal}</span>{' '}
            {qtdTotal === 1 ? 'despesa lançada' : 'despesas lançadas'} · {FRASE_PERIODO[periodo]}
          </span>
        </span>
        <span className="inline-flex items-baseline gap-2 text-small text-fg-muted">
          Total de despesas:
          <span className="font-numeric text-h3 font-semibold tabular-nums text-fg">
            {fmtMoeda(totalGeral)}
          </span>
        </span>
      </div>

      {/* Corpo: agrupamento por categoria · estado vazio honesto. */}
      {aguardandoDados ? (
        <EmptyState
          icon={Receipt}
          titulo="Aguardando dados"
          descricao="Este módulo liga sozinho quando você começar a lançar os gastos da oficina — aluguel, energia, material, marketing. Nada precisa ser configurado aqui."
        />
      ) : !temDados ? (
        <EmptyState
          icon={Wallet}
          titulo={TITULO_VAZIO_PERIODO[periodo]}
          descricao={
            periodo === 'tudo'
              ? 'Quando os gastos operacionais forem registrados (aluguel, energia, material, marketing), eles aparecem aqui — somados por tipo e agrupados por categoria.'
              : 'Não há lançamentos com competência neste período. Troque para "Tudo" para ver o histórico completo, ou lance uma despesa nova acima.'
          }
        />
      ) : (
        <div className="space-y-6">
          <h2 className="text-overline uppercase tracking-[0.12em] text-fg-subtle">
            Por categoria
          </h2>
          {porCategoria.map((grupo) => (
            <GrupoCategoriaBloco
              key={grupo.categoria ?? '__sem_categoria__'}
              grupo={grupo}
              pctDoTotal={totalGeral > 0 ? (grupo.total / totalGeral) * 100 : null}
            />
          ))}
        </div>
      )}

      {/* Honestidade de medição: de onde nasce e o que ainda falta. */}
      <p className="mt-8 text-caption leading-relaxed text-fg-subtle">
        {aguardandoDados ? (
          <>
            Esta tela já está pronta: ela lê as despesas por competência e mostra{' '}
            <span className="text-fg-muted">aguardando dados</span> enquanto não houver lançamentos —
            sem erro e sem número inventado. Quando os gastos começarem a entrar, fixas e variáveis
            aparecem sozinhas.
          </>
        ) : (
          <>
            As despesas são lidas por competência (o mês a que o gasto pertence), recortadas pelo
            período selecionado ({FRASE_PERIODO[periodo]}), somadas por tipo (fixa × variável) e
            agrupadas por categoria. Os mesmos números alimentam a linha de Despesas Operacionais
            da DRE.
          </>
        )}
      </p>

      {/* Status discreto da fonte, alinhado ao padrão das telas. */}
      <div className="mt-4">
        <StatusChip tone={aguardandoDados ? 'neutral' : 'success'} icon={aguardandoDados ? Receipt : Wallet}>
          {aguardandoDados ? 'Aguardando dados' : 'Fonte ao vivo'}
        </StatusChip>
      </div>
    </main>
  );
}
