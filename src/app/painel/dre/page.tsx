'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Receipt, TrendUp, ChartLineUp, Scales } from '@phosphor-icons/react';
import { guardarSessao } from '@/lib/demo/session';
import { PainelSkeleton } from '@/components/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { StatusChip } from '@/components/ui/status-chip';
import { Medidor } from '@/components/ui/medidor';
import { SeletorPeriodo } from '@/components/ui/seletor-periodo';
import { FRASE_PERIODO, type Periodo } from '@/lib/periodo';
import { statusMargem, type ChipTone } from '@/lib/status';
import {
  carregarDre,
  DRE_META,
  type Dre,
  type DreLinha,
  type DreDerivado,
  type DrePapel,
} from '@/lib/supabase/dre';

type Estado = 'carregando' | 'pronto';

/* ─────────────────────────── Formatação ──────────────────────────── */

const fmtMoeda = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const fmtPct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;
const fmtMultiplo = (n: number) =>
  `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}×`;

/** Formata o valor de uma linha conforme seu papel/sinal (deduções vêm com −). */
function fmtValorLinha(linha: DreLinha): string {
  if (linha.aguardandoDados || linha.valor === null) return '—';
  const meta = DRE_META[linha.chave];
  const base = fmtMoeda(Math.abs(linha.valor));
  // Linhas subtrativas (deduções/custos) mostram o sinal de menos só quando
  // têm valor; subtotais e grupos mostram o valor cru (a hierarquia já dá o
  // sentido). Linha subtrativa com valor zero fica neutra.
  if (meta.sinal === 'subtrai' && linha.valor !== 0) return `−${base}`;
  return base;
}

/* ─────────────────────────── Estilo por papel ──────────────────────────── */

/** Recuo do rótulo por papel (detalhe é recuado sob o grupo). */
const RECUO_PAPEL: Record<DrePapel, string> = {
  grupo: 'pl-0',
  detalhe: 'pl-5',
  deducao: 'pl-0',
  subtotal: 'pl-0',
  resultado: 'pl-0',
};

/** Peso/tom do rótulo por papel. */
const ROTULO_PAPEL: Record<DrePapel, string> = {
  grupo: 'font-medium text-fg',
  detalhe: 'text-fg-muted',
  deducao: 'font-medium text-fg',
  subtotal: 'font-semibold text-fg',
  resultado: 'font-semibold text-fg',
};

/** Peso/tom do valor por papel. */
const VALOR_PAPEL: Record<DrePapel, string> = {
  grupo: 'font-numeric tabular-nums text-fg',
  detalhe: 'font-numeric tabular-nums text-fg-muted',
  deducao: 'font-numeric tabular-nums text-fg',
  subtotal: 'font-numeric font-semibold tabular-nums text-fg',
  resultado: 'font-numeric font-semibold tabular-nums text-fg',
};

/* ─────────────────────────── Linha da DRE ──────────────────────────── */

function LinhaDre({ linha }: { linha: DreLinha }) {
  const meta = DRE_META[linha.chave];
  const aguardando = linha.aguardandoDados;
  const ehSubtotal = meta.papel === 'subtotal';

  return (
    <div
      className={`grid grid-cols-[1fr_auto_auto] items-baseline gap-x-4 gap-y-1 px-4 py-2.5 sm:px-5 ${
        ehSubtotal ? 'border-y border-border bg-surface-sunken/60' : ''
      }`}
    >
      {/* Rótulo + nota honesta quando aguardando. */}
      <div className={`min-w-0 ${RECUO_PAPEL[meta.papel]}`}>
        <p className={`text-small leading-snug ${ROTULO_PAPEL[meta.papel]}`}>{meta.nome}</p>
        {aguardando && linha.nota && (
          <p className="mt-0.5 text-caption leading-relaxed text-fg-subtle">{linha.nota}</p>
        )}
        {!aguardando && linha.nota && meta.papel !== 'detalhe' && (
          <p className="mt-0.5 text-caption leading-relaxed text-fg-subtle">{linha.nota}</p>
        )}
      </div>

      {/* % AV (análise vertical sobre a receita). */}
      <span className="justify-self-end font-numeric text-caption tabular-nums text-fg-subtle">
        {linha.avPct === null ? '' : fmtPct(linha.avPct)}
      </span>

      {/* Valor monetário (ou — / "aguardando"). */}
      <span
        className={`justify-self-end text-small ${
          aguardando ? 'font-numeric tabular-nums text-fg-subtle' : VALOR_PAPEL[meta.papel]
        }`}
      >
        {aguardando ? (
          <span className="text-caption text-fg-subtle">aguardando dados</span>
        ) : (
          fmtValorLinha(linha)
        )}
      </span>
    </div>
  );
}

/** Cor do traço do Medidor (arco) por tom do semáforo — token/var, nunca cor crua. */
const TRACO_TONE: Record<ChipTone, string> = {
  primary: 'var(--primary)',
  success: 'var(--success)',
  warning: 'var(--warning)',
  danger: 'var(--danger)',
  neutral: 'var(--border-strong)',
};

/* ─────────────────────────── Derivado (chip) ──────────────────────────── */

function CardDerivado({ derivado }: { derivado: DreDerivado }) {
  const aguardando = derivado.aguardandoDados;
  const valorFmt =
    aguardando || derivado.valor === null
      ? '—'
      : derivado.unidade === 'moeda'
        ? fmtMoeda(derivado.valor)
        : fmtMultiplo(derivado.valor);

  const Icone = derivado.chave === 'markup' ? TrendUp : Scales;

  return (
    <article className="flex flex-col gap-2 rounded-card border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center gap-2">
        <Icone size={18} weight="duotone" aria-hidden className="text-primary" />
        <h3 className="text-small font-medium text-fg">{derivado.nome}</h3>
      </div>
      <p
        className={`font-numeric text-h2 leading-none tabular-nums ${
          aguardando ? 'text-fg-subtle' : 'text-fg'
        }`}
      >
        {valorFmt}
      </p>
      <p className="text-caption leading-relaxed text-fg-subtle">{derivado.nota}</p>
    </article>
  );
}

/* ─────────────────────────── Página ──────────────────────────── */

export default function DrePage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  // FAIL-SOFT: carregarDre nunca lança; guardamos a DRE completa.
  const [dre, setDre] = useState<Dre | null>(null);
  // Período das pills (default: Este mês — a DRE é, antes de tudo, "do mês").
  const [periodo, setPeriodo] = useState<Periodo>('mes_atual');

  const carregar = useCallback(async (p: Periodo) => {
    const dados = await carregarDre(p);
    setDre(dados);
    setEstado('pronto');
  }, []);

  // Guard de sessão + recarga a cada troca de período.
  useEffect(() => {
    guardarSessao(router, () => carregar(periodo));
  }, [router, carregar, periodo]);

  // Troca o período: volta ao skeleton e recarrega a DRE do novo recorte.
  const trocarPeriodo = useCallback((p: Periodo) => {
    setEstado('carregando');
    setPeriodo(p);
  }, []);

  if (estado === 'carregando' || !dre) {
    return <PainelSkeleton maxWidth="max-w-7xl" />;
  }

  // Linha-herói: o Resultado Líquido (último da ordem). Ainda aguardando dados
  // até deduções/folha/despesas/impostos entrarem — número-herói honesto ("—").
  const resultado = dre.linhas.find((l) => l.chave === 'resultado_liquido') as DreLinha;
  // Lucro bruto parcial é a medida AO VIVO mais "alta" que conseguimos hoje;
  // serve de prova visível de que a DRE respira do que já existe.
  const lucroBruto = dre.linhas.find((l) => l.chave === 'lucro_bruto') as DreLinha;

  const aoVivo = dre.linhas.filter((l) => !l.aguardandoDados).length;
  const total = dre.linhas.length;

  // Semáforo do herói: usa a margem do lucro bruto parcial (AV) quando há base;
  // é a leitura honesta de saúde enquanto o resultado líquido não fecha.
  const margemHeroi = lucroBruto.avPct;
  const heroiTone = margemHeroi !== null ? statusMargem(margemHeroi).tone : 'neutral';

  // Herói do Resultado Líquido, DIRIGIDO PELO DADO (nunca contradiz a tabela):
  // fica "—/Aguardando dados" enquanto a linha não fecha (ex.: oficina real sem
  // folha lançada); quando o modelo entrega o número (ex.: demo completa), o
  // herói mostra o MESMO valor da tabela (fmtValorLinha), com tom lucro/prejuízo.
  const resultadoPronto = !resultado.aguardandoDados && resultado.valor !== null;
  const resultadoTone: ChipTone = !resultadoPronto
    ? 'neutral'
    : resultado.valor! > 0
      ? 'success'
      : resultado.valor! < 0
        ? 'danger'
        : 'neutral';
  const resultadoLabel = !resultadoPronto
    ? 'Aguardando dados'
    : resultado.valor! > 0
      ? 'Lucro'
      : resultado.valor! < 0
        ? 'Prejuízo'
        : 'Zerado';

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · DRE"
        titulo="Demonstração de resultado"
        descricao={`A DRE em estrutura contábil-padrão — da receita das suas OS ao resultado líquido, com análise vertical e os derivados de gestão. Recorte: ${FRASE_PERIODO[periodo]}.`}
        acao={<VoltarPainel />}
      />

      {/* Período do recorte: mesmas pills das telas Despesas e Comercial. */}
      <SeletorPeriodo periodo={periodo} aoTrocar={trocarPeriodo} className={periodo === 'ultimos_90' ? 'mb-2' : 'mb-6'} />
      {/* Honestidade do bucket (achado M1 da revisão): a linha de despesas da
          DRE agrega por COMPETÊNCIA MENSAL (v_dre_despesas); no recorte "90
          dias" entram os meses INTEIROS que tocam a janela — pode divergir da
          tela Despesas, que corta dia a dia. Avisar em vez de deixar o dono
          descobrir comparando as duas telas. */}
      {periodo === 'ultimos_90' && (
        <p className="mb-6 max-w-prose text-caption text-fg-subtle">
          No recorte de 90 dias, as despesas entram por competência mensal — os meses inteiros que
          tocam a janela. O total pode diferir da tela Despesas, que corta dia a dia.
        </p>
      )}

      {/* Layout assimétrico (mesmo padrão da tela Financeiro): as linhas
          contábeis vivem na coluna larga; o resultado-herói, a margem e os
          derivados ficam num aside sticky que acompanha a rolagem. */}
      <div className="grid gap-6 lg:grid-cols-12">
        {/* ==================== RESUMO (aside sticky) ==================== */}
        <aside className="min-w-0 lg:col-span-4">
          <div className="space-y-5 lg:sticky lg:top-6">
            {/* Herói: Resultado líquido — honesto enquanto não fecha. */}
            <article className="relative overflow-hidden rounded-panel border border-border bg-surface-raised p-6 shadow-lg">
              <span
                aria-hidden
                className={`absolute inset-x-0 top-0 h-0.5 ${
                  resultadoTone === 'success'
                    ? 'bg-success-bg'
                    : resultadoTone === 'danger'
                      ? 'bg-danger-bg'
                      : 'bg-border-strong'
                }`}
              />
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-small font-medium text-fg">Resultado líquido</h2>
                <StatusChip tone={resultadoTone} icon={Receipt}>
                  {resultadoLabel}
                </StatusChip>
              </div>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
                <p
                  className={`font-numeric text-metric leading-none tracking-tight tabular-nums ${
                    !resultadoPronto
                      ? 'text-fg-subtle'
                      : resultadoTone === 'success'
                        ? 'text-success'
                        : resultadoTone === 'danger'
                          ? 'text-danger'
                          : 'text-fg'
                  }`}
                >
                  {resultadoPronto ? fmtValorLinha(resultado) : '—'}
                </p>
                {resultadoPronto && resultado.avPct !== null && (
                  <span className="font-numeric text-small tabular-nums text-fg-subtle">
                    {fmtPct(resultado.avPct)} da receita
                  </span>
                )}
              </div>
              <p className="mt-3 text-caption leading-relaxed text-fg-subtle">{resultado.nota}</p>
            </article>

            {/* Lucro bruto parcial — a medida AO VIVO que prova a tela, agora
                com o mostrador da margem bruta (a assinatura GDelta). */}
            <article className="relative overflow-hidden rounded-panel border border-border bg-surface-raised p-6 shadow-sm">
              <span
                aria-hidden
                className={`absolute inset-x-0 top-0 h-0.5 ${
                  heroiTone === 'success'
                    ? 'bg-success-bg'
                    : heroiTone === 'warning'
                      ? 'bg-warning-bg'
                      : heroiTone === 'danger'
                        ? 'bg-danger-bg'
                        : 'bg-border-strong'
                }`}
              />
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-small font-medium text-fg">Lucro bruto (parcial)</h2>
                {margemHeroi !== null && (
                  <StatusChip tone={heroiTone} icon={TrendUp}>
                    {statusMargem(margemHeroi).label}
                  </StatusChip>
                )}
              </div>
              <div className="mt-3 flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
                <p
                  className={`font-numeric text-metric leading-none tracking-tight tabular-nums ${
                    lucroBruto.aguardandoDados || lucroBruto.valor === null
                      ? 'text-fg-subtle'
                      : heroiTone === 'success'
                        ? 'text-success'
                        : heroiTone === 'warning'
                          ? 'text-warning'
                          : heroiTone === 'danger'
                            ? 'text-danger'
                            : 'text-fg'
                  }`}
                >
                  {lucroBruto.aguardandoDados || lucroBruto.valor === null
                    ? '—'
                    : fmtMoeda(lucroBruto.valor)}
                </p>
                {/* Mostrador mini: a margem bruta (AV) preenche o arco. */}
                {margemHeroi !== null && (
                  <Medidor
                    fracao={Math.max(0, Math.min(100, margemHeroi)) / 100}
                    traco={TRACO_TONE[heroiTone]}
                    ariaLabel={`Margem bruta ${fmtPct(margemHeroi)}`}
                    className="max-w-[7rem] shrink-0"
                  >
                    <span
                      className={`font-numeric text-small font-semibold tabular-nums ${
                        heroiTone === 'success'
                          ? 'text-success'
                          : heroiTone === 'warning'
                            ? 'text-warning'
                            : heroiTone === 'danger'
                              ? 'text-danger'
                              : 'text-fg-subtle'
                      }`}
                    >
                      {fmtPct(margemHeroi)}
                    </span>
                  </Medidor>
                )}
              </div>
              <p className="mt-3 text-caption leading-relaxed text-fg-subtle">
                {margemHeroi !== null
                  ? `Margem bruta ${fmtPct(margemHeroi)} · receita − peças − tintas (sem folha/ISS ainda).`
                  : 'Aprove e produza OS para a DRE começar a respirar.'}
              </p>
            </article>

            {/* Derivados de gestão: Markup e Ponto de Equilíbrio. */}
            <section aria-labelledby="derivados-titulo">
              <h2
                id="derivados-titulo"
                className="mb-3 mt-5 text-overline uppercase tracking-[0.12em] text-fg-subtle"
              >
                Derivados de gestão
              </h2>
              <div className="grid gap-5">
                {dre.derivados.map((d) => (
                  <CardDerivado key={d.chave} derivado={d} />
                ))}
              </div>
            </section>
          </div>
        </aside>

        {/* ==================== LINHAS CONTÁBEIS (coluna larga) ==================== */}
        <div className="min-w-0 space-y-6 lg:col-span-8">
          {/* Resumo da medição: quantas linhas ao vivo / quantas OS no agregado. */}
          <div className="flex flex-wrap items-center gap-x-6 gap-y-2 rounded-card border border-border bg-surface px-5 py-4 shadow-sm">
            <span className="inline-flex items-center gap-2">
              <ChartLineUp size={18} weight="duotone" aria-hidden className="text-primary" />
              <span className="text-small text-fg-muted">
                <span className="font-numeric font-semibold text-fg">{aoVivo}</span> de{' '}
                <span className="font-numeric font-semibold text-fg">{total}</span> linhas ao vivo
              </span>
            </span>
            <span className="text-small text-fg-subtle">
              <span className="font-numeric font-semibold text-fg-muted">{dre.qtdOs}</span>{' '}
              {dre.qtdOs === 1 ? 'OS concluída/entregue' : 'OS concluídas/entregues'} ·{' '}
              {FRASE_PERIODO[periodo]} ·{' '}
              {dre.baseAv === null
                ? 'sem base de AV'
                : `base de AV ${fmtMoeda(dre.baseAv)}`}
            </span>
          </div>

          {/* A DRE: linhas hierárquicas, com cabeçalho de colunas. */}
          <section className="overflow-hidden rounded-panel border border-border bg-surface shadow-sm">
            {/* Cabeçalho de colunas. */}
            <div className="grid grid-cols-[1fr_auto_auto] items-baseline gap-x-4 border-b border-border bg-surface-sunken px-4 py-2.5 sm:px-5">
              <span className="text-overline uppercase tracking-[0.12em] text-fg-subtle">Conta</span>
              <span className="justify-self-end text-overline uppercase tracking-[0.12em] text-fg-subtle">
                AV %
              </span>
              <span className="justify-self-end text-overline uppercase tracking-[0.12em] text-fg-subtle">
                Valor
              </span>
            </div>

            <div className="divide-y divide-border/60">
              {dre.linhas.map((linha) => (
                <LinhaDre key={linha.chave} linha={linha} />
              ))}
            </div>
          </section>
        </div>
      </div>

      {/* Honestidade de medição — na língua do dono, sem jargão de infra. */}
      <p className="mt-8 text-caption leading-relaxed text-fg-subtle">
        A DRE mostra o período selecionado ({FRASE_PERIODO[periodo]}) e conta apenas a{' '}
        <span className="text-fg-muted">receita de OS concluídas e entregues</span> (receita
        reconhecida) — OS abertas ou em produção ainda não geraram receita realizável e ficam de
        fora. A receita bruta, o custo de peças, o custo de tintas/insumos, o lucro bruto parcial e
        as <span className="text-fg-muted">despesas operacionais</span> (do módulo Despesas, por
        competência) nascem do que você já registra. Deduções (ISS), mão-de-obra direta (folha) e
        impostos ficam <span className="text-fg-muted">aguardando dados</span> e entram sozinhos
        quando esses lançamentos começarem a existir no sistema — a DRE fecha sem mudar a tela. A
        análise vertical usa a receita bruta como base enquanto as deduções não entram.
      </p>
    </main>
  );
}
