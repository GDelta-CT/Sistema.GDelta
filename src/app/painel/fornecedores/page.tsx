'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Storefront,
  Wallet,
  WarningCircle,
  CalendarBlank,
  Tag,
  ClockCountdown,
  CheckCircle,
  Receipt,
  Plus,
  ArrowCounterClockwise,
  ArrowsClockwise,
  type Icon,
} from '@phosphor-icons/react';
import { guardarSessao } from '@/lib/demo/session';
import { PainelSkeleton } from '@/components/skeleton';
import { PageHeader } from '@/components/ui/page-header';
import { VoltarPainel } from '@/components/ui/voltar-painel';
import { StatusChip } from '@/components/ui/status-chip';
import { EmptyState } from '@/components/ui/empty-state';
import { Chip } from '@/components/ui/chip';
import { Medidor } from '@/components/ui/medidor';
import { DEMO } from '@/lib/demo/mode';
import {
  carregarFornecedoresContasPagar,
  criarFornecedor,
  criarContaAPagar,
  marcarComoPaga,
  reabrirConta,
  hojeIso,
  STATUS_CONTA_APPEARANCE,
  CATEGORIAS_SUGERIDAS,
  type CargaFornecedores,
  type ContaPagarEnriquecida,
  type GrupoFornecedor,
} from '@/lib/supabase/fornecedores';

type Estado = 'carregando' | 'pronto';

/** Aviso de formulário/ação: erro acionável ou info (ex.: modo demo). */
type Aviso = { tom: 'erro' | 'info'; texto: string };

const inp =
  'min-h-11 rounded-control border border-border bg-surface px-3 py-2 text-small text-fg outline-none transition-colors placeholder:text-fg-subtle focus:border-primary';

/* ─────────────────────────── Formatação ──────────────────────────── */

const fmtMoeda = (n: number) =>
  n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

const fmtPct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%`;

/** Formata uma data ISO (YYYY-MM-DD) como dd/mm/aaaa sem fuso (date puro). */
const fmtData = (iso: string): string => {
  const [ano, mes, dia] = iso.split('-');
  if (!ano || !mes || !dia) return iso;
  return `${dia}/${mes}/${ano}`;
};

/** Ícone do chip por status de exibição — só decorativo (o texto já rotula). */
const ICONE_STATUS: Record<ContaPagarEnriquecida['statusExibicao'], Icon> = {
  aberta: ClockCountdown,
  vencida: WarningCircle,
  paga: CheckCircle,
};

/**
 * Paga há pouco tempo (até 7 dias)? Só essas ganham o "Reabrir" — desfazer uma
 * baixa dada por engano é coisa da hora, não de mexer no histórico antigo.
 */
function pagaRecentemente(conta: ContaPagarEnriquecida): boolean {
  if (conta.statusExibicao !== 'paga' || !conta.pago_em) return false;
  const [a, m, d] = conta.pago_em.split('-').map(Number);
  if (!a || !m || !d) return false;
  const dias = (Date.now() - new Date(a, m - 1, d).getTime()) / 86_400_000;
  return dias >= 0 && dias <= 7;
}

/* ─────────────────────────── Linha de título ──────────────────────────── */

function LinhaConta({
  conta,
  agindo,
  onBaixar,
  onReabrir,
}: {
  conta: ContaPagarEnriquecida;
  /** `true` enquanto ESTA linha está sendo baixada/reaberta (progresso). */
  agindo: boolean;
  onBaixar: (id: string) => void;
  onReabrir: (id: string) => void;
}) {
  const aparencia = STATUS_CONTA_APPEARANCE[conta.statusExibicao];
  const Icone = ICONE_STATUS[conta.statusExibicao];
  const emAberto = conta.status === 'aberto';

  return (
    /* Título vencido ganha fundo de alerta sutil — o chip "Vencida" (ícone +
       label) continua sendo quem nomeia o estado; a cor nunca fica sozinha. */
    <li
      className={`flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 sm:px-5 ${
        conta.statusExibicao === 'vencida' ? 'bg-danger-tint/50' : ''
      }`}
    >
      {/* Descrição + categoria do título. */}
      <div className="min-w-0 flex-1">
        <p className="truncate text-small font-medium text-fg">{conta.descricao}</p>
        {conta.categoria && (
          <p className="mt-0.5 truncate text-caption text-fg-subtle">{conta.categoria}</p>
        )}
      </div>

      {/* Vencimento (ou data de pagamento quando paga). */}
      <span className="inline-flex items-center gap-1.5 text-caption text-fg-muted">
        <CalendarBlank size={14} weight="duotone" aria-hidden className="shrink-0 text-fg-subtle" />
        {conta.statusExibicao === 'paga' && conta.pago_em ? (
          <>pago {fmtData(conta.pago_em)}</>
        ) : (
          <>vence {fmtData(conta.vencimento)}</>
        )}
      </span>

      {/* Valor do título. */}
      <span className="font-numeric text-small font-semibold tabular-nums text-fg">
        {fmtMoeda(conta.valor)}
      </span>

      {/* Chip de status (aberta | vencida | paga). */}
      <StatusChip tone={aparencia.tone} icon={Icone}>
        {aparencia.label}
      </StatusChip>

      {/* Ação da linha: baixa no aberto/vencido; desfazer nos pagos recentes. */}
      {emAberto ? (
        <button
          type="button"
          onClick={() => onBaixar(conta.id)}
          disabled={agindo}
          className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-3 text-caption font-semibold text-success transition-colors hover:border-success/40 hover:bg-success-tint disabled:cursor-not-allowed disabled:opacity-50"
        >
          <CheckCircle size={14} weight="bold" aria-hidden />
          {agindo ? 'Dando baixa…' : 'Marcar como paga'}
        </button>
      ) : pagaRecentemente(conta) ? (
        <button
          type="button"
          onClick={() => onReabrir(conta.id)}
          disabled={agindo}
          title="Desfazer a baixa (voltou por engano para pago)"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-control px-2 text-caption font-medium text-fg-muted transition-colors hover:text-fg disabled:cursor-not-allowed disabled:opacity-50"
        >
          <ArrowCounterClockwise size={14} weight="bold" aria-hidden />
          {agindo ? 'Reabrindo…' : 'Reabrir'}
        </button>
      ) : null}
    </li>
  );
}

/* ─────────────────────────── Grupo de fornecedor ──────────────────────────── */

function CardFornecedor({
  grupo,
  agindoId,
  onBaixar,
  onReabrir,
}: {
  grupo: GrupoFornecedor;
  agindoId: string | null;
  onBaixar: (id: string) => void;
  onReabrir: (id: string) => void;
}) {
  return (
    <article className="overflow-hidden rounded-panel border border-border bg-surface shadow-sm">
      {/* Cabeçalho do fornecedor: nome, categoria e o total em aberto. */}
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-surface-sunken/60 px-4 py-3 sm:px-5">
        <span
          aria-hidden
          className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary"
        >
          <Storefront size={22} weight="duotone" />
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="truncate text-small font-semibold text-fg">{grupo.nome}</h3>
          {grupo.categoria && (
            <span className="mt-0.5 inline-flex">
              <Chip icon={Tag}>{grupo.categoria}</Chip>
            </span>
          )}
        </div>
        <div className="text-right">
          <p className="text-overline uppercase tracking-[0.12em] text-fg-subtle">Em aberto</p>
          <p className="font-numeric text-small font-semibold tabular-nums text-fg">
            {fmtMoeda(grupo.totalAberto)}
          </p>
          {grupo.totalVencido > 0 && (
            <p className="mt-0.5 font-numeric text-caption tabular-nums text-danger">
              {fmtMoeda(grupo.totalVencido)} vencido
            </p>
          )}
        </div>
      </header>

      {/* Títulos do fornecedor (ou aviso de fornecedor sem títulos). */}
      {grupo.contas.length === 0 ? (
        <p className="px-4 py-4 text-caption text-fg-subtle sm:px-5">
          Fornecedor cadastrado, sem títulos a pagar lançados.
        </p>
      ) : (
        <ul className="divide-y divide-border/60">
          {grupo.contas.map((conta) => (
            <LinhaConta
              key={conta.id}
              conta={conta}
              agindo={agindoId === conta.id}
              onBaixar={onBaixar}
              onReabrir={onReabrir}
            />
          ))}
        </ul>
      )}
    </article>
  );
}

/* ─────────────────────────── Resumo (mostradores) ──────────────────────────── */

function CardResumo({
  rotulo,
  ajuda,
  valor,
  Icone,
  medalhao,
  trilho,
  cor,
  instrumento,
}: {
  rotulo: string;
  ajuda: string;
  valor: string;
  Icone: Icon;
  medalhao: string;
  trilho: string;
  cor: string;
  /** Instrumento opcional ao lado do número-herói (ex.: medidor de risco). */
  instrumento?: React.ReactNode;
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
      <div className="mt-3 flex items-end justify-between gap-4">
        <p className={`font-numeric text-metric leading-none tracking-tight tabular-nums ${cor}`}>
          {valor}
        </p>
        {instrumento}
      </div>
      <p className="mt-3 text-caption leading-relaxed text-fg-subtle">{ajuda}</p>
    </article>
  );
}

/* ─────────────────────────── Página ──────────────────────────── */

export default function FornecedoresPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  // FAIL-SOFT: carregarFornecedoresContasPagar nunca lança; guardamos o pacote.
  const [dados, setDados] = useState<CargaFornecedores | null>(null);

  const carregar = useCallback(async () => {
    const pacote = await carregarFornecedoresContasPagar();
    setDados(pacote);
    setEstado('pronto');
  }, []);

  useEffect(() => {
    guardarSessao(router, () => carregar());
  }, [router, carregar]);

  /* ── Formulário "Lançar título" (padrão do formulário de despesas) ── */
  const [aberto, setAberto] = useState(false);
  const [fDescricao, setFDescricao] = useState('');
  const [fValor, setFValor] = useState('');
  const [fVencimento, setFVencimento] = useState(hojeIso());
  const [fFornecedorId, setFFornecedorId] = useState('');
  const [fCategoria, setFCategoria] = useState('');
  const [salvando, setSalvando] = useState(false);
  const [aviso, setAviso] = useState<Aviso | null>(null);

  /* ── Mini-form inline "+ novo fornecedor" (sem modal). ── */
  const [novoFornAberto, setNovoFornAberto] = useState(false);
  const [fNovoNome, setFNovoNome] = useState('');
  const [criandoForn, setCriandoForn] = useState(false);

  /* ── Ações de linha (baixa/reabrir) — progresso por título. ── */
  const [agindoId, setAgindoId] = useState<string | null>(null);
  const [avisoLista, setAvisoLista] = useState<Aviso | null>(null);

  async function lancarTitulo() {
    if (salvando) return;
    setSalvando(true);
    setAviso(null);
    const r = await criarContaAPagar({
      descricao: fDescricao,
      valor: Number(fValor.replace(',', '.')) || 0,
      vencimento: fVencimento,
      fornecedor_id: fFornecedorId || null,
      categoria: fCategoria || null,
    });
    setSalvando(false);
    if (r.status === 'success') {
      setFDescricao('');
      setFValor('');
      setFVencimento(hojeIso());
      setFCategoria('');
      setAberto(false);
      await carregar();
    } else {
      setAviso({
        tom: DEMO ? 'info' : 'erro',
        texto: r.status === 'error' ? r.message : 'Falha ao lançar o título.',
      });
    }
  }

  async function salvarNovoFornecedor() {
    if (criandoForn) return;
    setCriandoForn(true);
    setAviso(null);
    const r = await criarFornecedor({ nome: fNovoNome });
    setCriandoForn(false);
    if (r.status === 'success') {
      setFNovoNome('');
      setNovoFornAberto(false);
      // Seleciona o recém-criado; o recarregamento traz a opção para o select.
      setFFornecedorId(r.data.id);
      await carregar();
    } else {
      setAviso({
        tom: DEMO ? 'info' : 'erro',
        texto: r.status === 'error' ? r.message : 'Falha ao cadastrar o fornecedor.',
      });
    }
  }

  async function baixar(id: string) {
    if (agindoId) return;
    setAgindoId(id);
    setAvisoLista(null);
    const r = await marcarComoPaga(id);
    if (r.status === 'success') {
      await carregar();
    } else {
      setAvisoLista({
        tom: DEMO ? 'info' : 'erro',
        texto: r.status === 'error' ? r.message : 'Falha ao dar baixa no título.',
      });
    }
    setAgindoId(null);
  }

  async function reabrir(id: string) {
    if (agindoId) return;
    setAgindoId(id);
    setAvisoLista(null);
    const r = await reabrirConta(id);
    if (r.status === 'success') {
      await carregar();
    } else {
      setAvisoLista({
        tom: DEMO ? 'info' : 'erro',
        texto: r.status === 'error' ? r.message : 'Falha ao reabrir o título.',
      });
    }
    setAgindoId(null);
  }

  if (estado === 'carregando' || !dados) {
    return <PainelSkeleton maxWidth="max-w-4xl" />;
  }

  const { resumo, grupos, fornecedores, fonteAusente, erroTransitorio } = dados;
  const temDados = fornecedores.length > 0 || dados.contas.length > 0;

  // Opções do select: só ativos, em ordem alfabética pt-BR.
  const opcoesFornecedor = [...fornecedores]
    .filter((f) => f.ativo)
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));

  // % do que está em aberto que JÁ venceu (o vencido é subconjunto do aberto):
  // é o contador de risco da tela — quanto do que a oficina deve passou do prazo.
  const pctVencido =
    resumo.totalAberto > 0 ? (resumo.totalVencido / resumo.totalAberto) * 100 : null;
  const temVencidas = resumo.totalVencido > 0;

  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · Fornecedores"
        titulo="Fornecedores & contas a pagar"
        descricao="Quem você paga e o que vence — títulos a pagar por fornecedor, com o total em aberto e o que já passou do prazo."
        acao={<VoltarPainel />}
      />

      {/* LANÇAR TÍTULO — a porta de entrada da tela (antes era somente-leitura).
          Escondido só quando a fonte não existe (migration pendente): lançar
          falharia de qualquer jeito. */}
      {!fonteAusente && (
        <section className="mb-6 overflow-hidden rounded-panel border border-primary/25 bg-surface-raised shadow-sm">
          <button
            type="button"
            onClick={() => {
              setAberto((v) => !v);
              setAviso(null);
            }}
            aria-expanded={aberto}
            className="flex w-full items-center gap-3 px-6 py-4 text-left transition-colors hover:bg-surface-sunken/50"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-control bg-primary/10 text-primary ring-1 ring-inset ring-primary/15">
              <Plus size={22} weight="bold" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-display text-body font-semibold text-fg">
                Lançar título
              </span>
              {/* O hint que desfaz a confusão duplicata × despesa. */}
              <span className="block text-caption text-fg-subtle">
                Duplicatas do fornecedor entram aqui; gasto sem vencimento é Despesa.
              </span>
            </span>
            <span className="text-small font-medium text-primary">
              {aberto ? 'Fechar' : 'Abrir'}
            </span>
          </button>

          {aberto && (
            <div className="space-y-3 border-t border-border p-6">
              {/* Descrição + valor + vencimento. */}
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  value={fDescricao}
                  onChange={(e) => setFDescricao(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      lancarTitulo();
                    }
                  }}
                  placeholder="Descrição (ex.: NF 1234 · peças)"
                  aria-label="Descrição do título"
                  className={`${inp} flex-[2]`}
                  autoFocus
                />
                <div className="flex flex-1 items-center rounded-control border border-border bg-surface px-3 focus-within:border-primary">
                  <span className="text-small text-fg-subtle">R$</span>
                  <input
                    value={fValor}
                    onChange={(e) => setFValor(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        lancarTitulo();
                      }
                    }}
                    placeholder="0,00"
                    inputMode="decimal"
                    aria-label="Valor do título"
                    className="min-h-11 min-w-0 flex-1 bg-transparent px-2 py-2 text-right font-numeric text-small text-fg outline-none"
                  />
                </div>
                <label className="flex flex-1 items-center gap-2">
                  <span className="text-caption text-fg-subtle">Vence em</span>
                  <input
                    type="date"
                    value={fVencimento}
                    onChange={(e) => setFVencimento(e.target.value)}
                    aria-label="Data de vencimento"
                    className={`${inp} min-w-0 flex-1 font-numeric tabular-nums`}
                  />
                </label>
              </div>

              {/* Fornecedor: select das opções existentes + "+ novo" inline. */}
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-caption text-fg-subtle">Fornecedor:</span>
                <select
                  value={fFornecedorId}
                  onChange={(e) => setFFornecedorId(e.target.value)}
                  aria-label="Fornecedor do título"
                  className={`${inp} w-full sm:w-auto sm:min-w-56`}
                >
                  <option value="">Sem fornecedor</option>
                  {opcoesFornecedor.map((f) => (
                    <option key={f.id} value={f.id}>
                      {f.nome}
                    </option>
                  ))}
                </select>
                {!novoFornAberto && (
                  <button
                    type="button"
                    onClick={() => setNovoFornAberto(true)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-control px-2 text-caption font-medium text-primary transition-colors hover:bg-primary/10"
                  >
                    <Plus size={14} weight="bold" aria-hidden />
                    novo fornecedor
                  </button>
                )}
              </div>

              {/* Mini-form: só o nome (sem modal; o resto se completa depois). */}
              {novoFornAberto && (
                <div className="flex flex-wrap items-center gap-2 rounded-card border border-dashed border-border bg-surface px-3 py-2.5">
                  <input
                    value={fNovoNome}
                    onChange={(e) => setFNovoNome(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        salvarNovoFornecedor();
                      }
                    }}
                    placeholder="Nome do fornecedor (ex.: Tintas PPG)"
                    aria-label="Nome do novo fornecedor"
                    className={`${inp} min-w-0 flex-1`}
                    autoFocus
                  />
                  <button
                    type="button"
                    onClick={salvarNovoFornecedor}
                    disabled={criandoForn}
                    className="inline-flex min-h-11 items-center rounded-control border border-border px-3 text-caption font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {criandoForn ? 'Salvando…' : 'Salvar fornecedor'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setNovoFornAberto(false);
                      setFNovoNome('');
                    }}
                    className="min-h-11 px-1 text-caption text-fg-muted transition-colors hover:text-fg"
                  >
                    cancelar
                  </button>
                </div>
              )}

              {/* Categoria: chips que preenchem (texto livre no banco). */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-caption text-fg-subtle">Categoria:</span>
                {CATEGORIAS_SUGERIDAS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setFCategoria(fCategoria === c ? '' : c)}
                    aria-pressed={fCategoria === c}
                    className={`inline-flex min-h-11 items-center rounded-control border px-2.5 text-caption transition-colors ${
                      fCategoria === c
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-border text-fg-muted hover:border-border-strong'
                    }`}
                  >
                    {c}
                  </button>
                ))}
                <input
                  value={CATEGORIAS_SUGERIDAS.includes(fCategoria) ? '' : fCategoria}
                  onChange={(e) => setFCategoria(e.target.value)}
                  placeholder="outra…"
                  aria-label="Categoria personalizada"
                  className="min-h-11 w-24 rounded-control border border-border bg-surface px-2.5 text-caption text-fg outline-none focus:border-primary"
                />
              </div>

              {aviso && (
                <p
                  role={aviso.tom === 'erro' ? 'alert' : 'status'}
                  className={`text-caption ${aviso.tom === 'erro' ? 'text-danger' : 'text-fg-muted'}`}
                >
                  {aviso.texto}
                </p>
              )}

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={lancarTitulo}
                  disabled={salvando}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-primary px-4 text-small font-semibold text-on-primary shadow-sm transition-colors hover:bg-primary-hover disabled:opacity-60"
                >
                  {salvando ? 'Lançando…' : 'Lançar título'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAberto(false);
                    setAviso(null);
                  }}
                  className="text-small text-fg-muted transition-colors hover:text-fg"
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* CORPO — leitura honesta: erro transitório × fonte ausente × vazio real. */}
      {erroTransitorio ? (
        /* Erro de leitura (rede/timeout): NÃO fingimos "tudo pago" — pedimos
           nova tentativa. O zero de erro não é zero real. */
        <section className="flex flex-col items-center gap-3 rounded-panel border border-border bg-surface py-10 text-center shadow-sm">
          <WarningCircle size={28} weight="duotone" aria-hidden className="text-danger" />
          <p className="max-w-prose text-small text-fg-muted">
            Não deu para ler as contas a pagar agora — pode ser a conexão. Os números não
            aparecem para não mostrar um zero falso.
          </p>
          <button
            type="button"
            onClick={() => {
              setEstado('carregando');
              carregar();
            }}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-4 text-small font-semibold text-primary transition-colors hover:border-primary/40 hover:bg-primary/10"
          >
            <ArrowsClockwise size={16} weight="bold" aria-hidden />
            Tentar de novo
          </button>
        </section>
      ) : fonteAusente ? (
        <EmptyState
          icon={Storefront}
          titulo="Aguardando dados"
          descricao="A fonte deste módulo ainda não está disponível neste ambiente (migration do financeiro pendente). Assim que estiver, o formulário de lançamento aparece aqui — nada precisa ser configurado."
        />
      ) : !temDados ? (
        <EmptyState
          icon={Storefront}
          titulo="Nenhum título lançado ainda"
          descricao="Use o Lançar título aí em cima: cadastre o fornecedor e registre a primeira duplicata com vencimento. Os títulos aparecem agrupados por fornecedor, com o total em aberto e o vencido."
        />
      ) : (
        <>
          {/* Resumo: a pagar em aberto · vencidas. */}
          <section className="mb-6 grid gap-4 sm:grid-cols-2">
            <CardResumo
              rotulo="A pagar em aberto"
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
                  ? 'nada vencido — em dia'
                  : resumo.qtdVencida === 1
                    ? '1 título passou do prazo'
                    : `${resumo.qtdVencida} títulos passaram do prazo`
              }
              valor={fmtMoeda(resumo.totalVencido)}
              Icone={WarningCircle}
              medalhao={
                temVencidas ? 'bg-danger-tint text-danger' : 'bg-success-tint text-success'
              }
              trilho={temVencidas ? 'bg-danger/40' : 'bg-success/40'}
              cor={temVencidas ? 'text-danger' : 'text-fg'}
              instrumento={
                pctVencido === null ? undefined : (
                  /* O MEDIDOR de risco: quanto do aberto já passou do prazo. */
                  <div className="flex shrink-0 flex-col items-center">
                    <Medidor
                      fracao={pctVencido / 100}
                      traco={temVencidas ? 'var(--danger)' : 'var(--success)'}
                      ariaLabel={
                        temVencidas
                          ? `${fmtPct(pctVencido)} do que está em aberto já venceu`
                          : 'Nada vencido — contas em dia'
                      }
                      className="max-w-[5.5rem]"
                    >
                      <span
                        className={`font-numeric text-small font-semibold tabular-nums ${
                          temVencidas ? 'text-danger' : 'text-success'
                        }`}
                      >
                        {fmtPct(pctVencido)}
                      </span>
                    </Medidor>
                    <span className="mt-0.5 text-caption text-fg-subtle">do aberto</span>
                  </div>
                )
              }
            />
          </section>

          {/* Lista de contas a pagar, agrupada por fornecedor. */}
          <section aria-labelledby="contas-titulo">
            <h2
              id="contas-titulo"
              className="mb-4 flex items-center gap-2 font-display text-h3 text-fg"
            >
              <Receipt size={20} weight="duotone" aria-hidden className="text-fg-muted" />
              Contas a pagar por fornecedor
            </h2>

            {/* Aviso das ações de linha (baixa/reabrir) — perto de onde acontece. */}
            {avisoLista && (
              <p
                role={avisoLista.tom === 'erro' ? 'alert' : 'status'}
                className={`mb-3 text-caption ${
                  avisoLista.tom === 'erro' ? 'text-danger' : 'text-fg-muted'
                }`}
              >
                {avisoLista.texto}
              </p>
            )}

            <div className="space-y-4">
              {grupos.map((grupo) => (
                <CardFornecedor
                  key={grupo.fornecedorId ?? '__sem_fornecedor__'}
                  grupo={grupo}
                  agindoId={agindoId}
                  onBaixar={baixar}
                  onReabrir={reabrir}
                />
              ))}
            </div>
          </section>
        </>
      )}

      {/* Honestidade de medição: de onde nascem os números e como "vencido" é lido. */}
      <p className="mt-8 text-caption leading-relaxed text-fg-subtle">
        {erroTransitorio ? (
          <>
            A leitura falhou de forma passageira — os títulos continuam salvos; nada foi
            perdido. Tente de novo em instantes.
          </>
        ) : fonteAusente ? (
          <>
            Esta tela já está pronta: enquanto a fonte não estiver disponível, ela mostra{' '}
            <span className="text-fg-muted">aguardando dados</span> — sem erro e sem número
            inventado.
          </>
        ) : (
          <>
            Os títulos vêm do cadastro de fornecedores e das contas a pagar. Um título em aberto
            com vencimento anterior a hoje é marcado como{' '}
            <span className="font-medium text-fg">vencido</span>. A baixa (&quot;marcar como
            paga&quot;) grava a data de hoje em <span className="text-fg-muted">pago em</span> — e
            o &quot;Reabrir&quot; desfaz uma baixa dada por engano nos últimos 7 dias.
          </>
        )}
      </p>
    </main>
  );
}
