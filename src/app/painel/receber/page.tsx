'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  HandCoins,
  Plus,
  Wallet,
  WarningCircle,
  CalendarBlank,
  ClockCountdown,
  CheckCircle,
  ArrowCounterClockwise,
  ArrowsClockwise,
  User,
  Receipt,
  type Icon,
} from '@phosphor-icons/react';
import { guardarSessao } from '@/lib/demo/session';
import { PainelSkeleton } from '@/components/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { StatusChip } from '@/components/ui/status-chip';
import { Chip } from '@/components/ui/chip';
import { EmptyState } from '@/components/ui/empty-state';
import { DEMO } from '@/lib/demo/mode';
import { listarClientes, type Cliente } from '@/lib/supabase/clientes';
import {
  listarContasAReceber,
  criarRecebivelManual,
  marcarComoRecebida,
  reabrir,
  vencimentoPadrao,
  ROTULO_ORIGEM,
  STATUS_RECEBIVEL_APPEARANCE,
  type PainelRecebiveis,
  type ContaReceberEnriquecida,
} from '@/lib/supabase/contas-receber';

type Estado = 'carregando' | 'pronto';

/* ─────────────────────────── Formatação ──────────────────────────── */

const fmtMoeda = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const fmtMoedaExata = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: 2 });

/** Formata uma data ISO (YYYY-MM-DD) como dd/mm/aaaa sem fuso (date puro). */
const fmtData = (iso: string): string => {
  const [ano, mes, dia] = iso.split('-');
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
};

/** Ícone do chip por status de exibição — só decorativo (o texto já rotula). */
const ICONE_STATUS: Record<ContaReceberEnriquecida['statusExibicao'], Icon> = {
  aberta: ClockCountdown,
  vencida: WarningCircle,
  recebida: CheckCircle,
};

/* ─────────────────────────── Card do resumo ──────────────────────────── */

function CardResumo({
  rotulo,
  ajuda,
  valor,
  Icone,
  medalhao,
  trilho,
  cor,
}: {
  rotulo: string;
  ajuda: string;
  valor: string;
  Icone: Icon;
  medalhao: string;
  trilho: string;
  cor: string;
}) {
  return (
    <article className="relative overflow-hidden rounded-panel border border-border bg-surface-raised p-6 shadow-sm">
      <span aria-hidden className={`absolute inset-x-0 top-0 h-0.5 ${trilho}`} />
      <div className="flex items-center justify-between gap-3">
        <span className="text-overline uppercase tracking-[0.12em] text-fg-subtle">{rotulo}</span>
        <span
          aria-hidden
          className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control ${medalhao}`}
        >
          <Icone size={22} weight="duotone" />
        </span>
      </div>
      <p className={`mt-3 font-numeric text-metric leading-none tracking-tight tabular-nums ${cor}`}>
        {valor}
      </p>
      <p className="mt-3 text-caption leading-relaxed text-fg-subtle">{ajuda}</p>
    </article>
  );
}

/* ─────────────────────────── Página ──────────────────────────── */

export default function ReceberPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  // LEITURA HONESTA: listarContasAReceber nunca lança; o pacote distingue
  // fonte ausente × erro transitório × vazio real.
  const [dados, setDados] = useState<PainelRecebiveis | null>(null);
  // Clientes para o select opcional do avulso — fail-soft (lista vazia se falhar).
  const [clientes, setClientes] = useState<Cliente[]>([]);

  const carregar = useCallback(async () => {
    const [pacote, rc] = await Promise.all([listarContasAReceber(), listarClientes()]);
    setDados(pacote);
    setClientes(rc.status === 'success' ? rc.data : []);
    setEstado('pronto');
  }, []);

  useEffect(() => {
    guardarSessao(router, () => carregar());
  }, [router, carregar]);

  // Formulário "Lançar recebível avulso" — mesmo padrão do lançar despesa.
  const [aberto, setAberto] = useState(false);
  const [fDescricao, setFDescricao] = useState('');
  const [fValor, setFValor] = useState('');
  const [fVencimento, setFVencimento] = useState(() => vencimentoPadrao());
  const [fClienteId, setFClienteId] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<{ tom: 'erro' | 'info'; texto: string } | null>(null);

  async function lancarRecebivel() {
    if (salvando) return;
    setSalvando(true);
    setAviso(null);
    const r = await criarRecebivelManual({
      descricao: fDescricao,
      valor: Number(fValor.replace(',', '.')) || 0,
      vencimento: fVencimento,
      cliente_id: fClienteId || null,
    });
    setSalvando(false);
    if (r.status === 'success') {
      setFDescricao('');
      setFValor('');
      setFVencimento(vencimentoPadrao());
      setFClienteId('');
      setAberto(false);
      await carregar();
    } else {
      setAviso({ tom: DEMO ? 'info' : 'erro', texto: r.status === 'error' ? r.message : 'Falha ao lançar o recebível.' });
    }
  }

  // Baixa/reabertura por título — trava só a linha em ação; erro fica na linha.
  const [acaoId, setAcaoId] = useState<string | null>(null);
  const [erroLinha, setErroLinha] = useState<{ id: string; texto: string } | null>(null);

  async function alternarBaixa(conta: ContaReceberEnriquecida) {
    if (acaoId) return;
    setAcaoId(conta.id);
    setErroLinha(null);
    const r =
      conta.status === 'aberto' ? await marcarComoRecebida(conta.id) : await reabrir(conta.id);
    setAcaoId(null);
    if (r.status === 'success') {
      await carregar();
    } else {
      setErroLinha({
        id: conta.id,
        texto: r.status === 'error' ? r.message : 'Falha ao atualizar o título.',
      });
    }
  }

  if (estado === 'carregando' || !dados) {
    return <PainelSkeleton maxWidth="max-w-4xl" />;
  }

  const { contas, resumo, fonteAusente, erroTransitorio } = dados;
  const temVencidas = resumo.totalVencido > 0;
  const vazioReal = !fonteAusente && !erroTransitorio && contas.length === 0;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · Financeiro"
        titulo="Contas a receber"
        descricao="O que tem para entrar no caixa, título por título. A seguradora paga a 30-60 dias — o recebível é o que segura o teu fluxo de caixa."
        acao={<VoltarPainel />}
      />

      {/* LANÇAR RECEBÍVEL AVULSO — venda de balcão, acerto sem OS. */}
      <section className="mb-6 overflow-hidden rounded-panel border border-primary/25 bg-surface-raised shadow-sm">
        <button
          type="button"
          onClick={() => { setAberto((v) => !v); setAviso(null); }}
          aria-expanded={aberto}
          className="flex w-full items-center gap-3 px-6 py-4 text-left transition-colors hover:bg-surface-sunken/50"
        >
          <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary ring-1 ring-inset ring-primary/15">
            <Plus size={22} weight="bold" aria-hidden />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-body font-semibold text-fg">Lançar recebível avulso</span>
            <span className="block text-caption text-fg-subtle">Venda de peça no balcão, acerto sem OS — entra no fluxo de caixa pelo vencimento.</span>
          </span>
          <span className="text-small font-medium text-primary">{aberto ? 'Fechar' : 'Abrir'}</span>
        </button>

        {aberto && (
          <div className="space-y-3 border-t border-border p-6">
            <div className="flex flex-col gap-3 sm:flex-row">
              <input
                value={fDescricao}
                onChange={(e) => setFDescricao(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lancarRecebivel(); } }}
                placeholder="Descrição (ex.: venda de para-choque no balcão)"
                aria-label="Descrição do recebível"
                className="min-h-11 flex-[2] rounded-control border border-border bg-surface px-3 py-2 text-small text-fg outline-none transition-colors focus:border-primary"
                autoFocus
              />
              <div className="flex min-h-11 flex-1 items-center rounded-control border border-border bg-surface px-3 focus-within:border-primary">
                <span className="text-small text-fg-subtle">R$</span>
                <input
                  value={fValor}
                  onChange={(e) => setFValor(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); lancarRecebivel(); } }}
                  placeholder="0,00"
                  inputMode="decimal"
                  aria-label="Valor a receber"
                  className="min-w-0 flex-1 bg-transparent px-2 py-2 text-right font-numeric text-small text-fg outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-3 sm:flex-row">
              <label className="flex flex-1 flex-col gap-1 text-caption text-fg-subtle">
                Vencimento
                <input
                  type="date"
                  value={fVencimento}
                  onChange={(e) => setFVencimento(e.target.value)}
                  aria-label="Data de vencimento"
                  className="min-h-11 rounded-control border border-border bg-surface px-3 py-2 font-numeric text-small text-fg outline-none transition-colors focus:border-primary"
                />
              </label>
              <label className="flex flex-1 flex-col gap-1 text-caption text-fg-subtle">
                Cliente (opcional)
                <select
                  value={fClienteId}
                  onChange={(e) => setFClienteId(e.target.value)}
                  aria-label="Cliente do recebível"
                  className="min-h-11 rounded-control border border-border bg-surface px-3 py-2 text-small text-fg outline-none transition-colors focus:border-primary"
                >
                  <option value="">Sem cliente</option>
                  {clientes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {aviso && (
              <p role={aviso.tom === 'erro' ? 'alert' : 'status'} className={`text-caption ${aviso.tom === 'erro' ? 'text-danger' : 'text-fg-muted'}`}>
                {aviso.texto}
              </p>
            )}

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={lancarRecebivel}
                disabled={salvando}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-primary px-4 text-small font-semibold text-on-primary shadow-sm transition-colors hover:bg-primary-hover disabled:opacity-60"
              >
                {salvando ? 'Lançando…' : 'Lançar recebível'}
              </button>
              <button type="button" onClick={() => { setAberto(false); setAviso(null); }} className="text-small text-fg-muted transition-colors hover:text-fg">
                Cancelar
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Corpo: leitura honesta — fonte ausente × erro transitório × vazio real. */}
      {fonteAusente ? (
        <EmptyState
          icon={HandCoins}
          titulo="Aguardando dados"
          descricao="A fonte dos recebíveis ainda não está disponível neste ambiente. Assim que estiver, os títulos aparecem aqui sozinhos — sem mudar nada nesta tela."
        />
      ) : erroTransitorio ? (
        <div
          role="alert"
          className="flex flex-col items-start gap-3 rounded-card border border-danger/30 bg-danger-tint px-4 py-4 text-small text-danger"
        >
          <span className="flex items-center gap-2">
            <WarningCircle size={18} weight="fill" aria-hidden className="shrink-0" />
            Não foi possível carregar os recebíveis agora. A lista vazia NÃO significa que não há
            nada a receber.
          </span>
          <button
            type="button"
            onClick={() => carregar()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-danger/40 px-3 py-2 text-small font-medium text-danger transition-colors hover:bg-danger-tint"
          >
            <ArrowsClockwise size={16} weight="bold" aria-hidden />
            Tentar de novo
          </button>
        </div>
      ) : vazioReal ? (
        <EmptyState
          icon={HandCoins}
          titulo="Nenhum recebível ainda"
          descricao="Recebíveis nascem de dois jeitos: ao gerar o recebível de uma OS entregue (na tela de Ordens de serviço) ou lançando um título avulso aqui em cima. A seguradora paga a 30-60 dias — o recebível é o que segura o teu fluxo de caixa."
        />
      ) : (
        <>
          {/* Resumo: a receber em aberto · vencidas. */}
          <section className="mb-6 grid gap-4 sm:grid-cols-2">
            <CardResumo
              rotulo="A receber em aberto"
              ajuda={
                resumo.qtdAberta === 1
                  ? '1 título em aberto'
                  : `${resumo.qtdAberta} títulos em aberto`
              }
              valor={fmtMoeda(resumo.totalAberto)}
              Icone={Wallet}
              medalhao="bg-primary/10 text-primary"
              trilho="bg-primary/35"
              cor="text-fg"
            />
            <CardResumo
              rotulo="Vencidas"
              ajuda={
                resumo.qtdVencida === 0
                  ? 'nada vencido — cobranças em dia'
                  : resumo.qtdVencida === 1
                    ? '1 título passou do prazo — hora de cobrar'
                    : `${resumo.qtdVencida} títulos passaram do prazo — hora de cobrar`
              }
              valor={fmtMoeda(resumo.totalVencido)}
              Icone={WarningCircle}
              medalhao={temVencidas ? 'bg-danger-tint text-danger' : 'bg-success-tint text-success'}
              trilho={temVencidas ? 'bg-danger/40' : 'bg-success/40'}
              cor={temVencidas ? 'text-danger' : 'text-fg'}
            />
          </section>

          {/* Lista de títulos, do vencimento mais próximo para o mais distante. */}
          <section aria-labelledby="recebiveis-titulo">
            <h2
              id="recebiveis-titulo"
              className="mb-4 flex items-center gap-2 font-display text-h3 text-fg"
            >
              <Receipt size={20} weight="duotone" aria-hidden className="text-fg-muted" />
              Títulos a receber
              <span className="font-numeric text-caption tabular-nums text-fg-subtle">
                ({resumo.qtdTotal})
              </span>
            </h2>

            <div className="overflow-hidden rounded-panel border border-border bg-surface shadow-sm">
              <ul className="divide-y divide-border/60">
                {contas.map((conta) => {
                  const aparencia = STATUS_RECEBIVEL_APPEARANCE[conta.statusExibicao];
                  const Icone = ICONE_STATUS[conta.statusExibicao];
                  const emAcao = acaoId === conta.id;
                  return (
                    <li
                      key={conta.id}
                      className={`flex flex-col gap-2 px-4 py-3 sm:px-5 ${
                        conta.statusExibicao === 'vencida' ? 'bg-danger-tint/50' : ''
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-small font-medium text-fg">{conta.descricao}</p>
                          <p className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-caption text-fg-subtle">
                            <Chip tone="neutral">{ROTULO_ORIGEM[conta.origem]}</Chip>
                            {conta.cliente?.nome && (
                              <span className="inline-flex items-center gap-1">
                                <User size={13} weight="duotone" aria-hidden className="shrink-0" />
                                <span className="truncate">{conta.cliente.nome}</span>
                              </span>
                            )}
                          </p>
                        </div>

                        <span className="inline-flex items-center gap-1.5 text-caption text-fg-muted">
                          <CalendarBlank size={14} weight="duotone" aria-hidden className="shrink-0 text-fg-subtle" />
                          {conta.statusExibicao === 'recebida' && conta.recebido_em ? (
                            <>recebido {fmtData(conta.recebido_em)}</>
                          ) : (
                            <>vence {fmtData(conta.vencimento)}</>
                          )}
                        </span>

                        <span className="font-numeric text-small font-semibold tabular-nums text-fg">
                          {fmtMoedaExata(conta.valor)}
                        </span>

                        <StatusChip tone={aparencia.tone} icon={Icone}>
                          {aparencia.label}
                        </StatusChip>

                        {conta.status === 'aberto' ? (
                          <button
                            type="button"
                            onClick={() => alternarBaixa(conta)}
                            disabled={acaoId !== null}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-3 py-2 text-small font-medium text-fg-muted transition-colors duration-150 ease-default hover:border-success hover:text-success disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <CheckCircle size={16} weight="bold" aria-hidden />
                            {emAcao ? 'Marcando…' : 'Marcar como recebida'}
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => alternarBaixa(conta)}
                            disabled={acaoId !== null}
                            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-3 py-2 text-small font-medium text-fg-muted transition-colors duration-150 ease-default hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-60"
                          >
                            <ArrowCounterClockwise size={16} weight="bold" aria-hidden />
                            {emAcao ? 'Reabrindo…' : 'Reabrir'}
                          </button>
                        )}
                      </div>

                      {erroLinha?.id === conta.id && (
                        <p role="alert" className="flex items-center gap-2 rounded-control border border-danger/30 bg-danger-tint px-3 py-2 text-caption text-danger">
                          <WarningCircle size={15} weight="fill" aria-hidden className="shrink-0" />
                          {erroLinha.texto}
                        </p>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          </section>
        </>
      )}

      {/* Honestidade de medição: de onde nascem os números e como "vencida" é lida. */}
      <p className="mt-8 text-caption leading-relaxed text-fg-subtle">
        Os títulos vêm das OS entregues (botão &quot;Gerar recebível&quot; na tela de Ordens de
        serviço) e dos lançamentos avulsos daqui. Um título em aberto com vencimento anterior a hoje
        é lido como <span className="font-medium text-fg">vencido</span> — o dado não muda, só a
        leitura. Os mesmos títulos alimentam o Aging e as entradas do Fluxo de Caixa.
      </p>
    </main>
  );
}
