'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Plus, Trash, CheckCircle, Warning, WarningCircle, ShieldCheck, XCircle, LockKey, ClipboardText, Receipt, Storefront } from '@phosphor-icons/react';
import { montarLinkBuscaPecas } from '@/lib/eita-pecas';
import { guardarSessao } from '@/lib/demo/session';
import { DEMO } from '@/lib/demo/mode';
import { listarClientes, criarCliente, type Cliente } from '@/lib/supabase/clientes';
import { listarVeiculos, criarVeiculo, normalizarPlaca, buscarPlacaExterna, type VeiculoComCliente } from '@/lib/supabase/veiculos';
import {
  listarOrcamentos,
  listarShareTokens,
  criarOrcamentoComItens,
  atualizarStatus,
  calcularTotais,
  avaliarPisoMargem,
  TIPOS_ITEM,
  type OrcamentoLinha,
  type TipoItem,
} from '@/lib/supabase/orcamentos';
import { listarOsComercial, gerarOsDeOrcamento, type OsComercial } from '@/lib/supabase/os-comercial';
import { EnviarWhatsApp } from './enviar-whatsapp';
import { PainelSkeleton } from '@/components/skeleton';
import { BuscaOuCria, type ItemBuscaOuCria } from '@/components/ui/busca-ou-cria';
import { EmptyState } from '@/components/ui/empty-state';
import { PageHeader } from '@/components/ui/page-header';
import { StatusChip } from '@/components/ui/status-chip';
import { MedidorLucro } from '@/components/ui/medidor-lucro';
import { statusOrcamento, statusOs, statusMargem, type ChipTone } from '@/lib/status';
import { useAnimatedNumber } from '@/hooks/use-animated-number';
import { obterMargemMinimaPct, obterOficinaNome, salvarMargemMinimaPct } from '@/lib/supabase/oficina-config';

type Estado = 'carregando' | 'pronto';
type Linha = { tipo: TipoItem; descricao: string; quantidade: number; custo_unitario: number; venda_unitaria: number };

const inp =
  'min-h-11 w-full rounded-control border border-border bg-surface px-3 py-2 text-small text-fg outline-none transition-colors focus:border-primary disabled:cursor-not-allowed disabled:opacity-60';
const fmt = (n: number) => n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
const linhaVazia = (): Linha => ({ tipo: 'peca', descricao: '', quantidade: 1, custo_unitario: 0, venda_unitaria: 0 });

/**
 * Painel de Lucro ao vivo: traduz o TOM do semáforo de margem (fonte única em
 * `@/lib/status`) para as classes de DESTAQUE deste painel — fill forte
 * (`*-bg`/`text-on-*`) e ícone, mais marcantes que o `StatusChip` padrão de
 * lista. O rótulo e o tom continuam vindo de `statusMargem`; aqui é só a pele
 * proeminente da hero, derivada do mesmo tom (sem reimplementar as faixas).
 */
const MARGEM_HERO: Record<ChipTone, { Icon: typeof CheckCircle; text: string; chip: string; traco: string }> = {
  danger: { Icon: XCircle, text: 'text-danger', chip: 'bg-danger-bg text-on-danger', traco: 'var(--danger)' },
  warning: { Icon: Warning, text: 'text-warning', chip: 'bg-warning-bg text-on-warning', traco: 'var(--warning)' },
  success: { Icon: CheckCircle, text: 'text-success', chip: 'bg-success-bg text-on-success', traco: 'var(--success)' },
  primary: { Icon: CheckCircle, text: 'text-success', chip: 'bg-success-bg text-on-success', traco: 'var(--success)' },
  neutral: { Icon: CheckCircle, text: 'text-success', chip: 'bg-success-bg text-on-success', traco: 'var(--success)' },
};

export default function OrcamentosPage() {
  const router = useRouter();
  const [estado, setEstado] = useState<Estado>('carregando');
  const [orcamentos, setOrcamentos] = useState<OrcamentoLinha[]>([]);
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [veiculos, setVeiculos] = useState<VeiculoComCliente[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  // OS comercial vinculada a cada orçamento aprovado (chip "OS-47 · aberta").
  const [osPorOrcamento, setOsPorOrcamento] = useState<Record<string, OsComercial>>({});
  // Token público por orçamento (migration 0021): habilita "Enviar pro cliente
  // (WhatsApp)" e "ver como o cliente vê". Leitura fail-soft; sem token = 0021
  // não aplicada (a tela mostra o estado honesto, sem crash).
  const [shareTokens, setShareTokens] = useState<Record<string, string>>({});
  const [aprovandoId, setAprovandoId] = useState<string | null>(null);
  const [statusErro, setStatusErro] = useState<string | null>(null);
  // Confirmação em 2 cliques para Aprovar/Recusar (mesmo padrão do "Gerar novo
  // link" do enviar-whatsapp): a decisão é contratual e irreversível pela tela
  // (aprovado cria a OS; recusado encerra a proposta) — o 1º clique arma a
  // confirmação no próprio botão, o 2º executa. Clicar no outro botão rearma.
  const [confirmandoDecisao, setConfirmandoDecisao] = useState<{ id: string; acao: 'aprovar' | 'recusar' } | null>(null);
  // Nome da oficina — assina a mensagem de WhatsApp da proposta (fail-soft: null).
  const [oficinaNome, setOficinaNome] = useState<string | null>(null);
  // Aviso "o cliente decidiu pelo link": a lista é re-lida a cada 30s e no foco
  // da janela; uma transição de status para aprovado/recusado que NÃO partiu
  // desta tela vira o banner abaixo (sem isso, o momento mais importante do
  // funil passava em silêncio — o dono só via recarregando na mão).
  const [avisoCliente, setAvisoCliente] = useState<{ tom: 'sucesso' | 'neutro'; texto: string } | null>(null);
  const prevStatusRef = useRef<Record<string, string> | null>(null);
  const decididosLocalRef = useRef<Set<string>>(new Set());
  // "Gerar OS" (RPC gerar_os_de_orcamento, migration 0020): id em andamento +
  // aviso honesto por orçamento (sucesso, indisponível na 0020, ou erro real).
  const [gerandoId, setGerandoId] = useState<string | null>(null);
  const [avisoGerarOs, setAvisoGerarOs] = useState<Record<string, { tom: 'sucesso' | 'info' | 'erro'; texto: string }>>({});

  const [clienteId, setClienteId] = useState('');
  const [veiculoId, setVeiculoId] = useState('');
  const [desconto, setDesconto] = useState(0);
  const [itens, setItens] = useState<Linha[]>([linhaVazia()]);
  const [salvando, setSalvando] = useState(false);
  const [formErro, setFormErro] = useState<string | null>(null);
  const [margemMinimaPct, setMargemMinimaPct] = useState(15);
  const [margemMinimaRascunho, setMargemMinimaRascunho] = useState(15);

  // Cliente/veículo agora nascem de um campo só ("digita → acha ou cria" —
  // BuscaOuCria); estes dois avisos cobrem só a falha REAL de gravação em
  // produção (o "bloqueio" de negócio — sem cliente, sem criar veículo — é
  // tratado pelo próprio combobox via `avisoVazioCriar`, sem precisar de erro).
  const [erroCriarCliente, setErroCriarCliente] = useState<string | null>(null);
  const [erroCriarVeiculo, setErroCriarVeiculo] = useState<string | null>(null);
  const [salvandoPiso, setSalvandoPiso] = useState(false);
  const [avisoPiso, setAvisoPiso] = useState<{ tom: 'sucesso' | 'erro'; texto: string } | null>(null);

  const totais = calcularTotais(itens, desconto);
  // Semáforo de margem: rótulo + tom vêm da fonte única (statusMargem); a pele
  // proeminente (ícone/cores fortes/barra) é derivada do tom via MARGEM_HERO.
  // O corte do "Lucrativo" é o PISO da oficina (o mesmo rascunho que alimenta
  // o alerta de piso logo abaixo): abaixo do piso NUNCA aparece "Lucrativo" —
  // chip verde ao lado de alerta vermelho era a contradição do checkup.
  const margemSem = statusMargem(totais.margemPct, margemMinimaRascunho);
  const sem = { ...margemSem, ...MARGEM_HERO[margemSem.tone] };
  // Semáforo de PISO de margem: avaliação PURA por cima da margem já calculada
  // (não recalcula nada). Acende o alerta de perigo quando cai abaixo do piso.
  const piso = avaliarPisoMargem(totais.margemPct, margemMinimaRascunho / 100);
  const lucroAnim = useAnimatedNumber(totais.lucro);
  const margemAnim = useAnimatedNumber(totais.margemPct);
  // Leitura humana do instrumento (DS §8): a mesma verdade do arco, em palavras
  // de dono. Prejuízo fala do rombo; atenção, do lucro magro; lucrativo, do ganho.
  const fraseLucro =
    margemSem.tone === 'danger'
      ? `Prejuízo de ${fmt(Math.abs(totais.lucro))} — revise peças ou mão de obra.`
      : margemSem.tone === 'warning'
        ? `Margem ${totais.margemPct.toFixed(1)}% — lucro magro; dá pra apertar o preço.`
        : `Margem ${totais.margemPct.toFixed(1)}% — este orçamento rende ${fmt(totais.lucro)} de lucro.`;
  // Pulso 1x do chip do semáforo ao TROCAR de faixa, sem remontar o nó (preserva
  // transições internas). Em vez de re-disparar via `key`, reiniciamos a animação
  // CSS `.gd-pulse` pela Web Animations API quando `sem.label` muda.
  const semChipRef = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = semChipRef.current;
    if (!el) return;
    const anim = el.getAnimations().find((a) => (a as CSSAnimation).animationName === 'gd-pulse');
    if (anim) {
      anim.cancel();
      anim.play();
    }
  }, [sem.label]);

  /**
   * Aplica a lista de orçamentos ao estado E detecta decisões do CLIENTE:
   * uma transição para aprovado/recusado que não partiu desta tela (não está
   * em `decididosLocalRef`) vira o banner `avisoCliente`. A primeira carga só
   * estabelece a linha de base (sem aviso).
   */
  const aplicarOrcamentos = useCallback((data: OrcamentoLinha[]) => {
    const prev = prevStatusRef.current;
    if (prev) {
      let aprovadas = 0;
      let recusadas = 0;
      const nomes: string[] = [];
      for (const o of data) {
        const anterior = prev[o.id];
        if (!anterior || anterior === o.status) continue;
        if (decididosLocalRef.current.has(o.id)) {
          // Transição do DONO observada: consome o id (delete pontual). Um
          // clear() cego aqui apagava ids "em voo" quando um poll passava na
          // janela entre o add e o commit — e a decisão do dono virava banner
          // falso de "cliente decidiu pelo link" (achado B1 da revisão).
          decididosLocalRef.current.delete(o.id);
          continue;
        }
        if (o.status === 'aprovado') {
          aprovadas += 1;
          nomes.push(o.cliente?.nome ?? 'Cliente');
        } else if (o.status === 'recusado') {
          recusadas += 1;
          nomes.push(o.cliente?.nome ?? 'Cliente');
        }
      }
      if (aprovadas + recusadas > 0) {
        const quem = nomes.join(', ');
        const texto =
          aprovadas > 0 && recusadas > 0
            ? `Novidade pelo link: ${aprovadas} orçamento(s) aprovado(s) e ${recusadas} recusado(s) (${quem}).`
            : aprovadas > 0
              ? `${quem} aprovou o orçamento pelo link. Gere a OS para dar sequência.`
              : `${quem} recusou o orçamento pelo link. Vale ligar para entender o motivo.`;
        setAvisoCliente({ tom: aprovadas > 0 ? 'sucesso' : 'neutro', texto });
      }
    }
    prevStatusRef.current = Object.fromEntries(data.map((o) => [o.id, o.status]));
    setOrcamentos(data);
  }, []);

  const carregar = useCallback(async () => {
    setErro(null);
    const [ro, rc, rv, pisoPct, nomeOficina] = await Promise.all([
      listarOrcamentos(),
      listarClientes(),
      listarVeiculos(),
      obterMargemMinimaPct(),
      obterOficinaNome(),
    ]);
    if (ro.status === 'success') aplicarOrcamentos(ro.data);
    else if (ro.status === 'empty') setOrcamentos([]);
    else setErro(ro.message);
    setOficinaNome(nomeOficina);
    setClientes(rc.status === 'success' ? rc.data : []);
    setVeiculos(rv.status === 'success' ? rv.data : []);
    setMargemMinimaPct(pisoPct);
    setMargemMinimaRascunho(pisoPct);
    setEstado('pronto');

    // Chip "OS-47 · aberta": UMA leitura em lote (listarOsComercial) indexada por
    // orcamento_id, em vez de uma chamada por orçamento aprovado (evita N+1).
    // Degrada em silêncio se a camada de OS ainda não estiver disponível
    // (tabelas pré-migration): sem chip, sem crash.
    try {
      const ros = await listarOsComercial();
      if (ros.status === 'success') {
        const mapa: Record<string, OsComercial> = {};
        for (const os of ros.data) mapa[os.orcamento_id] = os;
        setOsPorOrcamento(mapa);
      } else {
        setOsPorOrcamento({});
      }
    } catch {
      setOsPorOrcamento({});
    }

    // Tokens públicos (migration 0021), também em lote e fail-soft: sem a coluna
    // share_token o mapa vem vazio e o botão de WhatsApp mostra o estado honesto.
    setShareTokens(await listarShareTokens());
  }, [aplicarOrcamentos]);

  /**
   * Releitura LEVE para o aviso de decisão do cliente: só orçamentos + OS +
   * tokens. De propósito NÃO relê clientes/veículos/piso — o refetch periódico
   * não pode estourar o rascunho do piso que o dono estiver editando.
   */
  const atualizarLista = useCallback(async () => {
    const ro = await listarOrcamentos();
    if (ro.status === 'success') aplicarOrcamentos(ro.data);
    else if (ro.status === 'empty') setOrcamentos([]);
    // Falha transitória: mantém a lista atual em silêncio (o polling tenta de novo).
    try {
      const ros = await listarOsComercial();
      if (ros.status === 'success') {
        const mapa: Record<string, OsComercial> = {};
        for (const os of ros.data) mapa[os.orcamento_id] = os;
        setOsPorOrcamento(mapa);
      }
    } catch {
      // silencioso: chip de OS fica como está até a próxima releitura
    }
    setShareTokens(await listarShareTokens());
  }, [aplicarOrcamentos]);

  useEffect(() => {
    guardarSessao(router, () => carregar());
  }, [router, carregar]);

  // Notificação de decisão do cliente: relê a lista a cada 30s e quando a
  // janela recupera o foco (o dono volta do WhatsApp → resposta na hora).
  useEffect(() => {
    if (DEMO) return; // demo: dataset imutável, nada a observar
    const intervalo = window.setInterval(() => void atualizarLista(), 30_000);
    const aoFocar = () => void atualizarLista();
    window.addEventListener('focus', aoFocar);
    return () => {
      window.clearInterval(intervalo);
      window.removeEventListener('focus', aoFocar);
    };
  }, [atualizarLista]);

  function setLinha(i: number, patch: Partial<Linha>) {
    setItens((arr) => arr.map((l, idx) => (idx === i ? { ...l, ...patch } : l)));
  }
  const addLinha = () => setItens((arr) => [...arr, linhaVazia()]);
  const removeLinha = (i: number) => setItens((arr) => (arr.length > 1 ? arr.filter((_, idx) => idx !== i) : arr));

  async function salvar(e: FormEvent) {
    e.preventDefault();
    const itensValidos = itens.filter((l) => l.descricao.trim().length > 0 && l.quantidade > 0);
    if (itensValidos.length === 0) {
      setFormErro('Adicione ao menos um item com descrição e quantidade maior que zero.');
      return;
    }
    setSalvando(true);
    setFormErro(null);
    // Salvamento ATÔMICO (RPC da migration 0031): cabeçalho + itens na mesma
    // transação — sem orçamento vazio de R$ 0 quando os itens falham, sem
    // duplicar no retry. Fail-soft: sem a 0031, a lib cai no caminho antigo.
    const oc = await criarOrcamentoComItens(
      { cliente_id: clienteId || null, veiculo_id: veiculoId || null, desconto },
      itensValidos
    );
    setSalvando(false);
    if (oc.status !== 'success') {
      setFormErro(oc.status === 'error' ? oc.message : 'Não foi possível criar.');
      return;
    }
    setClienteId('');
    setVeiculoId('');
    setDesconto(0);
    setItens([linhaVazia()]);
    await carregar();
  }

  async function salvarPisoMargem() {
    setSalvandoPiso(true);
    setAvisoPiso(null);
    const resultado = await salvarMargemMinimaPct(margemMinimaRascunho);
    setSalvandoPiso(false);
    if (resultado.status !== 'success') {
      setAvisoPiso({
        tom: 'erro',
        texto: resultado.status === 'error' ? resultado.message : 'Não foi possível salvar o piso de margem.',
      });
      return;
    }
    setMargemMinimaPct(resultado.data);
    setMargemMinimaRascunho(resultado.data);
    setAvisoPiso({
      tom: 'sucesso',
      texto: DEMO ? 'Piso aplicado nesta demonstração; nenhum dado foi salvo.' : 'Piso de margem atualizado.',
    });
  }

  // Aprovar = transformar a proposta em contrato. Mantém o contrato existente:
  // atualizarStatus(id, 'aprovado'). A OS comercial é criada pela camada de dados/DB;
  // o chip aparece após o recarregamento (listarOsComercial).
  async function aprovar(id: string) {
    setAprovandoId(id);
    setStatusErro(null);
    try {
      // Marca ANTES do await (otimista): um tick do polling que observe a linha
      // já commitada entre o commit e a continuação pós-await não pode
      // classificar a decisão do DONO como "cliente decidiu pelo link".
      decididosLocalRef.current.add(id);
      const r = await atualizarStatus(id, 'aprovado');
      if (r.status !== 'success') {
        decididosLocalRef.current.delete(id);
        setStatusErro(r.status === 'error' ? r.message : 'Não foi possível aprovar.');
        return;
      }
      await carregar();
    } catch (e) {
      setStatusErro(e instanceof Error ? e.message : 'Não foi possível aprovar.');
    } finally {
      setAprovandoId(null);
    }
  }

  // Recusar = encerrar a proposta sem virar contrato (decisão 6). Mesmo padrão
  // de estado/erro do Aprovar; é um update simples de status (não cria OS).
  async function recusar(id: string) {
    setAprovandoId(id);
    setStatusErro(null);
    try {
      // Otimista, mesma razão do aprovar: fecha a janela do polling concorrente.
      decididosLocalRef.current.add(id);
      const r = await atualizarStatus(id, 'recusado');
      if (r.status !== 'success') {
        decididosLocalRef.current.delete(id);
        setStatusErro(r.status === 'error' ? r.message : 'Não foi possível recusar.');
        return;
      }
      await carregar();
    } catch (e) {
      setStatusErro(e instanceof Error ? e.message : 'Não foi possível recusar.');
    } finally {
      setAprovandoId(null);
    }
  }

  // Gerar OS = transformar o orçamento APROVADO em ordem de serviço, SEM
  // redigitar (a RPC materializa a OS no banco). Fail-soft: se a 0020 ainda não
  // foi aplicada, mostra aviso honesto e NUNCA quebra a tela. Em sucesso, navega
  // para a lista de OS (rota existente /painel/os).
  async function gerarOs(id: string) {
    setGerandoId(id);
    setAvisoGerarOs((m) => {
      const { [id]: _omit, ...resto } = m;
      void _omit;
      return resto;
    });
    try {
      const r = await gerarOsDeOrcamento(id);
      if (r.status === 'success') {
        router.push('/painel/os');
        return;
      }
      if (r.status === 'indisponivel') {
        setAvisoGerarOs((m) => ({ ...m, [id]: { tom: 'info', texto: r.message } }));
        return;
      }
      setAvisoGerarOs((m) => ({ ...m, [id]: { tom: 'erro', texto: r.message } }));
    } catch (e) {
      setAvisoGerarOs((m) => ({
        ...m,
        [id]: { tom: 'erro', texto: e instanceof Error ? e.message : 'Não foi possível gerar a OS.' },
      }));
    } finally {
      setGerandoId(null);
    }
  }

  // 1º clique arma a confirmação no botão ("Confirmar…?"); o 2º clique na MESMA
  // ação executa de fato. Clicar na outra ação (ou em outra linha) rearma para
  // ela — nunca executa nada sem o clique de confirmação correspondente.
  function decidir(id: string, acao: 'aprovar' | 'recusar') {
    if (confirmandoDecisao?.id === id && confirmandoDecisao.acao === acao) {
      setConfirmandoDecisao(null);
      void (acao === 'aprovar' ? aprovar(id) : recusar(id));
      return;
    }
    setConfirmandoDecisao({ id, acao });
  }

  // Cria o cliente com SÓ o nome (telefone/documento ficam pra depois, sem
  // travar o fluxo) e já o seleciona no orçamento — nasce de dentro do campo,
  // sem pular de tela. Em DEMO fabrica um registro efêmero (nada é salvo, mas
  // o fluxo se demonstra); em produção grava pela camada de dados.
  async function criarClienteNovo(texto: string) {
    const nome = texto.trim();
    if (!nome) return;
    setErroCriarCliente(null);
    if (DEMO) {
      const c: Cliente = {
        id: crypto.randomUUID(),
        tipo: 'particular',
        nome,
        documento: null,
        email: null,
        telefone: null,
        observacoes: null,
        ativo: true,
        criado_em: new Date().toISOString(),
      };
      setClientes((xs) => [c, ...xs]);
      setClienteId(c.id);
      return;
    }
    const r = await criarCliente({ tipo: 'particular', nome });
    if (r.status === 'success') {
      setClientes((xs) => [r.data, ...xs]);
      setClienteId(r.data.id);
    } else {
      setErroCriarCliente(r.status === 'error' ? r.message : 'Não foi possível criar o cliente.');
    }
  }

  // Cria o veículo vinculado ao cliente já selecionado. REGRA DO FUNDADOR: todo
  // carro nasce com dono — o próprio combobox já bloqueia esta chamada (via
  // `avisoVazioCriar`) quando não há cliente, mas o guarda-chuva fica aqui
  // também (defesa em profundidade; a camada de dados também rejeita). Antes de
  // gravar, consulta a placa num provedor externo pra preencher marca/modelo/
  // ano/cor/chassi/combustível sozinho ("menos digitação"); se a consulta não
  // estiver configurada ou não achar nada, cria só com a placa mesmo assim
  // (fail-soft — nunca trava a criação por causa da consulta externa).
  async function criarVeiculoNovo(texto: string) {
    if (!clienteId) {
      setErroCriarVeiculo('Escolha ou crie o cliente primeiro — todo carro precisa de dono.');
      return;
    }
    const placa = normalizarPlaca(texto);
    if (placa.length < 7) {
      setErroCriarVeiculo('Placa inválida (confira os 7 caracteres).');
      return;
    }
    setErroCriarVeiculo(null);
    const donoNome = clientes.find((c) => c.id === clienteId)?.nome ?? null;
    const externa = await buscarPlacaExterna(placa);
    const dados = externa.status === 'success' ? externa.data : null;
    if (DEMO) {
      const v: VeiculoComCliente = {
        id: crypto.randomUUID(),
        cliente_id: clienteId,
        placa,
        marca: dados?.marca ?? null,
        modelo: dados?.modelo ?? null,
        ano_modelo: dados?.ano_modelo ?? null,
        combustivel: dados?.combustivel ?? null,
        cor: dados?.cor ?? null,
        chassi: dados?.chassi ?? null,
        renavam: null,
        fipe_codigo: null,
        fipe_valor: dados?.fipe_valor ?? null,
        criado_em: new Date().toISOString(),
        cliente: donoNome ? { nome: donoNome } : null,
      };
      setVeiculos((xs) => [v, ...xs]);
      setVeiculoId(v.id);
      return;
    }
    const r = await criarVeiculo({
      placa,
      cliente_id: clienteId,
      marca: dados?.marca ?? null,
      modelo: dados?.modelo ?? null,
      ano_modelo: dados?.ano_modelo ?? null,
      combustivel: dados?.combustivel ?? null,
      cor: dados?.cor ?? null,
      chassi: dados?.chassi ?? null,
      fipe_valor: dados?.fipe_valor ?? null,
    });
    if (r.status === 'success') {
      const v: VeiculoComCliente = { ...r.data, cliente: donoNome ? { nome: donoNome } : null };
      setVeiculos((xs) => [v, ...xs]);
      setVeiculoId(v.id);
    } else {
      setErroCriarVeiculo(r.status === 'error' ? r.message : 'Não foi possível criar o veículo.');
    }
  }

  if (estado === 'carregando') {
    return <PainelSkeleton maxWidth="max-w-5xl" />;
  }

  // Listas de clientes/veículos traduzidas pro formato do BuscaOuCria: `busca`
  // reúne os campos onde o texto digitado é procurado (nome+documento;
  // placa+modelo), e `sub` é a linha de apoio menor mostrada na lista e no chip.
  const itensCliente: ItemBuscaOuCria[] = clientes.map((c) => ({
    id: c.id,
    label: c.nome,
    sub: c.documento ?? undefined,
    busca: [c.nome, c.documento ?? ''],
  }));
  const itensVeiculo: ItemBuscaOuCria[] = veiculos.map((v) => ({
    id: v.id,
    label: v.placa,
    sub: v.modelo ?? undefined,
    busca: [v.placa, v.modelo ?? ''],
  }));

  return (
    <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">
      <PageHeader
        overline="Eita Gestão · Orçamento"
        titulo="Novo orçamento"
        descricao="Monte itens, acompanhe a margem em tempo real e aprove a proposta."
        acao={
          <Link
            href="/painel"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-control border border-border px-3 py-2 text-small text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
          >
            <ArrowLeft size={16} weight="bold" aria-hidden />
            Painel
          </Link>
        }
      />

      <form onSubmit={salvar}>
        <div className="grid gap-6 lg:grid-cols-12">
          {/* ESQUERDA — montagem */}
          <div className="space-y-5 lg:col-span-7">
            <section className="rounded-card border border-border bg-surface p-5 shadow-sm">
              <p className="mb-3 text-overline uppercase tracking-[0.12em] text-fg-subtle">Cliente &amp; veículo</p>
              <div className="flex flex-col gap-4 sm:flex-row">
                {/* Cliente — um campo só: digita, acha na lista ou cria na hora. */}
                <div className="flex-1">
                  <BuscaOuCria
                    itens={itensCliente}
                    selecionadoId={clienteId}
                    onSelecionar={(id) => { setClienteId(id); setErroCriarCliente(null); }}
                    onCriar={criarClienteNovo}
                    placeholder="Nome do cliente…"
                    rotuloCriar={(texto) => `Criar cliente "${texto}"`}
                    ariaLabel="Cliente"
                  />
                  {erroCriarCliente && <p role="alert" className="mt-2 text-caption text-danger">{erroCriarCliente}</p>}
                </div>

                {/* Veículo — mesma lógica. Sem cliente escolhido, o próprio campo
                    orienta a escolher/criar o cliente primeiro (todo carro nasce
                    com dono) em vez de deixar criar solto. */}
                <div className="flex-1">
                  <BuscaOuCria
                    itens={itensVeiculo}
                    selecionadoId={veiculoId}
                    onSelecionar={(id) => { setVeiculoId(id); setErroCriarVeiculo(null); }}
                    onCriar={criarVeiculoNovo}
                    placeholder="Placa do veículo…"
                    rotuloCriar={(texto) => `Cadastrar placa ${texto}`}
                    ariaLabel="Veículo"
                    avisoVazioCriar={clienteId ? undefined : 'Escolha ou crie o cliente antes de cadastrar um veículo novo.'}
                  />
                  {erroCriarVeiculo && <p role="alert" className="mt-2 text-caption text-danger">{erroCriarVeiculo}</p>}
                </div>
              </div>
            </section>

            <section className="rounded-card border border-border bg-surface p-5 shadow-sm">
              <p className="mb-3 text-overline uppercase tracking-[0.12em] text-fg-subtle">Itens · peça, mão de obra, insumo</p>
              <div className="space-y-2">
                <div className="hidden grid-cols-12 gap-2 px-1 text-overline uppercase tracking-wide text-fg-subtle sm:grid">
                  <span className="col-span-3">Tipo</span>
                  <span className="col-span-4">Descrição</span>
                  <span className="col-span-1 text-right">Qtd</span>
                  <span className="col-span-2 text-right">Custo un.</span>
                  <span className="col-span-2 text-right">Venda un.</span>
                </div>
                {itens.map((l, i) => {
                  // Integração Eita Peças v0 (espec integracao-pecas-espec-v0-v2):
                  // item tipo Peça com descrição → deep-link de busca no
                  // marketplace. O orçamentista compara nova original × nova
                  // paralela × usada de desmanche e volta com o custo real.
                  const linkPecas = l.tipo === 'peca' ? montarLinkBuscaPecas(l.descricao) : null;
                  return (
                    <div key={i}>
                      <div className="grid grid-cols-2 gap-2 sm:grid-cols-12">
                        <select value={l.tipo} onChange={(e) => setLinha(i, { tipo: e.target.value as TipoItem })} className={`${inp} col-span-2 sm:col-span-3`} aria-label="Tipo do item">
                          {TIPOS_ITEM.map((t) => (
                            <option key={t.id} value={t.id}>{t.nome}</option>
                          ))}
                        </select>
                        <input value={l.descricao} onChange={(e) => setLinha(i, { descricao: e.target.value })} placeholder="Descrição" className={`${inp} col-span-2 sm:col-span-4`} aria-label="Descrição" />
                        <input type="number" min="0" step="0.5" value={l.quantidade} onChange={(e) => setLinha(i, { quantidade: Number(e.target.value) || 0 })} className={`${inp} text-right font-numeric sm:col-span-1`} aria-label="Quantidade" />
                        <input type="number" min="0" step="0.01" value={l.custo_unitario} onChange={(e) => setLinha(i, { custo_unitario: Number(e.target.value) || 0 })} className={`${inp} text-right font-numeric sm:col-span-2`} aria-label="Custo unitário" />
                        <input type="number" min="0" step="0.01" value={l.venda_unitaria} onChange={(e) => setLinha(i, { venda_unitaria: Number(e.target.value) || 0 })} className={`${inp} text-right font-numeric sm:col-span-2`} aria-label="Venda unitária" />
                      </div>
                      {linkPecas && (
                        <div className="mt-1 flex justify-end">
                          <a
                            href={linkPecas}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex min-h-8 items-center gap-1.5 rounded-control px-2 py-1 text-caption font-medium text-primary transition-colors hover:bg-surface-sunken"
                          >
                            <Storefront size={14} weight="fill" aria-hidden />
                            Buscar no Eita Peças
                          </a>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="mt-3 flex items-center justify-between">
                <button type="button" onClick={addLinha} className="inline-flex items-center gap-1.5 rounded-control px-2 py-1.5 text-small font-medium text-primary transition-colors hover:bg-surface-sunken">
                  <Plus size={16} weight="bold" aria-hidden />
                  Adicionar item
                </button>
                {itens.length > 1 && (
                  <button type="button" onClick={() => removeLinha(itens.length - 1)} className="inline-flex items-center gap-1.5 rounded-control px-2 py-1.5 text-small text-fg-subtle transition-colors hover:text-danger">
                    <Trash size={16} aria-hidden />
                    Remover último
                  </button>
                )}
              </div>
            </section>

            <section className="flex items-center justify-between rounded-card border border-border bg-surface p-5 shadow-sm">
              <label htmlFor="desconto" className="text-small text-fg-muted">Desconto (R$)</label>
              <input id="desconto" type="number" min="0" step="0.01" value={desconto} onChange={(e) => setDesconto(Number(e.target.value) || 0)} className="min-h-11 w-36 rounded-control border border-border bg-surface px-3 py-2 text-right font-numeric text-small text-fg outline-none transition-colors focus:border-primary" />
            </section>
          </div>

          {/* DIREITA — Painel de Lucro (sticky) */}
          <aside className="lg:col-span-5">
            <div className="rounded-panel border border-border bg-surface-raised p-6 shadow-lg lg:sticky lg:top-6">
              <p className="text-overline uppercase tracking-[0.12em] text-fg-subtle">Lucro do orçamento</p>

              {/* INSTRUMENTO-HERÓI: o manômetro de lucro ao vivo — a assinatura
                  GDelta em escala dominante. O arco lê a MARGEM, o piso da oficina
                  é o "redline", e o semáforo é a luz focal. O lucro (R$) vem logo
                  abaixo, em escala herói. */}
              <div className="mt-2">
                <MedidorLucro
                  margemPct={totais.margemPct}
                  traco={sem.traco}
                  metaPct={piso.pisoPct}
                  metaLabel="piso"
                  aceso={margemSem.tone === 'success'}
                  ariaLabel={`Margem ${totais.margemPct.toFixed(1)}%, ${sem.label}. Piso da oficina ${piso.pisoPct}%.`}
                >
                  <span className={`font-numeric text-metric leading-none tabular-nums ${sem.text}`}>
                    {margemAnim.toFixed(1)}%
                  </span>
                  <span
                    ref={semChipRef}
                    className={`gd-pulse mt-1.5 inline-flex items-center gap-1.5 rounded-pill px-2.5 py-0.5 text-caption font-semibold ${sem.chip}`}
                  >
                    <sem.Icon size={14} weight="fill" aria-hidden /> {sem.label}
                  </span>
                </MedidorLucro>
              </div>

              <p className={`mt-1 text-center font-numeric text-metric-lg leading-none tabular-nums ${sem.text}`}>
                {fmt(lucroAnim)}
              </p>
              <p className="mt-2 text-center text-caption leading-relaxed text-fg-subtle">{fraseLucro}</p>

              {/* Semáforo de PISO de margem — "pare de vender no prejuízo".
                  Abaixo do piso: realce de perigo (tokens danger) + ícone + texto.
                  No piso ou acima: estado tranquilo (success), discreto. Não é só
                  cor: ícone e texto carregam o significado (acessível). */}
              {piso.abaixo ? (
                <p
                  role="alert"
                  className="mt-3 flex items-center gap-2 rounded-control border border-danger/40 bg-danger-tint px-3 py-2 text-caption font-medium text-danger"
                >
                  <WarningCircle size={16} weight="fill" aria-hidden className="shrink-0" />
                  {piso.rotulo}
                </p>
              ) : (
                <p className="mt-3 flex items-center gap-2 rounded-control border border-border bg-surface-sunken px-3 py-2 text-caption text-success">
                  <ShieldCheck size={16} weight="fill" aria-hidden className="shrink-0" />
                  {piso.rotulo}
                </p>
              )}

              <div className="mt-3 rounded-control border border-border bg-surface-sunken p-3">
                <div className="flex flex-wrap items-end gap-2">
                  <label htmlFor="margem-minima" className="min-w-0 flex-1 text-caption text-fg-muted">
                    Piso mínimo da oficina
                    <span className="mt-1 flex min-h-11 items-center rounded-control border border-border bg-surface px-3 focus-within:border-primary">
                      <input
                        id="margem-minima"
                        type="number"
                        min="0"
                        max="100"
                        step="1"
                        value={margemMinimaRascunho}
                        onChange={(e) => setMargemMinimaRascunho(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                        className="min-w-0 flex-1 bg-transparent text-right font-numeric text-small text-fg outline-none"
                      />
                      <span className="ml-1 text-small text-fg-subtle">%</span>
                    </span>
                  </label>
                  <button
                    type="button"
                    onClick={salvarPisoMargem}
                    disabled={salvandoPiso || margemMinimaRascunho === margemMinimaPct}
                    className="min-h-11 rounded-control border border-border px-3 text-caption font-semibold text-primary transition-[border-color,background-color] hover:border-primary/40 hover:bg-primary/10 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {salvandoPiso ? 'Salvando…' : 'Salvar piso'}
                  </button>
                </div>
                {avisoPiso && (
                  <p
                    role={avisoPiso.tom === 'erro' ? 'alert' : 'status'}
                    className={`mt-2 text-caption ${avisoPiso.tom === 'erro' ? 'text-danger' : 'text-success'}`}
                  >
                    {avisoPiso.texto}
                  </p>
                )}
              </div>

              <dl className="mt-6 space-y-2.5 border-t border-border pt-4 text-small">
                <div className="flex items-center justify-between">
                  <dt className="text-fg-muted">Venda</dt>
                  <dd className="font-numeric text-fg">{fmt(totais.totalVenda)}</dd>
                </div>
                <div className="flex items-center justify-between">
                  <dt className="text-fg-muted">Custo</dt>
                  <dd className="font-numeric text-fg">{fmt(totais.totalCusto)}</dd>
                </div>
              </dl>

              {formErro && <p className="mt-4 text-small text-danger">{formErro}</p>}

              <button
                type="submit"
                disabled={salvando}
                className="mt-5 min-h-11 w-full rounded-control bg-primary text-small font-semibold text-on-primary shadow-sm transition-[background-color,box-shadow,transform] duration-150 ease-default hover:bg-primary-hover hover:shadow-md active:scale-[0.99] disabled:opacity-60 disabled:active:scale-100"
              >
                {salvando ? 'Salvando…' : 'Salvar orçamento'}
              </button>
            </div>
          </aside>
        </div>
      </form>

      <section className="mt-10">
        <h2 className="mb-3 font-display text-h3 text-fg">Orçamentos recentes</h2>
        {erro && <p className="mb-3 text-small text-danger">{erro}</p>}
        {statusErro && (
          <p role="alert" className="mb-3 flex items-center gap-2 text-small text-danger">
            <Warning size={16} weight="fill" aria-hidden className="shrink-0" />
            {statusErro}
          </p>
        )}
        {/* Decisão do CLIENTE pelo link (detectada pelo refetch periódico/foco). */}
        {avisoCliente && (
          <div
            role="status"
            className={`mb-3 flex flex-wrap items-center gap-2 rounded-control border px-3 py-2.5 text-small ${
              avisoCliente.tom === 'sucesso'
                ? 'border-success/40 bg-success-tint text-fg'
                : 'border-border bg-surface-sunken text-fg-muted'
            }`}
          >
            {avisoCliente.tom === 'sucesso' ? (
              <CheckCircle size={16} weight="fill" aria-hidden className="shrink-0 text-success" />
            ) : (
              <XCircle size={16} weight="fill" aria-hidden className="shrink-0 text-fg-subtle" />
            )}
            <span>{avisoCliente.texto}</span>
            <button
              type="button"
              onClick={() => setAvisoCliente(null)}
              className="ml-auto inline-flex min-h-8 items-center rounded-control border border-border px-2.5 py-1 text-caption font-medium text-fg-muted transition-colors hover:border-border-strong hover:text-fg"
            >
              Fechar
            </button>
          </div>
        )}
        {orcamentos.length === 0 ? (
          !erro && (
            <EmptyState
              icon={Receipt}
              titulo="Nenhum orçamento ainda"
              descricao="Monte o primeiro orçamento no formulário acima para acompanhar a margem."
            />
          )
        ) : (
          <ul className="space-y-2">
            {orcamentos.map((o) => {
              // Venda NUNCA negativa na exibição: desconto maior que os itens
              // clampa em zero — a MESMA regra do cálculo ao vivo
              // (calcularTotais), que já fazia Math.max(0, bruto - desconto).
              // Sem o clamp a lista imprimia "-R$ …" (checkup 2026-07-21).
              const venda = Math.max(0, o.itens.reduce((a, x) => a + Number(x.total_venda), 0) - Number(o.desconto));
              const margem = o.itens.reduce((a, x) => a + Number(x.margem), 0) - Number(o.desconto);
              const pct = venda > 0 ? (margem / venda) * 100 : 0;
              // Semáforo de margem da linha: rótulo + tom da fonte única (statusMargem)
              // num StatusChip (ícone+label) — a cor nunca é o único portador.
              // O corte é o piso SALVO da oficina (margemMinimaPct), não o
              // rascunho em edição: a lista reflete a política vigente.
              const m = statusMargem(pct, margemMinimaPct);
              const aprovado = o.status === 'aprovado';
              // Estado da confirmação em 2 cliques desta linha (por ação).
              const confirmandoAprovar = confirmandoDecisao?.id === o.id && confirmandoDecisao.acao === 'aprovar';
              const confirmandoRecusar = confirmandoDecisao?.id === o.id && confirmandoDecisao.acao === 'recusar';
              const statusOrc = statusOrcamento(o.status);
              const os = osPorOrcamento[o.id];
              const shareToken = shareTokens[o.id];
              // Telefone vem da fonte da verdade (cadastro do cliente já carregado),
              // sem redigitar: cruzamos o cliente_id da linha com a lista de clientes.
              const clienteDaLinha = o.cliente_id ? clientes.find((c) => c.id === o.cliente_id) : undefined;
              return (
                <li key={o.id} className="rounded-card border border-border bg-surface p-4 shadow-xs transition-[border-color,box-shadow] duration-150 ease-default hover:border-border-strong hover:shadow-sm">
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-fg">
                        {o.cliente?.nome ?? 'Sem cliente'}
                        {o.veiculo?.placa ? ` · ${o.veiculo.placa}` : ''}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-2 text-caption text-fg-subtle">
                        <StatusChip tone={statusOrc.tone}>{statusOrc.label}</StatusChip>
                        <span aria-hidden>·</span>
                        <span>{o.itens.length} item(ns)</span>
                        <span aria-hidden>·</span>
                        <span>{new Date(o.criado_em).toLocaleDateString('pt-BR')}</span>
                        {/* Chip "OS-47 · aberta" — só quando aprovado e a OS comercial existe. */}
                        {aprovado && os && (
                          <StatusChip tone={statusOs(os.status).tone} icon={ClipboardText}>
                            OS-{os.numero} · {statusOs(os.status).label}
                          </StatusChip>
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <div className="text-right">
                        <p className="font-numeric text-body-lg text-fg">{fmt(venda)}</p>
                        <div className="mt-0.5 flex items-center justify-end gap-1.5">
                          <span className="font-numeric text-caption text-fg-muted">margem {pct.toFixed(1)}%</span>
                          <StatusChip tone={m.tone}>{m.label}</StatusChip>
                        </div>
                      </div>
                      {/* Aprovar transforma a proposta em contrato (cria a OS comercial);
                          Recusar encerra a proposta sem virar contrato (decisão 6). */}
                      {!aprovado && o.status !== 'recusado' && (
                        <>
                          {/* Confirmação em 2 cliques (padrão do "Gerar novo
                              link"): 1º clique arma no próprio botão, 2º executa. */}
                          <button
                            type="button"
                            onClick={() => decidir(o.id, 'recusar')}
                            disabled={aprovandoId === o.id}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 py-2 text-small font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                              confirmandoRecusar
                                ? 'border-danger text-danger hover:border-danger hover:text-danger'
                                : 'border-border text-fg-muted hover:border-danger hover:text-danger'
                            }`}
                          >
                            <XCircle size={16} weight="bold" aria-hidden />
                            {confirmandoRecusar ? 'Confirmar? Encerra a proposta' : 'Recusar'}
                          </button>
                          <button
                            type="button"
                            onClick={() => decidir(o.id, 'aprovar')}
                            disabled={aprovandoId === o.id}
                            className={`inline-flex min-h-11 items-center gap-1.5 rounded-control border px-3 py-2 text-small font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-60 ${
                              confirmandoAprovar
                                ? 'border-warning text-warning hover:border-warning hover:text-warning'
                                : 'border-border text-fg-muted hover:border-primary hover:text-primary'
                            }`}
                          >
                            <CheckCircle size={16} weight="bold" aria-hidden />
                            {aprovandoId === o.id
                              ? 'Aprovando…'
                              : confirmandoAprovar
                                ? 'Confirmar? Aprovado vira contrato'
                                : 'Aprovar'}
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Orçamento aprovado é contrato: edição de itens travada. */}
                  {aprovado && (
                    <p className="mt-3 flex items-center gap-2 rounded-control border border-border bg-surface-sunken px-3 py-2 text-caption text-fg-muted">
                      <LockKey size={14} weight="fill" aria-hidden className="shrink-0 text-fg-subtle" />
                      Orçamento aprovado é contrato — crie nova versão para editar.
                    </p>
                  )}

                  {/* Enviar pro cliente (WhatsApp) + ver como o cliente vê. A visão
                      do DONO acima continua com margem; o link só carrega o token,
                      e a proposta pública (rota /orcamento/[token]) é cliente-safe. */}
                  {o.status !== 'recusado' && (
                    <div className="mt-3 border-t border-border pt-3">
                      <EnviarWhatsApp
                        orcamentoId={o.id}
                        status={o.status}
                        shareToken={shareToken}
                        telefoneCliente={clienteDaLinha?.telefone ?? null}
                        clienteNome={o.cliente?.nome ?? clienteDaLinha?.nome ?? null}
                        oficinaNome={oficinaNome}
                        onEnviado={() => {
                          // Reflete a promoção rascunho→enviado sem refetch e
                          // atualiza a linha de base do aviso (não é decisão).
                          setOrcamentos((prev) =>
                            prev.map((x) => (x.id === o.id ? { ...x, status: 'enviado' as const } : x))
                          );
                          if (prevStatusRef.current) prevStatusRef.current[o.id] = 'enviado';
                        }}
                        onNovoLink={(novoToken) =>
                          setShareTokens((prev) => ({ ...prev, [o.id]: novoToken }))
                        }
                      />
                    </div>
                  )}

                  {/* Gerar OS (sem redigitar): só para aprovado e enquanto não há
                      OS vinculada. A RPC materializa a OS; em sucesso navega para
                      /painel/os. Fail-soft: aviso honesto se a 0020 não foi aplicada. */}
                  {aprovado && !os && (
                    <div className="mt-3 flex flex-col gap-2">
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => gerarOs(o.id)}
                          disabled={gerandoId === o.id}
                          className="inline-flex min-h-11 items-center gap-1.5 rounded-control bg-primary px-4 py-2 text-small font-semibold text-on-primary shadow-sm transition-[background-color,box-shadow,transform] duration-150 ease-default hover:bg-primary-hover hover:shadow-md active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 disabled:active:scale-100"
                        >
                          <ClipboardText size={16} weight="bold" aria-hidden />
                          {gerandoId === o.id ? 'Gerando OS…' : 'Gerar OS'}
                        </button>
                      </div>
                      {avisoGerarOs[o.id] && (
                        avisoGerarOs[o.id].tom === 'erro' ? (
                          <p
                            role="alert"
                            className="flex items-center gap-2 rounded-control border border-danger/30 bg-danger-tint px-3 py-2 text-caption text-danger"
                          >
                            <WarningCircle size={15} weight="fill" aria-hidden className="shrink-0" />
                            {avisoGerarOs[o.id].texto}
                          </p>
                        ) : (
                          <p className="flex items-center gap-2 rounded-control border border-border bg-surface-sunken px-3 py-2 text-caption text-fg-muted">
                            <Warning size={15} weight="fill" aria-hidden className="shrink-0 text-fg-subtle" />
                            {avisoGerarOs[o.id].texto}
                          </p>
                        )
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </main>
  );
}
