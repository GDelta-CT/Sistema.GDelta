/**
 * Camada de dados de CONTAS A RECEBER (recebíveis) — o lado das ENTRADAS do
 * financeiro (par do módulo Fornecedores/contas a pagar).
 *
 * O QUE FAZ: lê a tabela `contas_a_receber` (migration 0019) com o nome do
 * cliente resolvido via select aninhado, deriva o resumo da tela (total em
 * aberto, total vencido — comparando vencimento com hoje, mesmo padrão de
 * ./fornecedores.ts) e expõe as escritas do módulo: recebível manual (avulso),
 * recebível gerado de uma OS entregue, baixa ("marcar como recebida") e
 * reabertura.
 *
 * LEITURA HONESTA (padrão ./fluxo.ts:149-198): a listagem distingue três
 * cenários de lista vazia — `fonteAusente` (0019 não aplicada → "aguardando
 * dados"), `erroTransitorio` (timeout/rede/token → "tente de novo") e o vazio
 * REAL (tabela existe, sem títulos). A tela nunca afirma "nada a receber"
 * quando na verdade a leitura falhou.
 *
 * ESCRITAS (padrão ./despesas.ts / ./clientes.ts): FetchState + withTimeout +
 * traduzirErro. O `oficina_id` NUNCA é enviado — o trigger
 * set_oficina_id_from_jwt carimba a oficina do JWT (sem digitação dupla); a
 * RLS isola por oficina.
 *
 * Contrato da tabela (migration 20260601001900_financeiro_gestao.sql:259-278):
 *   contas_a_receber(id, oficina_id, origem 'os'|'nota'|'avulso',
 *     os_comercial_id?, nota_fiscal_id?, cliente_id?, descricao varchar(200),
 *     valor numeric >= 0, vencimento date, status 'aberto'|'recebido',
 *     recebido_em date, observacoes, criado_em, atualizado_em).
 *   CHECK chk_car_recebido_em: 'recebido' EXIGE recebido_em; 'aberto' exige
 *   recebido_em nulo — as escritas daqui sempre mandam o par coerente.
 *   Valores numéricos podem vir como string do PostgREST → sempre `Number()`.
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';
import { traduzirErro, type FetchState } from './clientes';
import type { ChipTone } from '@/lib/status';

/* ───────────────────────────── Tipos do domínio ──────────────────────────── */

/** Origem do título — espelha o CHECK da tabela. */
export type OrigemRecebivel = 'os' | 'nota' | 'avulso';

/** Status persistido do título — espelha o CHECK da tabela. */
export type StatusContaReceber = 'aberto' | 'recebido';

/**
 * Status EXIBIDO — deriva do persistido + do vencimento: um título 'aberto'
 * com vencimento no passado é apresentado como 'vencida' (não muda o dado, só
 * a leitura). 'recebido' permanece 'recebida'.
 */
export type StatusExibicaoRecebivel = 'aberta' | 'vencida' | 'recebida';

/** Rótulo PT-BR fixo por origem (apresentação consistente na tela). */
export const ROTULO_ORIGEM: Record<OrigemRecebivel, string> = {
  os: 'OS',
  nota: 'Nota fiscal',
  avulso: 'Avulso',
};

/** Rótulo + tom do chip por status de exibição (fonte única daqui). */
export const STATUS_RECEBIVEL_APPEARANCE: Record<
  StatusExibicaoRecebivel,
  { label: string; tone: ChipTone }
> = {
  aberta: { label: 'Em aberto', tone: 'primary' },
  vencida: { label: 'Vencida', tone: 'danger' },
  recebida: { label: 'Recebida', tone: 'success' },
};

/** Título a receber, com o nome do cliente resolvido via select aninhado. */
export type ContaReceber = {
  id: string;
  origem: OrigemRecebivel;
  os_comercial_id: string | null;
  cliente_id: string | null;
  descricao: string;
  valor: number;
  vencimento: string; // ISO date (YYYY-MM-DD)
  status: StatusContaReceber;
  recebido_em: string | null;
  cliente: { nome: string } | null;
};

/** Título enriquecido para a tela: status de exibição resolvido + flag. */
export type ContaReceberEnriquecida = ContaReceber & {
  statusExibicao: StatusExibicaoRecebivel;
  /** `true` quando 'aberto' e vencimento < hoje (entra no total vencido). */
  vencida: boolean;
};

/** Resumo do módulo: o que tem para entrar, e o que já passou do prazo. */
export type ResumoRecebiveis = {
  /** Soma dos títulos em aberto (inclui os vencidos). */
  totalAberto: number;
  /** Soma dos títulos vencidos (aberto e vencimento < hoje). */
  totalVencido: number;
  qtdAberta: number;
  qtdVencida: number;
  /** Quantidade total de títulos lidos (qualquer status). */
  qtdTotal: number;
};

/**
 * Pacote completo da listagem — leitura HONESTA (padrão ./fluxo.ts):
 *  - `fonteAusente`: a tabela não existe (0019 não aplicada) → "aguardando dados".
 *  - `erroTransitorio`: timeout/rede/token → "tente de novo" (NUNCA "nada a
 *    receber": lista zerada por falha não é caixa real).
 *  - ambos `false` com lista vazia: vazio REAL (tabela existe, sem títulos).
 */
export type PainelRecebiveis = {
  /** Títulos: abertos primeiro (vencimento mais próximo no topo), depois recebidos. */
  contas: ContaReceberEnriquecida[];
  resumo: ResumoRecebiveis;
  fonteAusente: boolean;
  erroTransitorio: boolean;
};

/* ───────────────────────────── Acesso a dados ────────────────────────────── */

const TIMEOUT_MS = 8000;

function withTimeout<T>(promise: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(
      () => reject(new Error('Conexão demorou demais. Verifique a internet.')),
      ms
    );
    Promise.resolve(promise).then(
      (v) => {
        clearTimeout(timer);
        resolve(v);
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      }
    );
  });
}

type QueryResult<T> = { data: T | null; error: { message: string } | null };

/** Linha crua da tabela (valor pode vir como string do PostgREST). */
type ContaReceberRow = {
  id: string;
  origem: string;
  os_comercial_id: string | null;
  cliente_id: string | null;
  descricao: string;
  valor: number | string;
  vencimento: string;
  status: string;
  recebido_em: string | null;
  cliente: { nome: string } | null;
};

const COLS =
  'id, origem, os_comercial_id, cliente_id, descricao, valor, vencimento, status, recebido_em, cliente:clientes(nome)';

/** Código PostgREST de relação/coluna inexistente (0019 ainda não aplicada). */
function ehFonteAusente(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('does not exist') ||
    m.includes('could not find') ||
    m.includes('not exist') ||
    m.includes('schema cache') ||
    m.includes('relation') ||
    m.includes('42p01') // undefined_table
  );
}

/* ───────────────────────────── Datas ─────────────────────────────────────── */

/** Formata uma Date como ISO local `YYYY-MM-DD` (sem fuso — casa com `date`). */
function isoData(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/** Data de hoje em ISO local (para comparar com `vencimento` e carimbar baixa). */
function hojeIso(): string {
  return isoData(new Date());
}

/**
 * Vencimento padrão do recebível: hoje + `dias` (default 30). A seguradora paga
 * a 30-60 dias — 30 é o chão realista, e a tela pode ajustar.
 */
export function vencimentoPadrao(dias = 30): string {
  const d = new Date();
  d.setDate(d.getDate() + dias);
  return isoData(d);
}

/** `true` para uma data ISO YYYY-MM-DD bem formada (validação de formulário). */
function ehDataIso(s: string | null | undefined): s is string {
  return typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
}

/* ───────────────────────────── Normalização ──────────────────────────────── */

/** Número seguro (PostgREST pode devolver numérico como string). */
function num(v: number | string): number {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function normalizarOrigem(o: string): OrigemRecebivel {
  return o === 'os' || o === 'nota' ? o : 'avulso';
}

function normalizarStatus(s: string): StatusContaReceber {
  return s === 'recebido' ? 'recebido' : 'aberto';
}

/** Converte a linha crua no título tipado e saneado. */
function normalizar(row: ContaReceberRow): ContaReceber {
  return {
    id: row.id,
    origem: normalizarOrigem(row.origem),
    os_comercial_id: row.os_comercial_id,
    cliente_id: row.cliente_id,
    descricao: row.descricao,
    valor: num(row.valor),
    vencimento: row.vencimento,
    status: normalizarStatus(row.status),
    recebido_em: row.recebido_em,
    cliente: row.cliente,
  };
}

/**
 * Enriquece um título: resolve o status de exibição comparando o vencimento
 * com hoje. 'recebido' sempre vira 'recebida'; 'aberto' com vencimento
 * estritamente anterior a hoje vira 'vencida' (mesmo padrão de fornecedores.ts).
 */
function enriquecer(conta: ContaReceber, hoje: string): ContaReceberEnriquecida {
  if (conta.status === 'recebido') {
    return { ...conta, statusExibicao: 'recebida', vencida: false };
  }
  const vencida = conta.vencimento < hoje;
  return { ...conta, statusExibicao: vencida ? 'vencida' : 'aberta', vencida };
}

/* ───────────────────────────── Montagem ──────────────────────────────────── */

/** Pacote vazio reutilizável (fonte ausente / erro transitório / vazio real). */
function vazio(fonteAusente: boolean, erroTransitorio: boolean): PainelRecebiveis {
  return {
    contas: [],
    resumo: { totalAberto: 0, totalVencido: 0, qtdAberta: 0, qtdVencida: 0, qtdTotal: 0 },
    fonteAusente,
    erroTransitorio,
  };
}

/**
 * Monta o pacote da tela: enriquece (vencida × aberta × recebida), ordena por
 * vencimento (abertos primeiro — o mais urgente no topo; recebidos ao fim) e
 * soma o resumo. Pura — sem I/O.
 */
function montar(contas: ContaReceber[]): PainelRecebiveis {
  const hoje = hojeIso();
  const enriquecidas = contas.map((c) => enriquecer(c, hoje));

  enriquecidas.sort((a, b) => {
    // Abertos (incl. vencidos) antes dos recebidos; dentro do grupo, vencimento asc.
    if (a.status !== b.status) return a.status === 'aberto' ? -1 : 1;
    return a.vencimento.localeCompare(b.vencimento);
  });

  const emAberto = enriquecidas.filter((c) => c.status === 'aberto');
  const vencidas = emAberto.filter((c) => c.vencida);

  return {
    contas: enriquecidas,
    resumo: {
      totalAberto: emAberto.reduce((a, c) => a + c.valor, 0),
      totalVencido: vencidas.reduce((a, c) => a + c.valor, 0),
      qtdAberta: emAberto.length,
      qtdVencida: vencidas.length,
      qtdTotal: enriquecidas.length,
    },
    fonteAusente: false,
    erroTransitorio: false,
  };
}

/* ───────────────────────────── Leituras ──────────────────────────────────── */

/**
 * Lista os títulos a receber (com o nome do cliente via select aninhado) e o
 * resumo derivado. LEITURA HONESTA: nunca lança — distingue fonte ausente
 * (0019 não aplicada), erro transitório (tente de novo) e vazio real.
 */
export async function listarContasAReceber(): Promise<PainelRecebiveis> {
  // MODO DEMO: o dataset não tem recebíveis por título — vazio HONESTO (nada é
  // inventado aqui; o Aging demo agrega por faixa, não por título).
  if (DEMO) return vazio(false, false);
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_receber')
        .select(COLS)
        .order('vencimento', { ascending: true })
    )) as QueryResult<ContaReceberRow[]>;
    if (error) {
      if (ehFonteAusente(error.message)) return vazio(true, false);
      return vazio(false, true);
    }
    if (!data || data.length === 0) return vazio(false, false);
    return montar(data.map(normalizar));
  } catch {
    // Timeout / rede / token: falha TRANSITÓRIA — a tela pede nova tentativa,
    // jamais afirma "nada a receber".
    return vazio(false, true);
  }
}

/**
 * Indexa os recebíveis já gerados de OS (origem='os') por `os_comercial_id` —
 * a tela de OS usa o índice para ESCONDER o botão "Gerar recebível" de quem já
 * tem título. FAIL-SOFT: se a leitura falhar, devolve `null` e a tela esconde
 * o botão em silêncio (nunca oferece gerar em dobro sem saber o estado).
 */
export async function indexarRecebiveisPorOs(): Promise<Record<string, true> | null> {
  // MODO DEMO: sem recebíveis no dataset — índice vazio (o botão aparece; a
  // escrita é bloqueada com a mensagem honesta do modo demo).
  if (DEMO) return {};
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('contas_a_receber').select('os_comercial_id').eq('origem', 'os')
    )) as QueryResult<{ os_comercial_id: string | null }[]>;
    if (error) return null;
    const mapa: Record<string, true> = {};
    for (const r of data ?? []) if (r.os_comercial_id) mapa[r.os_comercial_id] = true;
    return mapa;
  } catch {
    return null;
  }
}

/* ───────────────────────────── Escritas ──────────────────────────────────── */

export type RecebivelManualInput = {
  descricao: string;
  valor: number;
  /** Vencimento YYYY-MM-DD (obrigatório — Aging/Fluxo são por vencimento). */
  vencimento: string;
  /** Cliente é OPCIONAL no avulso (venda de balcão pode não ter cadastro). */
  cliente_id?: string | null;
  observacoes?: string | null;
};

/**
 * Lança um recebível MANUAL (origem='avulso'): venda de peça no balcão, acerto
 * sem OS. O oficina_id NÃO é enviado — o trigger carimba a oficina do JWT.
 */
export async function criarRecebivelManual(
  input: RecebivelManualInput
): Promise<FetchState<ContaReceber>> {
  const descricao = input.descricao.trim();
  if (!descricao)
    return { status: 'error', message: 'Descreva o recebível (ex.: venda de peça no balcão).' };
  if (!Number.isFinite(input.valor) || input.valor <= 0)
    return { status: 'error', message: 'Informe o valor a receber.' };
  if (!ehDataIso(input.vencimento))
    return { status: 'error', message: 'Informe a data de vencimento.' };
  if (DEMO)
    return { status: 'error', message: 'Modo demonstração: dados fictícios não são salvos.' };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_receber')
        .insert({
          origem: 'avulso',
          cliente_id: input.cliente_id || null,
          descricao: descricao.slice(0, 200),
          valor: input.valor,
          vencimento: input.vencimento,
          observacoes: input.observacoes?.trim() || null,
        }) // oficina_id é preenchido pelo trigger a partir do JWT
        .select(COLS)
        .single()
    )) as QueryResult<ContaReceberRow>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao lançar o recebível.' };
    return { status: 'success', data: normalizar(data) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/**
 * Shape mínimo da OS para gerar o recebível — compatível estruturalmente com
 * `OsComercialComRefs` de ./os-comercial.ts (a tela passa a OS que já tem).
 */
export type OsParaRecebivel = {
  id: string;
  cliente_id: string | null;
  numero: number;
  os_ref: string | null;
  valor_orcamento: number;
  cliente?: { nome: string } | null;
};

/**
 * Gera o TÍTULO financeiro de uma OS entregue (origem='os'):
 *  - valor = valor aprovado da OS (snapshot `valor_orcamento`);
 *  - descricao = "OS {ref} — {cliente}" (ref = os_ref ou o número);
 *  - vencimento default hoje+30d (a seguradora paga a 30-60 dias), ajustável
 *    pelo parâmetro `vencimento`.
 * A guarda de duplicidade é da tela (indexarRecebiveisPorOs esconde o botão de
 * quem já tem título) — 1 OS pode legitimamente virar N parcelas no futuro.
 */
export async function gerarRecebivelDaOs(
  os: OsParaRecebivel,
  vencimento?: string
): Promise<FetchState<ContaReceber>> {
  const valor = num(os.valor_orcamento);
  if (valor <= 0)
    return { status: 'error', message: 'A OS não tem valor aprovado — não dá para gerar o recebível.' };
  if (DEMO)
    return { status: 'error', message: 'Modo demonstração: dados fictícios não são salvos.' };
  const ref = os.os_ref?.trim() || String(os.numero);
  const nomeCliente = os.cliente?.nome?.trim() || 'sem cliente';
  const descricao = `OS ${ref} — ${nomeCliente}`.slice(0, 200);
  const venc = ehDataIso(vencimento) ? vencimento : vencimentoPadrao();
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_receber')
        .insert({
          origem: 'os',
          os_comercial_id: os.id,
          cliente_id: os.cliente_id ?? null,
          descricao,
          valor,
          vencimento: venc,
        }) // oficina_id é preenchido pelo trigger a partir do JWT
        .select(COLS)
        .single()
    )) as QueryResult<ContaReceberRow>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'O recebível não foi gerado. Tente de novo.' };
    return { status: 'success', data: normalizar(data) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/**
 * Baixa do título: status='recebido' + recebido_em=hoje (o par que o CHECK
 * chk_car_recebido_em exige). O dinheiro entrou — sai do Aging e do Fluxo.
 */
export async function marcarComoRecebida(id: string): Promise<FetchState<ContaReceber>> {
  if (DEMO)
    return { status: 'error', message: 'Modo demonstração: dados fictícios não são salvos.' };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_receber')
        .update({ status: 'recebido', recebido_em: hojeIso() })
        .eq('id', id)
        .select(COLS)
        .single()
    )) as QueryResult<ContaReceberRow>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao marcar como recebida.' };
    return { status: 'success', data: normalizar(data) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/**
 * Desfaz a baixa (recebeu por engano): status='aberto' + recebido_em=null —
 * o título volta para o Aging e para o Fluxo de Caixa.
 */
export async function reabrir(id: string): Promise<FetchState<ContaReceber>> {
  if (DEMO)
    return { status: 'error', message: 'Modo demonstração: dados fictícios não são salvos.' };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_receber')
        .update({ status: 'aberto', recebido_em: null })
        .eq('id', id)
        .select(COLS)
        .single()
    )) as QueryResult<ContaReceberRow>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao reabrir o título.' };
    return { status: 'success', data: normalizar(data) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}
