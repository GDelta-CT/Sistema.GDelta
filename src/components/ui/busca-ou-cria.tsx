/**
 * BuscaOuCria — combobox "digita → acha ou cria", num campo só.
 *
 * Resolve a dor de dois caminhos separados (select "existente" + botão
 * "+ novo"): aqui o usuário só DIGITA. Conforme digita, filtra os itens já
 * cadastrados (por vários campos de busca — ex.: nome E documento) e mostra
 * as correspondências pra tocar; se o texto não bate com nada, aparece também
 * a opção "Criar {texto}" no fim da lista. Quando já há um item selecionado
 * (`selecionadoId` controlado por quem chama), o campo vira um "chip" com o
 * rótulo do item e um X pra trocar.
 *
 * Controlado: a seleção mora em `selecionadoId`/`onSelecionar` (não aqui
 * dentro) — quem chama decide o que significa "selecionado" e mantém a lista
 * de `itens`. `onCriar` também é de quem chama (grava e adiciona ao `itens`);
 * este componente só dispara a intenção e mostra um "Criando…" enquanto
 * aguarda. `avisoVazioCriar` é o jeito genérico de BLOQUEAR a criação com uma
 * explicação (ex.: "escolha o cliente primeiro") sem o componente conhecer a
 * regra de negócio — quem chama decide quando passar essa prop.
 *
 * Acessível: padrão ARIA 1.2 combobox+listbox (aria-expanded/aria-controls/
 * aria-activedescendant), teclado (setas navegam, Enter seleciona ou cria,
 * Esc fecha), itens com toque >= 44px (min-h-11), foco visível (herda o
 * `:focus-visible` global). Só tokens, tema, fail-soft (sem match e sem
 * criação possível, o componente ainda mostra algo — nunca fica em branco).
 */

'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { MagnifyingGlass, Plus, Warning, X } from '@phosphor-icons/react';

export type ItemBuscaOuCria = {
  id: string;
  label: string;
  /** Linha de apoio, exibida menor (ex.: documento do cliente, modelo do veículo). */
  sub?: string;
  /** Campos onde o texto digitado é procurado (ex.: [nome, documento]). */
  busca: string[];
};

type BuscaOuCriaProps = {
  itens: ItemBuscaOuCria[];
  selecionadoId: string;
  onSelecionar: (id: string) => void;
  onCriar: (texto: string) => void | Promise<void>;
  placeholder: string;
  rotuloCriar: (texto: string) => string;
  ariaLabel: string;
  desabilitado?: boolean;
  /** Quando definido, BLOQUEIA a criação e mostra este aviso no lugar de "Criar". */
  avisoVazioCriar?: string;
};

function normalizar(s: string): string {
  // Remove acentos sem depender de escapes unicode em regex (evita pegadinha de
  // codificação): normaliza pra NFD (separa base + marca) e descarta os pontos
  // de código das marcas diacríticas combinantes (faixa Unicode 0x0300–0x036F).
  const semAcento = Array.from(s.normalize('NFD'))
    .filter((ch) => {
      const cp = ch.codePointAt(0) ?? 0;
      return cp < 0x0300 || cp > 0x036f;
    })
    .join('');
  return semAcento.toLowerCase().trim();
}

const inputCls =
  'min-w-0 flex-1 bg-transparent py-2 text-small text-fg outline-none placeholder:text-fg-subtle disabled:cursor-not-allowed';

export function BuscaOuCria({
  itens,
  selecionadoId,
  onSelecionar,
  onCriar,
  placeholder,
  rotuloCriar,
  ariaLabel,
  desabilitado = false,
  avisoVazioCriar,
}: BuscaOuCriaProps) {
  const baseId = useId();
  const listboxId = `${baseId}-listbox`;
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [texto, setTexto] = useState('');
  const [aberto, setAberto] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [criando, setCriando] = useState(false);

  const selecionado = selecionadoId ? itens.find((i) => i.id === selecionadoId) : undefined;

  const termo = normalizar(texto);
  const matches = useMemo(() => {
    if (termo === '') return itens;
    return itens.filter((it) => it.busca.some((campo) => normalizar(campo).includes(termo)));
  }, [itens, termo]);
  const casaExato = termo !== '' && itens.some((it) => it.busca.some((campo) => normalizar(campo) === termo));
  const mostrarCriar = termo !== '' && !casaExato && !avisoVazioCriar;
  const mostrarAviso = Boolean(avisoVazioCriar) && !casaExato && (termo !== '' || itens.length === 0);
  const navegaveis = matches.length + (mostrarCriar ? 1 : 0);

  // Clique fora fecha o menu (sem depender de blur, que atropela o clique no item).
  useEffect(() => {
    function aoClicarFora(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setAberto(false);
    }
    document.addEventListener('mousedown', aoClicarFora);
    return () => document.removeEventListener('mousedown', aoClicarFora);
  }, []);

  function selecionarItem(item: ItemBuscaOuCria) {
    onSelecionar(item.id);
    setTexto('');
    setAberto(false);
  }

  async function disparaCriar() {
    if (criando || desabilitado) return;
    const t = texto.trim();
    if (!t) return;
    setCriando(true);
    try {
      await onCriar(t);
    } finally {
      setCriando(false);
      setAberto(false);
    }
  }

  function limparSelecao() {
    onSelecionar('');
    setTexto('');
    setAberto(true);
    requestAnimationFrame(() => inputRef.current?.focus());
  }

  function aoTeclar(e: KeyboardEvent<HTMLInputElement>) {
    if (desabilitado) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      if (!aberto) { setAberto(true); return; }
      setHighlight((h) => Math.min(h + 1, navegaveis - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      if (!aberto) { setAberto(true); return; }
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter') {
      // Sempre trava o Enter aqui dentro — o campo vive num <form> (o orçamento)
      // e Enter num <input> de texto submete a página se deixarmos passar.
      e.preventDefault();
      if (!aberto || highlight < 0 || highlight >= navegaveis) return;
      if (highlight < matches.length) selecionarItem(matches[highlight]);
      else if (mostrarCriar && highlight === matches.length) void disparaCriar();
    } else if (e.key === 'Escape') {
      if (aberto) { e.preventDefault(); setAberto(false); }
    }
  }

  const optionId = (idx: number) => `${baseId}-opt-${idx}`;
  const criarId = `${baseId}-criar`;
  const ativoId = aberto && highlight >= 0 && highlight < navegaveis
    ? (highlight < matches.length ? optionId(highlight) : criarId)
    : undefined;

  if (selecionadoId) {
    return (
      <div className="flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-small text-fg">{selecionado?.label ?? 'Selecionado'}</p>
          {selecionado?.sub && <p className="truncate text-caption text-fg-subtle">{selecionado.sub}</p>}
        </div>
        {!desabilitado && (
          <button
            type="button"
            onClick={limparSelecao}
            aria-label={`Trocar ${ariaLabel.toLowerCase()}`}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-control text-fg-subtle transition-colors hover:bg-surface-sunken hover:text-fg"
          >
            <X size={16} weight="bold" aria-hidden />
          </button>
        )}
      </div>
    );
  }

  return (
    <div ref={containerRef} className="relative">
      <div className="flex min-h-11 items-center gap-2 rounded-control border border-border bg-surface px-3 focus-within:border-primary">
        <MagnifyingGlass size={16} aria-hidden className="shrink-0 text-fg-subtle" />
        <input
          ref={inputRef}
          role="combobox"
          aria-expanded={aberto}
          aria-controls={listboxId}
          aria-autocomplete="list"
          aria-activedescendant={ativoId}
          aria-label={ariaLabel}
          value={texto}
          disabled={desabilitado}
          onChange={(e) => { setTexto(e.target.value); setAberto(true); setHighlight(0); }}
          onFocus={() => { setAberto(true); setHighlight(0); }}
          onKeyDown={aoTeclar}
          placeholder={placeholder}
          autoComplete="off"
          className={inputCls}
        />
      </div>

      {aberto && !desabilitado && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={ariaLabel}
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-control border border-border bg-surface-raised py-1 shadow-lg"
        >
          {matches.map((item, idx) => (
            <li
              key={item.id}
              id={optionId(idx)}
              role="option"
              aria-selected={highlight === idx}
              onMouseEnter={() => setHighlight(idx)}
              onMouseDown={(e) => { e.preventDefault(); selecionarItem(item); }}
              className={`flex min-h-11 cursor-pointer items-center px-3 py-2 text-small ${
                highlight === idx ? 'bg-primary/10 text-primary' : 'text-fg'
              }`}
            >
              <span className="min-w-0 flex-1 truncate">
                {item.label}
                {item.sub && <span className="ml-1.5 text-fg-subtle">· {item.sub}</span>}
              </span>
            </li>
          ))}

          {mostrarCriar && (
            <li
              id={criarId}
              role="option"
              aria-selected={highlight === matches.length}
              onMouseEnter={() => setHighlight(matches.length)}
              onMouseDown={(e) => { e.preventDefault(); void disparaCriar(); }}
              className={`flex min-h-11 cursor-pointer items-center gap-1.5 px-3 py-2 text-small font-medium ${
                highlight === matches.length ? 'bg-primary/10 text-primary' : 'text-primary'
              }`}
            >
              <Plus size={15} weight="bold" aria-hidden className="shrink-0" />
              {criando ? 'Criando…' : rotuloCriar(texto.trim())}
            </li>
          )}

          {mostrarAviso && (
            <li role="presentation" className="flex items-start gap-1.5 px-3 py-2 text-caption text-warning">
              <Warning size={14} weight="fill" aria-hidden className="mt-0.5 shrink-0" />
              {avisoVazioCriar}
            </li>
          )}

          {matches.length === 0 && !mostrarCriar && !mostrarAviso && (
            <li role="presentation" className="px-3 py-2 text-caption text-fg-subtle">
              {termo === '' ? 'Digite para buscar ou criar.' : 'Nenhum resultado.'}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
