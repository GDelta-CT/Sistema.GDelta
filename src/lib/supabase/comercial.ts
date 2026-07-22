/**
 * Camada de dados do Pipeline Comercial (aba 🎯 Orçamentos da Planilha-Sistema
 * GDelta v2.0): "pipeline comercial — conversão e ticket médio por canal".
 *
 * O QUE FAZ: deriva o funil de orçamentos a partir do que JÁ existe no app
 * (tabela `orcamentos` + seus `orcamento_itens` + o `tipo` do cliente), SEM
 * migrations novas. Calcula:
 *  - TAXA DE CONVERSÃO  = orçamentos aprovados ÷ total decidido (aprovado +
 *    recusado). Rascunho/enviado ainda não viraram decisão, então não entram no
 *    denominador da conversão (medida honesta: "do que foi decidido, quanto
 *    fechou"). O total geral fica disponível à parte para contexto.
 *  - TICKET MÉDIO       = valor total dos orçamentos APROVADOS ÷ nº de aprovados
 *    (o ticket é do que de fato fechou — espelha a receita contratada).
 *  - CANAL (Seguradora × Particular × Cooperativa) = mesmos números recortados
 *    pelo `tipo` do cliente do orçamento.
 *  - FUNIL POR STATUS   = contagem + valor por status (rascunho/enviado/aprovado
 *    /recusado), na ordem do ciclo de vida.
 *
 * FAIL-SOFT com LEITURA HONESTA (padrão ./fluxo.ts e ./fornecedores.ts): este
 * módulo NUNCA lança, mas distingue os três cenários de pipeline zerado:
 *  - FONTE AUSENTE (tabela ainda não existe no ambiente) → vazio honesto;
 *  - ERRO TRANSITÓRIO (timeout/rede/token) → `erroTransitorio: true`, e a tela
 *    diz "não foi possível atualizar" com nova tentativa — NUNCA afirma "sem
 *    orçamentos ainda" sobre um zero que não é real (informação financeira);
 *  - VAZIO REAL (consulta ok, zero orçamentos no recorte) → vazio honesto.
 *
 * Sem digitação dupla: tudo é derivado dos orçamentos que já existem; nada é
 * recriado. O oficina_id NUNCA é enviado — a RLS isola por oficina via JWT.
 *
 * Os VALORES por orçamento vêm da soma de `total_venda` dos itens menos o
 * `desconto` do cabeçalho — exatamente o `totalVenda` que o módulo Orçamento
 * calcula AO VIVO (ver calcularTotais em ./orcamentos.ts). Mantemos a mesma
 * regra aqui para não divergir do número que o usuário vê ao montar.
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';
import { intervaloDoPeriodo, diaSeguinte, pontaLocal, type Periodo } from '@/lib/periodo';
import type { StatusOrcamento } from './orcamentos';
import type { TipoCliente } from './clientes';

/* ─────────────────────────── Tipos do canal/funil ─────────────────────────── */

/**
 * Canal comercial do orçamento — derivado do `tipo` do cliente. Quando o
 * orçamento não tem cliente vinculado (rascunho solto), cai em `sem_cliente`,
 * para nunca somar errado num canal real.
 */
export type CanalComercial = TipoCliente | 'sem_cliente';

/** Ordem canônica do funil (ciclo de vida do orçamento). */
export const ORDEM_STATUS: StatusOrcamento[] = ['rascunho', 'enviado', 'aprovado', 'recusado'];

/** Ordem de exibição dos canais (os tipos reais primeiro, "sem cliente" por último). */
export const ORDEM_CANAIS: CanalComercial[] = ['seguradora', 'particular', 'cooperativa', 'sem_cliente'];

/** Rótulo PT-BR de cada canal (apresentação; tom fica em @/lib/status). */
export const ROTULO_CANAL: Record<CanalComercial, string> = {
  seguradora: 'Seguradora',
  particular: 'Particular',
  cooperativa: 'Cooperativa',
  sem_cliente: 'Sem cliente',
};

/** Rótulo PT-BR de cada status do funil. */
export const ROTULO_STATUS_FUNIL: Record<StatusOrcamento, string> = {
  rascunho: 'Rascunho',
  enviado: 'Enviado',
  aprovado: 'Aprovado',
  recusado: 'Recusado',
};

/** Uma etapa do funil: contagem e valor somado dos orçamentos naquele status. */
export type EtapaFunil = {
  status: StatusOrcamento;
  quantidade: number;
  /** Soma do valor (total_venda − desconto) dos orçamentos deste status. */
  valor: number;
};

/**
 * Recorte de um canal: conversão e ticket médio só daquele canal. Mesmos
 * conceitos do total geral, calculados sobre o subconjunto do canal.
 */
export type RecorteCanal = {
  canal: CanalComercial;
  /** Total de orçamentos do canal (qualquer status). */
  total: number;
  /** Decididos no canal (aprovado + recusado) — denominador da conversão. */
  decididos: number;
  /** Aprovados no canal. */
  aprovados: number;
  /** Conversão do canal (aprovados ÷ decididos × 100); 0 quando sem decididos. */
  conversaoPct: number;
  /** Valor somado dos aprovados do canal (receita contratada). */
  valorAprovado: number;
  /** Ticket médio do canal (valorAprovado ÷ aprovados); 0 quando sem aprovados. */
  ticketMedio: number;
};

/**
 * Resultado completo do pipeline comercial — tudo já calculado, pronto para a
 * tela apenas formatar. Quando não há orçamento algum, `temDados` é false e os
 * números ficam zerados (estado vazio honesto, nunca erro).
 */
export type PipelineComercial = {
  /** false quando não há NENHUM orçamento no recorte (fonte ausente/vazio real). */
  temDados: boolean;
  /**
   * `true` quando a leitura falhou por motivo TRANSITÓRIO (timeout/rede/token):
   * o zero NÃO é vazio real — a tela deve dizer "não foi possível atualizar",
   * jamais "sem orçamentos ainda". OPCIONAL porque o dataset demo monta
   * PipelineComercial sem ele; `carregarPipeline` sempre preenche.
   */
  erroTransitorio?: boolean;
  /** Total de orçamentos (todos os status). */
  total: number;
  /** Decididos (aprovado + recusado) — denominador da conversão. */
  decididos: number;
  /** Aprovados (numerador da conversão e base do ticket). */
  aprovados: number;
  /** Recusados (contexto do funil). */
  recusados: number;
  /** Em aberto (rascunho + enviado) — ainda sem decisão. */
  emAberto: number;
  /** Taxa de conversão geral (aprovados ÷ decididos × 100); 0 sem decididos. */
  conversaoPct: number;
  /** Valor somado dos aprovados (receita contratada). */
  valorAprovado: number;
  /** Ticket médio geral (valorAprovado ÷ aprovados); 0 sem aprovados. */
  ticketMedio: number;
  /** Funil por status, na ordem do ciclo de vida (sempre os 4, com 0 quando vazio). */
  funil: EtapaFunil[];
  /** Recorte por canal, na ordem canônica (só os canais COM ao menos 1 orçamento). */
  canais: RecorteCanal[];
};

/* ─────────────────────────── Acesso a dados ──────────────────────────── */

const TIMEOUT_MS = 8000;

function withTimeout<T>(promise: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Conexão demorou demais. Verifique a internet.')), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

type QueryResult<T> = { data: T | null; error: { message: string } | null };

/**
 * Linha mínima de orçamento para o pipeline: status, desconto e o canal (via o
 * `tipo` do cliente) + os `total_venda` dos itens para somar o valor. FAIL-SOFT.
 * O `cliente` pode vir null (orçamento sem cliente) — tratado como `sem_cliente`.
 */
type OrcamentoPipelineLinha = {
  status: StatusOrcamento;
  desconto: number;
  cliente: { tipo: TipoCliente } | null;
  itens: { total_venda: number }[];
};

/**
 * Código/texto PostgREST de relação/coluna inexistente (objeto não criado).
 * DELIBERADAMENTE estreito (achado M2 da revisão): os substrings soltos
 * 'relation'/'not exist' casariam "permission denied for relation X" (42501) e
 * um erro de grant viraria "vazio honesto" — o zero desonesto de volta.
 */
function ehFonteAusente(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('does not exist') ||
    m.includes('could not find') ||
    m.includes('schema cache') ||
    m.includes('42p01') // undefined_table
  );
}

/**
 * Resultado da leitura — três cenários distintos de pipeline zerado:
 *  - `fonteAusente`: a tabela não existe no ambiente → vazio honesto;
 *  - `erroTransitorio`: timeout/rede/token/erro inesperado → "tente de novo"
 *    (NUNCA "sem orçamentos": o zero de erro não é zero real);
 *  - ambos `false` com linhas vazias: vazio REAL (zero orçamentos no recorte).
 */
type LeituraOrcamentos = {
  linhas: OrcamentoPipelineLinha[];
  fonteAusente: boolean;
  erroTransitorio: boolean;
};

/**
 * Lê os orçamentos com o `tipo` do cliente e os `total_venda` dos itens — em uma
 * única consulta com joins (sem digitação dupla). O PERÍODO recorta pela data
 * de criação do orçamento (`criado_em`, timestamptz): é quando ele ENTROU no
 * funil — a leitura natural de "quanto orcei este mês". A ponta superior usa
 * `lt(diaSeguinte(ate))` para cobrir o último dia inteiro (até 23:59).
 * FAIL-SOFT com leitura honesta: nunca lança; distingue fonte ausente × erro
 * transitório × vazio real (padrão ./fluxo.ts).
 */
async function lerOrcamentos(periodo: Periodo): Promise<LeituraOrcamentos> {
  try {
    let q = getSupabase()
      .from('orcamentos')
      .select('status, desconto, cliente:clientes(tipo), itens:orcamento_itens(total_venda)');
    if (periodo !== 'tudo') {
      const { de, ate } = intervaloDoPeriodo(periodo);
      // pontaLocal fixa o offset da oficina (UTC-3): sem ele o banco compara
      // em UTC e um orçamento criado às 22h do dia 31 migraria de mês.
      if (de) q = q.gte('criado_em', pontaLocal(de));
      if (ate) q = q.lt('criado_em', pontaLocal(diaSeguinte(ate)));
    }
    const { data, error } = (await withTimeout(q)) as QueryResult<OrcamentoPipelineLinha[]>;
    if (error) {
      // Só a classificação de fonte ausente usa o texto do PostgREST — o caminho
      // feliz não depende de parse. Qualquer outro erro é transitório: o zero
      // NÃO é "sem orçamentos", a tela pede nova tentativa.
      if (ehFonteAusente(error.message)) {
        return { linhas: [], fonteAusente: true, erroTransitorio: false };
      }
      return { linhas: [], fonteAusente: false, erroTransitorio: true };
    }
    // Sucesso: `data` vazio = vazio REAL (sem orçamentos no recorte).
    if (!data) return { linhas: [], fonteAusente: false, erroTransitorio: false };
    return { linhas: data, fonteAusente: false, erroTransitorio: false };
  } catch {
    // Timeout / rede / token: falha TRANSITÓRIA — pedir nova tentativa.
    return { linhas: [], fonteAusente: false, erroTransitorio: true };
  }
}

/* ─────────────────────────── Cálculo do pipeline ──────────────────────────── */

/** Valor de UM orçamento: soma dos total_venda dos itens menos o desconto (>= 0). */
function valorDoOrcamento(linha: OrcamentoPipelineLinha): number {
  const bruto = linha.itens.reduce((a, i) => a + Number(i.total_venda), 0);
  const liquido = bruto - Number(linha.desconto);
  return liquido > 0 ? liquido : 0;
}

/** Canal de UM orçamento: o tipo do cliente, ou `sem_cliente` quando não há. */
function canalDoOrcamento(linha: OrcamentoPipelineLinha): CanalComercial {
  return linha.cliente?.tipo ?? 'sem_cliente';
}

/** Acumulador interno por subconjunto (geral ou um canal). */
type Acc = { total: number; aprovados: number; recusados: number; valorAprovado: number };

function novoAcc(): Acc {
  return { total: 0, aprovados: 0, recusados: 0, valorAprovado: 0 };
}

/** Conta UM orçamento dentro de um acumulador (status + valor se aprovado). */
function acumular(acc: Acc, linha: OrcamentoPipelineLinha): void {
  acc.total += 1;
  if (linha.status === 'aprovado') {
    acc.aprovados += 1;
    acc.valorAprovado += valorDoOrcamento(linha);
  } else if (linha.status === 'recusado') {
    acc.recusados += 1;
  }
}

/** Conversão segura (aprovados ÷ decididos × 100); 0 quando não há decididos. */
function conversao(aprovados: number, decididos: number): number {
  return decididos > 0 ? (aprovados / decididos) * 100 : 0;
}

/** Ticket médio seguro (valor ÷ aprovados); 0 quando não há aprovados. */
function ticket(valorAprovado: number, aprovados: number): number {
  return aprovados > 0 ? valorAprovado / aprovados : 0;
}

/**
 * Pipeline zerado: números em zero e funil completo com os 4 status. Serve aos
 * três cenários — vazio real e fonte ausente (erroTransitorio: false, a tela
 * mostra o estado vazio honesto) e falha transitória (erroTransitorio: true, a
 * tela pede nova tentativa e NUNCA afirma "sem orçamentos").
 */
function pipelineVazio(erroTransitorio = false): PipelineComercial {
  return {
    temDados: false,
    erroTransitorio,
    total: 0,
    decididos: 0,
    aprovados: 0,
    recusados: 0,
    emAberto: 0,
    conversaoPct: 0,
    valorAprovado: 0,
    ticketMedio: 0,
    funil: ORDEM_STATUS.map((status) => ({ status, quantidade: 0, valor: 0 })),
    canais: [],
  };
}

/**
 * Carrega o Pipeline Comercial do PERÍODO selecionado (default: tudo — a tela
 * passa o recorte das pills; os agregados — conversão, ticket, funil, canais —
 * passam a ser DO PERÍODO, e a tela rotula isso nos títulos).
 * FAIL-SOFT com leitura honesta: jamais lança; fonte ausente ou vazio real
 * voltam o pipeline vazio (temDados: false), e falha de rede/timeout volta com
 * `erroTransitorio: true` — a tela pede nova tentativa em vez de afirmar "sem
 * orçamentos". Sempre devolve o funil com os 4 status (zerados quando vazio)
 * para a tela renderizar a estrutura completa em qualquer cenário.
 */
export async function carregarPipeline(periodo: Periodo = 'tudo'): Promise<PipelineComercial> {
  // MODO DEMO: pipeline já agregado do dataset fictício, sem tocar no Supabase.
  // O dataset é pré-agregado e sem datas por orçamento — o período não recorta
  // nada aqui (a tela demo mostra o mesmo retrato em qualquer pill).
  if (DEMO) {
    const { PIPELINE_DEMO } = await import('@/lib/demo/dataset');
    return PIPELINE_DEMO;
  }
  const leitura = await lerOrcamentos(periodo);
  // Falha transitória: o zero NÃO é vazio real — sinaliza para a tela pedir
  // nova tentativa (jamais "sem orçamentos ainda").
  if (leitura.erroTransitorio) return pipelineVazio(true);
  const linhas = leitura.linhas;
  // Fonte ausente ou vazio real: estado vazio honesto.
  if (linhas.length === 0) return pipelineVazio();

  // ── Agregação geral + por canal num único passo ──────────────────────────
  const geral = novoAcc();
  const porCanal = new Map<CanalComercial, Acc>();
  // Funil por status: contagem + valor somado de cada status.
  const funilMap = new Map<StatusOrcamento, EtapaFunil>(
    ORDEM_STATUS.map((status) => [status, { status, quantidade: 0, valor: 0 }])
  );

  for (const linha of linhas) {
    acumular(geral, linha);

    const canal = canalDoOrcamento(linha);
    let accCanal = porCanal.get(canal);
    if (!accCanal) {
      accCanal = novoAcc();
      porCanal.set(canal, accCanal);
    }
    acumular(accCanal, linha);

    const etapa = funilMap.get(linha.status);
    if (etapa) {
      etapa.quantidade += 1;
      etapa.valor += valorDoOrcamento(linha);
    }
  }

  const decididos = geral.aprovados + geral.recusados;
  const emAberto = geral.total - decididos;

  // Canais na ordem canônica, só os que têm ao menos 1 orçamento.
  const canais: RecorteCanal[] = ORDEM_CANAIS.flatMap((canal) => {
    const acc = porCanal.get(canal);
    if (!acc || acc.total === 0) return [];
    const dec = acc.aprovados + acc.recusados;
    return [{
      canal,
      total: acc.total,
      decididos: dec,
      aprovados: acc.aprovados,
      conversaoPct: conversao(acc.aprovados, dec),
      valorAprovado: acc.valorAprovado,
      ticketMedio: ticket(acc.valorAprovado, acc.aprovados),
    }];
  });

  return {
    temDados: true,
    erroTransitorio: false,
    total: geral.total,
    decididos,
    aprovados: geral.aprovados,
    recusados: geral.recusados,
    emAberto,
    conversaoPct: conversao(geral.aprovados, decididos),
    valorAprovado: geral.valorAprovado,
    ticketMedio: ticket(geral.valorAprovado, geral.aprovados),
    funil: ORDEM_STATUS.map((status) => funilMap.get(status) as EtapaFunil),
    canais,
  };
}
