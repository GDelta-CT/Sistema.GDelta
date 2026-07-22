'use client';

/**
 * PropostaPublicaView — a proposta NA VISÃO DO CLIENTE FINAL. Renderiza SÓ
 * campos seguros (descrição, quantidade, valor de VENDA, total) que chegam da
 * RPC cliente-safe `orcamento_publico`. NUNCA custo/margem/lucro —
 * esses campos sequer existem no tipo `PropostaPublica`, então é impossível
 * vazá-los no HTML.
 *
 * Esta é a "cara da oficina" pro cliente: design limpo, confiável, mobile-first
 * (o cliente abre no celular pelo link do WhatsApp). Todos os estados tratados:
 * carregando · não encontrado · indisponível (0021) · erro · proposta ·
 * aprovada (confirmação).
 *
 * SEM sessão: roda na rota pública. Não chama auth.getSession(); o token é a
 * credencial e a RPC do banco é a fronteira de segurança.
 */

import { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle,
  WarningCircle,
  Storefront,
  Car,
  CalendarBlank,
  ShieldCheck,
  SealCheck,
  Sparkle,
  Clock,
  XCircle,
} from '@phosphor-icons/react';
import { BrandLogo } from '@/components/brand';
import { DEMO } from '@/lib/demo/mode';
import {
  buscarOrcamentoPublico,
  aprovarOrcamentoPublico,
  recusarOrcamentoPublico,
  type PropostaPublica,
} from '@/lib/supabase/orcamento-publico';

type Carregamento =
  | { fase: 'carregando' }
  | { fase: 'ok'; proposta: PropostaPublica }
  | { fase: 'nao_encontrado' }
  | { fase: 'indisponivel'; message: string }
  | { fase: 'erro'; message: string };

type AcaoAprovar =
  | { tipo: 'idle' }
  | { tipo: 'enviando' }
  | { tipo: 'aprovado' }
  | { tipo: 'recusando' }
  | { tipo: 'recusado' }
  | { tipo: 'ja_decidido'; statusAtual: PropostaPublica['status'] }
  | { tipo: 'erro'; message: string };

const fmt = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function fmtData(iso: string | null): string | null {
  if (!iso) return null;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' });
}

/**
 * Faixa de honestidade do MODO DEMO na página pública. O DemoBanner só monta no
 * layout do painel — quem recebe este link nunca passa por lá e acharia que a
 * proposta é real. Mesmo padrão visual do banner (tokens primary, discreta e
 * legível); fora do demo devolve null e não ocupa espaço — 100% aditivo.
 */
function FaixaDemo() {
  if (!DEMO) return null;
  return (
    <div
      role="note"
      className="mb-6 flex items-center justify-center gap-2 rounded-control border border-primary/20 bg-primary/10 px-4 py-1.5 text-caption font-medium text-primary"
    >
      <Sparkle size={14} weight="fill" aria-hidden className="shrink-0" />
      <span>
        Modo demonstração{' '}
        <span className="text-primary/70">· proposta fictícia, nada é salvo</span>
      </span>
    </div>
  );
}

/** Casca de página comum (centra o conteúdo, mobile-first) para todos os estados. */
function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col px-4 py-8 sm:px-6 sm:py-12">
      <FaixaDemo />
      {children}
    </main>
  );
}

/** Estado central (ícone + título + texto) para vazio/erro/indisponível. */
function EstadoCentral({
  Icon,
  tom,
  titulo,
  texto,
}: {
  Icon: typeof CheckCircle;
  tom: 'danger' | 'neutral' | 'success';
  titulo: string;
  texto: string;
}) {
  const cor =
    tom === 'danger'
      ? 'bg-danger-tint text-danger'
      : tom === 'success'
        ? 'bg-success-tint text-success'
        : 'bg-surface-sunken text-fg-muted';
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-card border border-border bg-surface px-6 py-16 text-center">
      <span className={`inline-flex h-16 w-16 items-center justify-center rounded-pill ${cor}`} aria-hidden>
        <Icon size={32} weight="duotone" />
      </span>
      <div className="flex flex-col gap-1.5">
        <h1 className="font-display text-h2 text-fg">{titulo}</h1>
        <p className="max-w-prose text-small text-fg-muted">{texto}</p>
      </div>
    </div>
  );
}

export function PropostaPublicaView({ token }: { token: string }) {
  const [estado, setEstado] = useState<Carregamento>({ fase: 'carregando' });
  const [acao, setAcao] = useState<AcaoAprovar>({ tipo: 'idle' });
  // Recusar é decisão final: pede um segundo clique de confirmação.
  const [confirmandoRecusa, setConfirmandoRecusa] = useState(false);

  const carregar = useCallback(async () => {
    setEstado({ fase: 'carregando' });
    const r = await buscarOrcamentoPublico(token);
    if (r.status === 'success') setEstado({ fase: 'ok', proposta: r.data });
    else if (r.status === 'nao_encontrado') setEstado({ fase: 'nao_encontrado' });
    else if (r.status === 'indisponivel') setEstado({ fase: 'indisponivel', message: r.message });
    else setEstado({ fase: 'erro', message: r.message });
  }, [token]);

  useEffect(() => {
    const timer = window.setTimeout(() => void carregar(), 0);
    return () => window.clearTimeout(timer);
  }, [carregar]);

  async function recusar() {
    if (!confirmandoRecusa) {
      setConfirmandoRecusa(true);
      return;
    }
    setAcao({ tipo: 'recusando' });
    const r = await recusarOrcamentoPublico(token);
    setConfirmandoRecusa(false);
    if (r.status === 'success') {
      setAcao({ tipo: 'recusado' });
      setEstado((prev) =>
        prev.fase === 'ok' ? { fase: 'ok', proposta: { ...prev.proposta, status: 'recusado' } } : prev
      );
    } else if (r.status === 'ja_decidido') {
      setAcao({ tipo: 'ja_decidido', statusAtual: r.statusAtual });
      setEstado((prev) =>
        prev.fase === 'ok' ? { fase: 'ok', proposta: { ...prev.proposta, status: r.statusAtual } } : prev
      );
    } else if (r.status === 'nao_encontrado') {
      setEstado({ fase: 'nao_encontrado' });
    } else {
      setAcao({ tipo: 'erro', message: r.message });
    }
  }

  async function aprovar() {
    setConfirmandoRecusa(false);
    setAcao({ tipo: 'enviando' });
    const r = await aprovarOrcamentoPublico(token);
    if (r.status === 'success') {
      setAcao({ tipo: 'aprovado' });
      // Reflete o novo status na proposta exibida (sem refazer a leitura).
      setEstado((prev) =>
        prev.fase === 'ok' ? { fase: 'ok', proposta: { ...prev.proposta, status: 'aprovado' } } : prev
      );
    } else if (r.status === 'ja_decidido') {
      setAcao({ tipo: 'ja_decidido', statusAtual: r.statusAtual });
      setEstado((prev) =>
        prev.fase === 'ok' ? { fase: 'ok', proposta: { ...prev.proposta, status: r.statusAtual } } : prev
      );
    } else if (r.status === 'nao_encontrado') {
      setEstado({ fase: 'nao_encontrado' });
    } else if (r.status === 'indisponivel') {
      setAcao({ tipo: 'erro', message: r.message });
    } else {
      setAcao({ tipo: 'erro', message: r.message });
    }
  }

  if (estado.fase === 'carregando') {
    return (
      <Shell>
        <div aria-busy="true" className="flex flex-1 flex-col items-center justify-center gap-3 py-16 text-center">
          <span className="sr-only">Carregando a proposta…</span>
          <span className="inline-flex h-12 w-12 items-center justify-center rounded-pill bg-surface-sunken animate-pulse" aria-hidden />
          <p className="text-small text-fg-muted">Carregando a proposta…</p>
        </div>
      </Shell>
    );
  }

  if (estado.fase === 'nao_encontrado') {
    return (
      <Shell>
        <EstadoCentral
          Icon={WarningCircle}
          tom="danger"
          titulo="Orçamento não encontrado"
          texto="Este link pode estar incorreto ou ter expirado. Confira com a oficina e tente abrir de novo."
        />
      </Shell>
    );
  }

  if (estado.fase === 'indisponivel') {
    return (
      <Shell>
        <EstadoCentral
          Icon={Clock}
          tom="neutral"
          titulo="Proposta indisponível no momento"
          texto={estado.message}
        />
      </Shell>
    );
  }

  if (estado.fase === 'erro') {
    return (
      <Shell>
        <div className="flex flex-1 flex-col items-center justify-center gap-4 rounded-card border border-border bg-surface px-6 py-16 text-center">
          <span className="inline-flex h-16 w-16 items-center justify-center rounded-pill bg-danger-tint text-danger" aria-hidden>
            <WarningCircle size={32} weight="duotone" />
          </span>
          <div className="flex flex-col gap-1.5">
            <h1 className="font-display text-h2 text-fg">Não deu para carregar</h1>
            <p className="max-w-prose text-small text-fg-muted">{estado.message}</p>
          </div>
          <button
            type="button"
            onClick={carregar}
            className="mt-1 inline-flex min-h-11 items-center rounded-control bg-primary px-5 py-2.5 text-small font-semibold text-on-primary transition-colors hover:bg-primary-hover"
          >
            Tentar de novo
          </button>
        </div>
      </Shell>
    );
  }

  // estado.fase === 'ok'
  const { proposta } = estado;
  const emissao = fmtData(proposta.criado_em);
  const jaAprovado = proposta.status === 'aprovado' || acao.tipo === 'aprovado';
  const recusadoAgora = acao.tipo === 'recusado';
  const recusado = proposta.status === 'recusado' && !recusadoAgora;

  return (
    <Shell>
      {/* Cabeçalho — a marca da oficina (a cara dela pro cliente). */}
      <header className="mb-6 flex flex-col items-center gap-3 text-center">
        <BrandLogo className="h-9 sm:h-10" alt="" />
        <div className="flex items-center gap-2 text-fg">
          <Storefront size={18} weight="fill" aria-hidden className="text-primary" />
          <span className="font-display text-h3">{proposta.oficina_nome ?? 'Sua oficina'}</span>
        </div>
        <p className="text-overline uppercase tracking-[0.12em] text-fg-subtle">Orçamento de serviço</p>
      </header>

      <article className="rounded-panel border border-border bg-surface-raised p-5 shadow-sm sm:p-7">
        {/* Saudação + veículo */}
        <div className="mb-5 flex flex-col gap-2 border-b border-border pb-5">
          {proposta.cliente_nome && (
            <p className="text-body text-fg">
              Olá, <span className="font-semibold">{proposta.cliente_nome}</span>! Segue a proposta para o seu veículo.
            </p>
          )}
          {(proposta.veiculo_placa || proposta.veiculo_descricao) && (
            <p className="flex flex-wrap items-center gap-2 text-small text-fg-muted">
              <Car size={16} weight="fill" aria-hidden className="text-fg-subtle" />
              {proposta.veiculo_descricao && <span>{proposta.veiculo_descricao}</span>}
              {proposta.veiculo_placa && (
                <span className="rounded-control bg-surface-sunken px-2 py-0.5 font-numeric text-caption tracking-wide text-fg">
                  {proposta.veiculo_placa}
                </span>
              )}
            </p>
          )}
          {emissao && (
            <p className="flex items-center gap-2 text-caption text-fg-subtle">
              <CalendarBlank size={14} weight="fill" aria-hidden />
              Emitido em {emissao}
            </p>
          )}
        </div>

        {/* Itens da proposta — SÓ valor de venda. Sem custo/margem. */}
        <h2 className="mb-3 text-overline uppercase tracking-[0.12em] text-fg-subtle">Itens e serviços</h2>
        {proposta.itens.length === 0 ? (
          <p className="rounded-control border border-dashed border-border bg-surface-sunken px-3 py-4 text-center text-small text-fg-muted">
            A oficina ainda não detalhou os itens desta proposta.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {proposta.itens.map((item, i) => (
              <li key={i} className="flex items-start justify-between gap-4 py-3">
                <div className="min-w-0">
                  <p className="text-small font-medium text-fg">{item.descricao || 'Item'}</p>
                  <p className="mt-0.5 text-caption text-fg-subtle">
                    {item.quantidade} × {fmt(item.valor_unitario)}
                  </p>
                </div>
                <p className="shrink-0 font-numeric text-small text-fg tabular-nums">{fmt(item.total)}</p>
              </li>
            ))}
          </ul>
        )}

        {/* Total final pro cliente — o número-herói da proposta. */}
        <div className="mt-5 rounded-card border border-primary/20 bg-primary/5 px-4 py-4 sm:px-5">
          <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-2">
            <div className="min-w-0">
              <p className="text-overline uppercase tracking-[0.12em] text-fg-subtle">
                Total do serviço
              </p>
              {proposta.desconto > 0 && (
                <p className="mt-1 text-caption text-fg-muted">
                  Já com desconto de {fmt(proposta.desconto)} aplicado
                </p>
              )}
            </div>
            <p className="font-numeric text-metric leading-none tracking-tight tabular-nums text-fg">
              {fmt(proposta.total)}
            </p>
          </div>
        </div>

        {/* Selo de confiança — orçamento transparente. */}
        <div className="mt-4 flex justify-center">
          <span className="inline-flex items-center gap-1.5 rounded-pill bg-surface-sunken px-3 py-1.5 text-caption font-medium text-fg-muted ring-1 ring-inset ring-border">
            <ShieldCheck size={14} weight="fill" aria-hidden className="text-primary" />
            Orçamento transparente — o valor fechado, sem surpresas
          </span>
        </div>
      </article>

      {/* Ação do cliente — Aprovar / confirmações */}
      <div className="mt-6">
        {jaAprovado ? (
          <div
            role="status"
            className="flex flex-col items-center gap-2 rounded-panel border border-success/40 bg-success-tint px-6 py-7 text-center"
          >
            <SealCheck size={40} weight="fill" aria-hidden className="text-success" />
            <p className="font-display text-h3 text-fg">Orçamento aprovado!</p>
            <p className="max-w-prose text-small text-fg-muted">
              Aprovação registrada — a oficina vai ver e dar sequência. Obrigado pela confiança.
            </p>
          </div>
        ) : recusadoAgora ? (
          /* O cliente ACABOU de recusar por aqui: confirmação da resposta dele
             (diferente do estado "chegou já recusado", logo abaixo). */
          <div
            role="status"
            className="flex flex-col items-center gap-2 rounded-panel border border-border bg-surface-sunken px-6 py-7 text-center"
          >
            <XCircle size={40} weight="fill" aria-hidden className="text-fg-subtle" />
            <p className="font-display text-h3 text-fg">Resposta registrada</p>
            <p className="max-w-prose text-small text-fg-muted">
              Você recusou este orçamento. A oficina vai ver sua resposta — se mudar de ideia
              ou quiser negociar, é só chamar no mesmo WhatsApp.
            </p>
          </div>
        ) : recusado || acao.tipo === 'ja_decidido' ? (
          <div
            role="status"
            className="flex flex-col items-center gap-2 rounded-panel border border-border bg-surface-sunken px-6 py-7 text-center"
          >
            <WarningCircle size={36} weight="fill" aria-hidden className="text-fg-subtle" />
            <p className="font-display text-h3 text-fg">Proposta encerrada</p>
            <p className="max-w-prose text-small text-fg-muted">
              Esta proposta já foi respondida. Se precisar, fale com a oficina para gerar um novo orçamento.
            </p>
          </div>
        ) : proposta.status === 'rascunho' ? (
          /* Regra do banco: a aprovação só vale para proposta ENVIADA — um
             rascunho não aprova. Aqui a UI é honesta e nem oferece o botão. */
          <div
            role="status"
            className="flex flex-col items-center gap-2 rounded-panel border border-border bg-surface-sunken px-6 py-7 text-center"
          >
            <Clock size={36} weight="fill" aria-hidden className="text-fg-subtle" />
            <p className="font-display text-h3 text-fg">Proposta em preparação</p>
            <p className="max-w-prose text-small text-fg-muted">
              A oficina ainda está finalizando este orçamento. Assim que ele for enviado, a
              aprovação libera por este mesmo link.
            </p>
          </div>
        ) : (
          <>
            <button
              type="button"
              onClick={aprovar}
              disabled={acao.tipo === 'enviando' || acao.tipo === 'recusando'}
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-control bg-success px-4 text-body-lg font-semibold text-on-success shadow-md transition-[background-color,box-shadow,transform] duration-150 ease-default hover:shadow-lg motion-safe:hover:-translate-y-0.5 active:translate-y-0 active:scale-[0.99] disabled:opacity-60 disabled:hover:translate-y-0 disabled:active:scale-100"
            >
              <CheckCircle size={22} weight="fill" aria-hidden />
              {acao.tipo === 'enviando'
                ? 'Aprovando…'
                : `Aprovar orçamento · ${fmt(proposta.total)}`}
            </button>
            <p className="mt-2 text-center text-caption text-fg-subtle">
              Ao aprovar, sua resposta fica registrada e a oficina dá sequência.
            </p>

            {/* Recusar — o "não" também é resposta (a oficina para de esperar).
                Decisão final: confirma em dois cliques. */}
            <button
              type="button"
              onClick={recusar}
              disabled={acao.tipo === 'enviando' || acao.tipo === 'recusando'}
              className={`mt-4 flex min-h-11 w-full items-center justify-center gap-2 rounded-control border px-4 text-small font-medium transition-colors disabled:opacity-60 ${
                confirmandoRecusa
                  ? 'border-danger/40 bg-danger-tint text-danger hover:border-danger/60'
                  : 'border-border text-fg-muted hover:border-border-strong hover:text-fg'
              }`}
            >
              <XCircle size={18} weight={confirmandoRecusa ? 'fill' : 'bold'} aria-hidden />
              {acao.tipo === 'recusando'
                ? 'Registrando…'
                : confirmandoRecusa
                  ? 'Confirmar recusa? Essa resposta é final'
                  : 'Não quero este orçamento'}
            </button>
            {confirmandoRecusa && acao.tipo !== 'recusando' && (
              <button
                type="button"
                onClick={() => setConfirmandoRecusa(false)}
                className="mt-2 flex min-h-8 w-full items-center justify-center rounded-control text-caption font-medium text-fg-subtle transition-colors hover:text-fg"
              >
                Voltar — ainda estou decidindo
              </button>
            )}
            {acao.tipo === 'erro' && (
              <p
                role="alert"
                className="mt-3 flex items-center gap-2 rounded-control border border-danger/30 bg-danger-tint px-3 py-2 text-small text-danger"
              >
                <WarningCircle size={16} weight="fill" aria-hidden className="shrink-0" />
                {acao.message}
              </p>
            )}
          </>
        )}
      </div>

      <footer className="mt-8 text-center text-caption text-fg-subtle">
        Orçamento gerado pelo Eita Gestão
      </footer>
    </Shell>
  );
}
