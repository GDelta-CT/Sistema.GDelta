'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Gauge,
  Car,
  User,
  Clock,
  WarningCircle,
  ArrowRight,
  Wrench,
} from '@phosphor-icons/react';
import { DEMO } from '@/lib/demo/mode';
import { guardarSessao } from '@/lib/demo/session';
import {
  listarOsComercial,
  listarPatio,
  atualizarStatusOs,
  type OsComercialComRefs,
  type PatioLinha,
  type StatusOs,
} from '@/lib/supabase/os-comercial';
import { statusOs, type ChipTone } from '@/lib/status';
import { PainelSkeleton } from '@/components/skeleton';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { StatusChip } from '@/components/ui/status-chip';

type Estado = 'carregando' | 'pronto';

const fmt = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

/**
 * Colunas do quadro pelo status COMERCIAL da OS. "Cancelada" fica FORA do
 * quadro (não é uma etapa da jornada — é uma saída dela).
 */
const COLUNAS: { status: StatusOs; titulo: string }[] = [
  { status: 'aberta', titulo: 'Na fila' },
  { status: 'em_producao', titulo: 'Em produção' },
  { status: 'concluida', titulo: 'Pronta' },
  { status: 'entregue', titulo: 'Entregue' },
];

/** Próximo status na jornada aberta -> em_producao -> concluida -> entregue. */
const PROXIMO_STATUS: Partial<Record<StatusOs, StatusOs>> = {
  aberta: 'em_producao',
  em_producao: 'concluida',
  concluida: 'entregue',
};

/** Rótulo do botão "Avançar" por status atual (nomeia o destino, não o verbo). */
const ROTULO_AVANCAR: Partial<Record<StatusOs, string>> = {
  aberta: 'Levar p/ produção',
  em_producao: 'Marcar como pronta',
  concluida: 'Marcar como entregue',
};

/**
 * Semáforo de dias-na-oficina por faixa. Benchmark do setor (funilaria/pintura
 * BR): ciclo saudável fica entre 5-7 dias; por isso a faixa "success" cobre até
 * 7 dias, "warning" o intervalo de alerta (8-15) e "danger" acima de 15 — o
 * carro parado demais no pátio come margem (aluguel de vaga + capital parado).
 */
function semaforoDias(dias: number): ChipTone {
  if (dias <= 7) return 'success';
  if (dias <= 15) return 'warning';
  return 'danger';
}

/** Dias-em-14 janela: só entregues nos últimos 14 dias entram na coluna. */
const JANELA_ENTREGUE_DIAS = 14;

function dentroDaJanela(dataIso: string | null): boolean {
  if (!dataIso) return false;
  const diffMs = Date.now() - new Date(dataIso).getTime();
  const diffDias = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  return diffDias >= 0 && diffDias <= JANELA_ENTREGUE_DIAS;
}

export default function PatioPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  const [oss, setOss] = useState<OsComercialComRefs[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  // Dias-na-oficina por OS (view v_os_dias_rs). Opcional: degrada sem os dias
  // se a migration do Pátio ainda não foi aplicada.
  const [diasPorOs, setDiasPorOs] = useState<Record<string, number>>({});
  // OS em transição (trava só o botão dela) + aviso honesto por OS.
  const [movendoId, setMovendoId] = useState<string | null>(null);
  const [avisoPorOs, setAvisoPorOs] = useState<Record<string, string>>({});

  const carregar = useCallback(async () => {
    setErro(null);
    const [ro, rp] = await Promise.all([listarOsComercial(), listarPatio()]);
    if (ro.status === 'success') setOss(ro.data);
    else if (ro.status === 'empty') setOss([]);
    else setErro(ro.message);

    // Pátio é complementar: casa por os_id e degrada em silêncio se indisponível.
    if (rp.status === 'success') {
      const mapa: Record<string, number> = {};
      for (const linha of rp.data as PatioLinha[]) mapa[linha.os_id] = linha.dias;
      setDiasPorOs(mapa);
    } else {
      setDiasPorOs({});
    }
    setEstado('pronto');
  }, []);

  useEffect(() => {
    guardarSessao(router, () => carregar());
  }, [router, carregar]);

  async function avancar(os: OsComercialComRefs) {
    const proximo = PROXIMO_STATUS[os.status];
    if (!proximo) return;
    setMovendoId(os.id);
    setAvisoPorOs((m) => {
      const { [os.id]: _omit, ...resto } = m;
      void _omit;
      return resto;
    });
    if (DEMO) {
      setAvisoPorOs((m) => ({ ...m, [os.id]: 'Modo demonstração: não foi salvo.' }));
      setMovendoId(null);
      return;
    }
    const r = await atualizarStatusOs(os.id, proximo);
    if (r.status === 'success') {
      await carregar();
    } else {
      setAvisoPorOs((m) => ({
        ...m,
        [os.id]: r.status === 'error' ? r.message : 'Falha ao atualizar o status da OS.',
      }));
    }
    setMovendoId(null);
  }

  if (estado === 'carregando') {
    return <PainelSkeleton maxWidth="max-w-6xl" />;
  }

  const semNenhumaOs = oss.length === 0;

  return (
    <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · Pátio"
        titulo="Pátio"
        descricao="A jornada da OS do início ao fim — dias na oficina x R$."
        acao={<VoltarPainel />}
      />

      {erro && (
        <p
          role="alert"
          className="mb-4 flex items-center gap-2 rounded-card border border-danger/30 bg-danger-tint px-4 py-3 text-small text-danger"
        >
          <WarningCircle size={18} weight="fill" aria-hidden className="shrink-0" />
          {erro}
        </p>
      )}

      {!erro && semNenhumaOs ? (
        <EmptyState
          icon={Gauge}
          titulo="Nenhuma OS no pátio ainda"
          descricao="As OS nascem ao aprovar um orçamento. Assim que houver uma, ela aparece aqui em sua etapa da jornada."
        />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {COLUNAS.map((coluna) => {
            const itensDaColuna = oss.filter((os) => {
              if (os.status !== coluna.status) return false;
              if (coluna.status === 'entregue') return dentroDaJanela(os.data_entrega_real);
              return true;
            });
            const aparencia = statusOs(coluna.status);
            return (
              <section
                key={coluna.status}
                aria-label={coluna.titulo}
                className="flex flex-col gap-3 rounded-panel border border-border bg-surface-sunken p-3"
              >
                <div className="flex items-center justify-between gap-2 px-1">
                  <h2 className="font-display text-h3 text-fg">{coluna.titulo}</h2>
                  <span className="inline-flex items-center rounded-pill border border-border bg-surface px-2.5 py-0.5 font-numeric text-caption font-semibold tabular-nums text-fg-muted">
                    {itensDaColuna.length}
                  </span>
                </div>

                {itensDaColuna.length === 0 ? (
                  <p className="rounded-card border border-dashed border-border px-3 py-6 text-center text-caption text-fg-subtle">
                    Nenhuma OS nesta etapa.
                  </p>
                ) : (
                  <ul className="space-y-3">
                    {itensDaColuna.map((os) => {
                      const veiculoNome = [os.veiculo?.marca, os.veiculo?.modelo].filter(Boolean).join(' ');
                      const dias = diasPorOs[os.id];
                      const aviso = avisoPorOs[os.id];
                      const proximo = PROXIMO_STATUS[os.status];
                      const movendo = movendoId === os.id;
                      // Slot de etapa fina: só faz sentido enquanto a OS já entrou
                      // em produção. Acende com a etapa real do Totem quando a
                      // fusão de banco acontecer — hoje é um aviso honesto.
                      const mostrarSlotEtapa = os.status === 'em_producao' || os.status === 'concluida';
                      return (
                        <li
                          key={os.id}
                          className="flex flex-col gap-2.5 rounded-card border border-border bg-surface p-3.5 shadow-xs transition-[border-color,box-shadow] duration-150 ease-default hover:border-border-strong hover:shadow-sm"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center rounded-pill border border-border-strong bg-surface-sunken px-2 py-0.5 font-numeric text-caption font-semibold tracking-wide text-fg">
                              OS-{os.numero}
                            </span>
                            <StatusChip tone={aparencia.tone}>{aparencia.label}</StatusChip>
                          </div>

                          <div>
                            <p className="flex items-center gap-1.5 text-small font-medium text-fg">
                              <Car size={14} weight="duotone" aria-hidden className="shrink-0 text-fg-subtle" />
                              <span className="truncate">
                                {[os.veiculo?.placa, veiculoNome].filter(Boolean).join(' · ') || 'Sem veículo'}
                              </span>
                            </p>
                            <p className="mt-1 flex items-center gap-1.5 text-caption text-fg-subtle">
                              <User size={13} weight="duotone" aria-hidden className="shrink-0" />
                              <span className="truncate">{os.cliente?.nome ?? 'Sem cliente'}</span>
                            </p>
                          </div>

                          <div className="flex items-center justify-between gap-2">
                            <p className="font-numeric text-body-lg text-fg">{fmt(Number(os.valor_orcamento))}</p>
                            {typeof dias === 'number' && (
                              <StatusChip tone={semaforoDias(dias)} icon={Clock}>
                                {dias} {dias === 1 ? 'dia' : 'dias'}
                              </StatusChip>
                            )}
                          </div>

                          {mostrarSlotEtapa && (
                            <span className="inline-flex w-fit items-center gap-1.5 rounded-pill border border-dashed border-border bg-surface-sunken px-2.5 py-1 text-caption text-fg-subtle">
                              <Wrench size={13} weight="duotone" aria-hidden className="shrink-0" />
                              Etapa: aguardando integração com o Totem
                            </span>
                          )}

                          {proximo && (
                            <button
                              type="button"
                              onClick={() => avancar(os)}
                              disabled={movendo}
                              className="inline-flex min-h-11 w-full items-center justify-center gap-1.5 rounded-control border border-border px-3 py-2 text-small font-medium text-fg-muted transition-colors duration-150 ease-default hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:border-border disabled:hover:text-fg-muted"
                            >
                              <ArrowRight size={16} weight="bold" aria-hidden />
                              {movendo ? 'Movendo…' : (ROTULO_AVANCAR[os.status] ?? 'Avançar')}
                            </button>
                          )}

                          {aviso && (
                            <p role="status" className="flex items-center gap-1.5 rounded-control border border-warning/30 bg-warning-tint px-2.5 py-1.5 text-caption text-warning">
                              <WarningCircle size={14} weight="fill" aria-hidden className="shrink-0" />
                              {aviso}
                            </p>
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}
    </main>
  );
}
