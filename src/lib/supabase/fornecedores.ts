/**
 * Camada de dados de Fornecedores & Contas a Pagar (aba 🧾 Fornecedores da
 * Planilha-Sistema GDelta v2.0).
 *
 * O QUE FAZ: lê o cadastro de fornecedores e os títulos a pagar (com status,
 * vencimento e fornecedor), deriva o resumo do módulo (total em aberto ×
 * vencido, agrupado por fornecedor) e AGORA também ESCREVE: cadastrar
 * fornecedor, lançar título (duplicata), dar baixa ("marcar como paga") e
 * desfazer a baixa ("reabrir").
 *
 * LEITURA HONESTA (padrão ./fluxo.ts): a leitura distingue três zeros
 * diferentes — `fonteAusente` (tabelas da migration 0019 ainda não criadas →
 * "aguardando dados"), `erroTransitorio` (timeout/rede/token → a tela oferece
 * "tentar de novo", JAMAIS afirma "tudo pago") e o vazio REAL (tabelas existem,
 * sem lançamentos). Nada aqui lança: todo erro degrada para um estado tipado.
 *
 * ESCRITA (padrão ./clientes.ts e ./despesas.ts): FetchState + withTimeout +
 * traduzirErro. O `oficina_id` NUNCA é enviado — o trigger
 * set_oficina_id_from_jwt carimba a oficina do JWT (sem digitação dupla) e a
 * RLS isola por oficina. Em DEMO, escrita devolve erro honesto (nada é salvo).
 *
 * Pontos de contrato (ver migration 20260601001900_financeiro_gestao.sql):
 *  - fornecedores(id, nome varchar(160) NOT NULL, documento, categoria, email,
 *    telefone, observacoes, ativo): nome ÚNICO por oficina (uq_fornecedores_
 *    oficina_nome) — duplicado vira erro traduzido.
 *  - contas_a_pagar(id, fornecedor_id FK opcional, descricao NOT NULL,
 *    categoria, valor >= 0, vencimento date NOT NULL, status 'aberto'|'pago',
 *    pago_em, observacoes). CHECK chk_cap_pago_em amarra o par: 'aberto' exige
 *    pago_em NULL; 'pago' exige pago_em preenchido — as escritas daqui sempre
 *    mandam o par completo para nunca violar a constraint.
 *  - `categoria` é texto livre (varchar(60), SEM check) nas duas tabelas — as
 *    sugestões rápidas exportadas aqui são só atalho de digitação.
 *  - `valor` pode vir como string do PostgREST → sempre `Number(...)`.
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';
import { traduzirErro, type FetchState } from './clientes';
import type { ChipTone } from '@/lib/status';

/* ───────────────────────────── Tipos do domínio ──────────────────────────── */

/** Status persistido do título a pagar (espelha o CHECK da tabela). */
export type StatusContaPagar = 'aberto' | 'pago';

/**
 * Status EXIBIDO de um título — deriva do persistido + do vencimento: um título
 * 'aberto' com vencimento no passado é apresentado como 'vencida' (não muda o
 * dado, só a leitura). 'pago' permanece 'pago'.
 */
export type StatusExibicaoConta = 'aberta' | 'vencida' | 'paga';

/** Fornecedor (cadastro) — campos da tabela `fornecedores` usados pela tela. */
export type Fornecedor = {
  id: string;
  nome: string;
  categoria: string | null;
  email: string | null;
  telefone: string | null;
  ativo: boolean;
};

/** Título a pagar (linha de `contas_a_pagar`) usado pela tela. */
export type ContaPagar = {
  id: string;
  fornecedor_id: string | null;
  descricao: string;
  categoria: string | null;
  valor: number;
  vencimento: string; // data ISO (YYYY-MM-DD)
  status: StatusContaPagar;
  pago_em: string | null;
};

/** Título já enriquecido para a tela: status de exibição resolvido + flag. */
export type ContaPagarEnriquecida = ContaPagar & {
  /** Status de exibição (aberta | vencida | paga), derivado de status + vencimento. */
  statusExibicao: StatusExibicaoConta;
  /** `true` quando 'aberto' e vencimento < hoje (entra no total vencido). */
  vencida: boolean;
};

/** Grupo de títulos sob um fornecedor (ou "Sem fornecedor" quando FK nula). */
export type GrupoFornecedor = {
  /** id do fornecedor, ou `null` para o grupo "Sem fornecedor". */
  fornecedorId: string | null;
  /** Nome do fornecedor (resolvido do cadastro) ou rótulo padrão. */
  nome: string;
  /** Categoria do fornecedor (do cadastro), quando houver. */
  categoria: string | null;
  /** Títulos do fornecedor, já enriquecidos (ordenados por vencimento asc). */
  contas: ContaPagarEnriquecida[];
  /** Total a pagar EM ABERTO deste fornecedor (aberta + vencida). */
  totalAberto: number;
  /** Total VENCIDO deste fornecedor (subconjunto do aberto). */
  totalVencido: number;
};

/** Resumo do módulo: o que a oficina deve, e o que já está vencido. */
export type ResumoContasPagar = {
  /** Soma dos títulos em aberto (status 'aberto'), inclui os vencidos. */
  totalAberto: number;
  /** Soma dos títulos vencidos (aberto e vencimento < hoje). */
  totalVencido: number;
  /** Quantidade de títulos em aberto. */
  qtdAberta: number;
  /** Quantidade de títulos vencidos. */
  qtdVencida: number;
  /** Quantidade total de títulos lidos (qualquer status). */
  qtdTotal: number;
};

/** Pacote de dados do módulo Fornecedores (o "miolo" da tela). */
export type FornecedoresContasPagar = {
  fornecedores: Fornecedor[];
  contas: ContaPagarEnriquecida[];
  /** Títulos agrupados por fornecedor (ordenados por total em aberto desc). */
  grupos: GrupoFornecedor[];
  resumo: ResumoContasPagar;
  /** `true` quando NÃO há nenhum dado (sem fornecedores e sem contas). */
  aguardandoDados: boolean;
};

/**
 * Pacote COMPLETO da tela: dados + o diagnóstico honesto da leitura (padrão
 * ./fluxo.ts). Três zeros distintos:
 *  - `fonteAusente`: tabelas da 0019 não existem → "aguardando dados".
 *  - `erroTransitorio`: timeout/rede/token → a tela oferece "tentar de novo"
 *    (NUNCA "tudo pago": o zero de erro não é zero real).
 *  - ambos `false` + listas vazias: vazio REAL (existe, sem lançamentos).
 */
export type CargaFornecedores = FornecedoresContasPagar & {
  fonteAusente: boolean;
  erroTransitorio: boolean;
};

/* ─────────────────────── Apresentação do status (chip) ────────────────────── */

/** Rótulo PT-BR + tom do chip por status de exibição (fonte única daqui). */
export const STATUS_CONTA_APPEARANCE: Record<
  StatusExibicaoConta,
  { label: string; tone: ChipTone }
> = {
  aberta: { label: 'Em aberto', tone: 'primary' },
  vencida: { label: 'Vencida', tone: 'danger' },
  paga: { label: 'Paga', tone: 'success' },
};

/**
 * Sugestões de categoria (atalho de digitação — a coluna é texto LIVRE, sem
 * CHECK; ver comentários da 0019: "pecas, tinta, servicos, utilidades").
 */
export const CATEGORIAS_SUGERIDAS = ['Peças', 'Tintas', 'Insumos', 'Serviços', 'Utilidades'];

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

const COLS_FORNECEDORES = 'id, nome, categoria, email, telefone, ativo';
const COLS_CONTAS_PAGAR =
  'id, fornecedor_id, descricao, categoria, valor, vencimento, status, pago_em';

/** Código/texto PostgREST de relação inexistente (objeto ainda não criado). */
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

/** Resultado de uma leitura honesta: linhas + diagnóstico do zero. */
type Leitura<T> = { rows: T[]; fonteAusente: boolean; erroTransitorio: boolean };

/**
 * Lê uma tabela distinguindo fonte ausente × erro transitório × vazio real
 * (padrão ./fluxo.ts). Fail-soft: nunca lança.
 */
async function lerTabela<T>(tabela: string, cols: string): Promise<Leitura<T>> {
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from(tabela).select(cols)
    )) as QueryResult<T[]>;
    if (error) {
      // Só a classificação de fonte ausente usa o texto do PostgREST — o caminho
      // feliz não depende de parse. Qualquer outro erro é transitório: o zero de
      // erro NÃO é zero real, a tela pede nova tentativa.
      if (ehFonteAusente(error.message)) {
        return { rows: [], fonteAusente: true, erroTransitorio: false };
      }
      return { rows: [], fonteAusente: false, erroTransitorio: true };
    }
    // Sucesso: `data` vazio = vazio REAL (tabela existe, sem lançamentos).
    if (!data) return { rows: [], fonteAusente: false, erroTransitorio: false };
    return { rows: data, fonteAusente: false, erroTransitorio: false };
  } catch {
    // Timeout / rede / token: falha TRANSITÓRIA — pedir nova tentativa.
    return { rows: [], fonteAusente: false, erroTransitorio: true };
  }
}

/* ───────────────────────────── Derivações ────────────────────────────────── */

/** Número seguro (PostgREST pode devolver numérico como string). */
function num(v: number): number {
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/**
 * Data de HOJE em ISO local (YYYY-MM-DD) — sem `toISOString()`, que usa UTC e
 * viraria "amanhã" entre 21h e meia-noite no Brasil (UTC-3). Compara com
 * `vencimento` (date) e preenche `pago_em` na baixa.
 */
export function hojeIso(): string {
  const d = new Date();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mes}-${dia}`;
}

/**
 * Enriquece um título: resolve o status de exibição (aberta | vencida | paga)
 * comparando o vencimento com hoje. 'pago' sempre vira 'paga'; 'aberto' com
 * vencimento estritamente anterior a hoje vira 'vencida'.
 */
function enriquecer(conta: ContaPagar, hoje: string): ContaPagarEnriquecida {
  const valor = num(conta.valor);
  if (conta.status === 'pago') {
    return { ...conta, valor, statusExibicao: 'paga', vencida: false };
  }
  const vencida = conta.vencimento < hoje;
  return {
    ...conta,
    valor,
    statusExibicao: vencida ? 'vencida' : 'aberta',
    vencida,
  };
}

/**
 * Monta o pacote do módulo a partir do cadastro e dos títulos.
 *
 * Agrupa por fornecedor (chave = fornecedor_id; títulos com FK nula caem no
 * grupo "Sem fornecedor"), ordena cada grupo por vencimento crescente (o mais
 * urgente primeiro) e os grupos por total em aberto decrescente (quem mais se
 * deve no topo). O resumo soma os títulos em aberto e o subconjunto vencido.
 */
function montar(
  fornecedores: Fornecedor[],
  contas: ContaPagar[]
): FornecedoresContasPagar {
  const hoje = hojeIso();
  const enriquecidas = contas.map((c) => enriquecer(c, hoje));

  // Resumo global.
  const emAberto = enriquecidas.filter((c) => c.status === 'aberto');
  const vencidas = emAberto.filter((c) => c.vencida);
  const resumo: ResumoContasPagar = {
    totalAberto: emAberto.reduce((a, c) => a + c.valor, 0),
    totalVencido: vencidas.reduce((a, c) => a + c.valor, 0),
    qtdAberta: emAberto.length,
    qtdVencida: vencidas.length,
    qtdTotal: enriquecidas.length,
  };

  // Índice de fornecedores por id (nome/categoria do cadastro).
  const porId = new Map(fornecedores.map((f) => [f.id, f]));

  // Agrupa os títulos por fornecedor_id (null = "Sem fornecedor").
  const grupos = new Map<string, GrupoFornecedor>();
  const CHAVE_SEM = '__sem_fornecedor__';

  for (const conta of enriquecidas) {
    const chave = conta.fornecedor_id ?? CHAVE_SEM;
    let grupo = grupos.get(chave);
    if (!grupo) {
      const f = conta.fornecedor_id ? porId.get(conta.fornecedor_id) : undefined;
      grupo = {
        fornecedorId: conta.fornecedor_id,
        nome: f?.nome ?? 'Sem fornecedor',
        categoria: f?.categoria ?? null,
        contas: [],
        totalAberto: 0,
        totalVencido: 0,
      };
      grupos.set(chave, grupo);
    }
    grupo.contas.push(conta);
    if (conta.status === 'aberto') {
      grupo.totalAberto += conta.valor;
      if (conta.vencida) grupo.totalVencido += conta.valor;
    }
  }

  // Garante um grupo para fornecedores cadastrados SEM nenhum título (cadastro
  // existe mas ainda não há conta) — aparecem com totais zerados/sem títulos.
  for (const f of fornecedores) {
    if (!grupos.has(f.id)) {
      grupos.set(f.id, {
        fornecedorId: f.id,
        nome: f.nome,
        categoria: f.categoria,
        contas: [],
        totalAberto: 0,
        totalVencido: 0,
      });
    }
  }

  // Ordena os títulos de cada grupo por vencimento crescente (mais urgente 1º).
  const listaGrupos = [...grupos.values()];
  for (const g of listaGrupos) {
    g.contas.sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  }
  // Grupos: quem tem mais em aberto primeiro; empate vai por nome (estável e
  // previsível), com "Sem fornecedor" naturalmente ao fim quando zerado.
  listaGrupos.sort(
    (a, b) => b.totalAberto - a.totalAberto || a.nome.localeCompare(b.nome, 'pt-BR')
  );

  const aguardandoDados = fornecedores.length === 0 && enriquecidas.length === 0;

  return {
    fornecedores,
    contas: enriquecidas,
    grupos: listaGrupos,
    resumo,
    aguardandoDados,
  };
}

/**
 * Carrega o módulo Fornecedores & Contas a Pagar inteiro, com o diagnóstico
 * honesto da leitura. FAIL-SOFT: jamais lança. As duas tabelas nascem juntas na
 * 0019, então `fonteAusente` em qualquer uma marca a carga toda; erro
 * transitório em qualquer leitura tem prioridade (tentar de novo pode resolver
 * — e, se a fonte realmente não existir, a retentativa cai em `fonteAusente`).
 */
export async function carregarFornecedoresContasPagar(): Promise<CargaFornecedores> {
  // MODO DEMO: fornecedores + contas a pagar (com vencidos) do dataset.
  if (DEMO) {
    const { FORNECEDORES_RESUMO_DEMO } = await import('@/lib/demo/dataset');
    return { ...FORNECEDORES_RESUMO_DEMO, fonteAusente: false, erroTransitorio: false };
  }
  const [f, c] = await Promise.all([
    lerTabela<Fornecedor>('fornecedores', COLS_FORNECEDORES),
    lerTabela<ContaPagar>('contas_a_pagar', COLS_CONTAS_PAGAR),
  ]);
  const erroTransitorio = f.erroTransitorio || c.erroTransitorio;
  const fonteAusente = !erroTransitorio && (f.fonteAusente || c.fonteAusente);
  return { ...montar(f.rows, c.rows), fonteAusente, erroTransitorio };
}

/* ───────────────────────────── Escritas ──────────────────────────────────── */

const MSG_DEMO = 'Modo demonstração: dados fictícios não são salvos.';

export type FornecedorInput = {
  nome: string;
  documento?: string | null;
  categoria?: string | null;
  email?: string | null;
  telefone?: string | null;
  observacoes?: string | null;
};

/**
 * Cadastra um fornecedor. O oficina_id NÃO é enviado — o trigger carimba a
 * oficina do JWT. Nome é único POR OFICINA (índice uq_fornecedores_oficina_nome)
 * — duplicado volta como erro traduzido ("já existe...").
 */
export async function criarFornecedor(
  input: FornecedorInput
): Promise<FetchState<Fornecedor>> {
  const nome = input.nome.trim();
  if (!nome) return { status: 'error', message: 'Informe o nome do fornecedor.' };
  if (DEMO) return { status: 'error', message: MSG_DEMO };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('fornecedores')
        .insert({
          nome,
          documento: input.documento?.trim() || null,
          categoria: input.categoria?.trim() || null,
          email: input.email?.trim() || null,
          telefone: input.telefone?.trim() || null,
          observacoes: input.observacoes?.trim() || null,
        }) // oficina_id é preenchido pelo trigger a partir do JWT
        .select(COLS_FORNECEDORES)
        .single()
    )) as QueryResult<Fornecedor>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao cadastrar o fornecedor.' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

export type ContaPagarInput = {
  descricao: string;
  valor: number;
  /** Vencimento ISO (YYYY-MM-DD) — obrigatório: duplicata sem vencimento é Despesa. */
  vencimento: string;
  /** FK opcional: título pode existir sem fornecedor cadastrado. */
  fornecedor_id?: string | null;
  /** Texto livre (varchar 60, sem CHECK) — ver CATEGORIAS_SUGERIDAS. */
  categoria?: string | null;
  observacoes?: string | null;
};

/**
 * Lança um título (duplicata/conta com vencimento). Nasce 'aberto' com
 * pago_em nulo (par exigido pelo CHECK chk_cap_pago_em — o default da tabela
 * já garante; não enviamos status). O oficina_id vem do trigger via JWT.
 */
export async function criarContaAPagar(
  input: ContaPagarInput
): Promise<FetchState<ContaPagar>> {
  const descricao = input.descricao.trim();
  if (!descricao)
    return { status: 'error', message: 'Descreva o título (ex.: NF 1234 · peças).' };
  if (!Number.isFinite(input.valor) || input.valor <= 0)
    return { status: 'error', message: 'Informe o valor do título.' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.vencimento))
    return { status: 'error', message: 'Informe a data de vencimento.' };
  if (DEMO) return { status: 'error', message: MSG_DEMO };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_pagar')
        .insert({
          descricao,
          valor: input.valor,
          vencimento: input.vencimento,
          fornecedor_id: input.fornecedor_id || null,
          categoria: input.categoria?.trim() || null,
          observacoes: input.observacoes?.trim() || null,
        }) // oficina_id é preenchido pelo trigger a partir do JWT
        .select(COLS_CONTAS_PAGAR)
        .single()
    )) as QueryResult<ContaPagar>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao lançar o título.' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/**
 * Dá baixa num título: status 'pago' + pago_em = hoje — o par COMPLETO, como o
 * CHECK chk_cap_pago_em exige ('pago' sem pago_em violaria a constraint).
 */
export async function marcarComoPaga(id: string): Promise<FetchState<ContaPagar>> {
  if (DEMO) return { status: 'error', message: MSG_DEMO };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_pagar')
        .update({ status: 'pago', pago_em: hojeIso() })
        .eq('id', id)
        .select(COLS_CONTAS_PAGAR)
        .single()
    )) as QueryResult<ContaPagar>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data)
      return { status: 'error', message: 'Título não encontrado — recarregue a página.' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/**
 * Desfaz uma baixa feita por engano: volta para 'aberto' + pago_em nulo (o
 * outro lado do CHECK chk_cap_pago_em). O título volta a contar no Aging/Fluxo.
 */
export async function reabrirConta(id: string): Promise<FetchState<ContaPagar>> {
  if (DEMO) return { status: 'error', message: MSG_DEMO };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('contas_a_pagar')
        .update({ status: 'aberto', pago_em: null })
        .eq('id', id)
        .select(COLS_CONTAS_PAGAR)
        .single()
    )) as QueryResult<ContaPagar>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data)
      return { status: 'error', message: 'Título não encontrado — recarregue a página.' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}
