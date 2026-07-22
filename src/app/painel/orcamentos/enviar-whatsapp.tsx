'use client';

/**
 * EnviarWhatsApp — botão "Enviar pro cliente (WhatsApp)" da tela INTERNA do
 * orçamento (visão do DONO). Monta o link público da proposta a partir do
 * `share_token` e abre o wa.me com uma mensagem cordial + o link.
 *
 * FECHA O CICLO DO LINK (correção do checkup 2026-07-21): ao enviar (WhatsApp
 * ou copiar link), um orçamento 'rascunho' é PROMOVIDO a 'enviado' — sem isso
 * o cliente via "Proposta em preparação" para sempre, porque a RPC pública
 * (0024) só aprova/recusa proposta ENVIADA. A promoção é otimista (não bloqueia
 * a abertura do WhatsApp); se falhar, um alerta persistente com "Tentar de
 * novo" avisa que o cliente NÃO conseguirá aprovar até marcar como enviada.
 *
 * Também aqui: "Gerar novo link" (revoga o link antigo regenerando o
 * share_token — link vazado/desatualizado morre na hora), com confirmação em
 * dois cliques.
 *
 * Três estados HONESTOS, sem nunca quebrar a tela:
 *  - sem `share_token` (migration 0021 não aplicada) → botão desabilitado com a
 *    dica "Disponível ao aplicar a migration 0021".
 *  - cliente sem telefone → botão desabilitado com a dica "Cadastre o telefone
 *    do cliente para enviar pelo WhatsApp".
 *  - pronto → botão ativo que abre o WhatsApp e oferece "ver como o cliente vê".
 *
 * Não toca em custo/margem: o link só carrega o token; a proposta pública é
 * renderizada pela rota /orcamento/[token], que lê a RPC cliente-safe.
 */

import { useState } from 'react';
import Link from 'next/link';
import { WhatsappLogo, Eye, Copy, Check, Info, ArrowsClockwise, WarningCircle } from '@phosphor-icons/react';
import {
  montarLinkPublico,
  montarLinkWhatsApp,
  telefoneDigitsOnly,
} from '@/lib/supabase/orcamento-publico';
import { DEMO } from '@/lib/demo/mode';
import {
  atualizarStatus,
  regenerarShareToken,
  type StatusOrcamento,
} from '@/lib/supabase/orcamentos';

type Props = {
  /** Id do orçamento (para promover a 'enviado' e regenerar o token). */
  orcamentoId: string;
  /** Status atual do orçamento — controla a promoção rascunho→enviado. */
  status: StatusOrcamento;
  /** Token público do orçamento (migration 0021). Ausente = 0021 não aplicada. */
  shareToken?: string;
  /** Telefone cru do cliente (pode vir nulo). */
  telefoneCliente: string | null;
  /** Nome do cliente, para personalizar a mensagem. */
  clienteNome?: string | null;
  /** Nome da oficina, para assinar a mensagem (quando disponível). */
  oficinaNome?: string | null;
  /** Avisa o pai que o orçamento virou 'enviado' (atualiza a lista sem refetch). */
  onEnviado?: () => void;
  /** Avisa o pai que o token mudou (atualiza o mapa de links). */
  onNovoLink?: (novoToken: string) => void;
};

const TIP_CLASSE =
  'inline-flex items-center gap-1.5 rounded-control border border-dashed border-border bg-surface-sunken px-3 py-2 text-caption text-fg-subtle';

const BTN_GHOST =
  'inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-3 py-2 text-small font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg';

export function EnviarWhatsApp({
  orcamentoId,
  status,
  shareToken,
  telefoneCliente,
  clienteNome,
  oficinaNome,
  onEnviado,
  onNovoLink,
}: Props) {
  const [copiado, setCopiado] = useState(false);
  const [promocaoErro, setPromocaoErro] = useState<string | null>(null);
  const [promovendo, setPromovendo] = useState(false);
  const [confirmandoNovoLink, setConfirmandoNovoLink] = useState(false);
  const [gerandoLink, setGerandoLink] = useState(false);
  const [novoLinkErro, setNovoLinkErro] = useState<string | null>(null);

  // Estado honesto 1: a 0021 ainda não foi aplicada (sem token, sem como montar o link).
  if (!shareToken) {
    return (
      <p className={TIP_CLASSE} role="note">
        <Info size={15} weight="fill" aria-hidden className="shrink-0" />
        Enviar pro cliente: disponível ao aplicar a migration 0021.
      </p>
    );
  }

  const link = montarLinkPublico(
    typeof window !== 'undefined' ? window.location.origin : '',
    shareToken
  );
  const temTelefone = telefoneDigitsOnly(telefoneCliente).length > 0;
  const waUrl = montarLinkWhatsApp({
    telefone: telefoneCliente,
    clienteNome,
    oficinaNome,
    link,
  });

  /**
   * Promove rascunho→enviado (a RPC pública só decide proposta ENVIADA).
   * Otimista: roda em paralelo à ação do dono (abrir WhatsApp / copiar); em
   * falha, mostra alerta persistente com retry — falha SILENCIOSA aqui seria o
   * bug original de novo (cliente sem conseguir aprovar e ninguém sabendo).
   */
  async function promoverParaEnviado() {
    if (status !== 'rascunho' || promovendo) return;
    // DEMO: a proposta pública demo já opera sobre o dataset imutável (aprovação
    // funciona sem promoção). Persistir aqui dispararia o erro honesto de
    // escrita e pintaria um alerta vermelho FALSO no meio da apresentação.
    if (DEMO) {
      onEnviado?.();
      return;
    }
    setPromovendo(true);
    setPromocaoErro(null);
    try {
      const r = await atualizarStatus(orcamentoId, 'enviado');
      if (r.status === 'success') {
        onEnviado?.();
      } else {
        setPromocaoErro(
          r.status === 'error'
            ? r.message
            : 'Não foi possível marcar a proposta como enviada.'
        );
      }
    } catch {
      setPromocaoErro('Não foi possível marcar a proposta como enviada.');
    } finally {
      setPromovendo(false);
    }
  }

  async function copiarLink() {
    void promoverParaEnviado();
    try {
      await navigator.clipboard.writeText(link);
      setCopiado(true);
      setTimeout(() => setCopiado(false), 2000);
    } catch {
      // Sem clipboard (contexto inseguro): silencioso — o "ver como o cliente vê"
      // já abre o link, então o dono ainda consegue copiar da barra do navegador.
    }
  }

  async function gerarNovoLink() {
    if (!confirmandoNovoLink) {
      setConfirmandoNovoLink(true);
      setNovoLinkErro(null);
      return;
    }
    setGerandoLink(true);
    setNovoLinkErro(null);
    try {
      const r = await regenerarShareToken(orcamentoId);
      if (r.status === 'success') {
        onNovoLink?.(r.data);
        setCopiado(false);
      } else {
        setNovoLinkErro(r.status === 'error' ? r.message : 'Não foi possível gerar o novo link.');
      }
    } catch {
      setNovoLinkErro('Não foi possível gerar o novo link.');
    } finally {
      setGerandoLink(false);
      setConfirmandoNovoLink(false);
    }
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        {temTelefone && waUrl ? (
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => void promoverParaEnviado()}
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-success px-4 py-2 text-small font-semibold text-on-success shadow-sm transition-[background-color,box-shadow,transform] duration-150 ease-default hover:shadow-md active:scale-[0.98]"
          >
            <WhatsappLogo size={16} weight="fill" aria-hidden />
            Enviar pro cliente (WhatsApp)
          </a>
        ) : (
          <span className={TIP_CLASSE} role="note">
            <Info size={15} weight="fill" aria-hidden className="shrink-0" />
            Cadastre o telefone do cliente para enviar pelo WhatsApp.
          </span>
        )}

        {/* "Ver como o cliente vê" — abre a rota pública na visão do cliente.
            É PREVIEW: não promove o rascunho (só o envio real promove). */}
        <Link
          href={`/orcamento/${shareToken}`}
          target="_blank"
          rel="noopener noreferrer"
          className={BTN_GHOST}
        >
          <Eye size={16} weight="bold" aria-hidden />
          Ver como o cliente vê
        </Link>

        <button type="button" onClick={copiarLink} className={BTN_GHOST}>
          {copiado ? (
            <>
              <Check size={16} weight="bold" aria-hidden className="text-success" />
              Link copiado
            </>
          ) : (
            <>
              <Copy size={16} weight="bold" aria-hidden />
              Copiar link
            </>
          )}
        </button>

        {/* Revogação: gerar novo token mata o link antigo na hora (proposta
            desatualizada / link enviado por engano). Confirmação em 2 cliques. */}
        <button
          type="button"
          onClick={() => void gerarNovoLink()}
          disabled={gerandoLink}
          className={`${BTN_GHOST} ${confirmandoNovoLink ? 'border-warning text-warning hover:border-warning hover:text-warning' : ''} disabled:cursor-not-allowed disabled:opacity-60`}
        >
          <ArrowsClockwise size={16} weight="bold" aria-hidden />
          {gerandoLink
            ? 'Gerando…'
            : confirmandoNovoLink
              ? 'Confirmar? O link antigo para de funcionar'
              : 'Gerar novo link'}
        </button>
      </div>

      {/* Rascunho: avisa o que o envio faz (a proposta só aprova depois disso). */}
      {status === 'rascunho' && !promocaoErro && (
        <p className="text-caption text-fg-subtle">
          Ao enviar ou copiar o link, a proposta é marcada como <strong>Enviada</strong> — só
          então o cliente consegue aprovar ou recusar por ela.
        </p>
      )}

      {/* Falha na promoção: alerta persistente + retry. Sem isso, o cliente
          abriria o link e ficaria preso em "Proposta em preparação". */}
      {promocaoErro && (
        <p
          role="alert"
          className="flex flex-wrap items-center gap-2 rounded-control border border-danger/30 bg-danger-tint px-3 py-2 text-caption text-danger"
        >
          <WarningCircle size={15} weight="fill" aria-hidden className="shrink-0" />
          <span>
            {promocaoErro} O cliente <strong>não conseguirá aprovar</strong> até a proposta ser
            marcada como enviada.
          </span>
          <button
            type="button"
            onClick={() => void promoverParaEnviado()}
            disabled={promovendo}
            className="ml-auto inline-flex min-h-8 items-center rounded-control border border-danger/40 px-2.5 py-1 font-medium transition-colors hover:bg-danger/10 disabled:opacity-60"
          >
            {promovendo ? 'Marcando…' : 'Tentar de novo'}
          </button>
        </p>
      )}

      {novoLinkErro && (
        <p role="alert" className="flex items-center gap-2 text-caption text-danger">
          <WarningCircle size={15} weight="fill" aria-hidden className="shrink-0" />
          {novoLinkErro}
        </p>
      )}
    </div>
  );
}
