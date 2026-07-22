/**
 * Camada de dados da DRE — Demonstração de Resultado (aba 📑 DRE da
 * Planilha-Sistema GDelta v2.0).
 *
 * O QUE FAZ: monta a DRE em estrutura contábil-padrão (linguagem do contador)
 * a partir do que JÁ existe no app, SEM migrations novas. A fonte da verdade é
 * a view `v_os_margem_real` (migration 0016), que já entrega por OS: a RECEITA
 * (`valor`), o custo das PEÇAS/itens do orçamento (`custo_itens`), o custo de
 * TINTAS/insumos baixados do estoque (`custo_material`) e a MARGEM real
 * (`margem_real`). Disso derivamos, ao vivo:
 *   - Receita Operacional Bruta (serviços + peças aplicadas, agregado)
 *   - CSP (custo de peças aplicadas + tintas/insumos)
 *   - Lucro Bruto + Margem Bruta
 *
 * DESPESAS OPERACIONAIS são AO VIVO: lidas da view v_dre_despesas (0019) com o
 * mesmo recorte de período (fixas = admin fixas; variáveis = variáveis). O
 * PERÍODO (Este mês / Mês passado / 90 dias / Tudo) vem de @/lib/periodo e
 * recorta receita (pela data-âncora da OS — ver lerMargem) e despesas (pela
 * competência mensal).
 *
 * As linhas que dependem de fontes ainda inexistentes — Deduções (ISS),
 * Mão-de-obra direta (folha), IRPJ+CSLL — voltam com `valor: null` e
 * `aguardandoDados: true`: um estado HONESTO, nunca um erro. Sem essas linhas,
 * os subtotais a jusante (Receita Líquida, EBITDA, Resultado) também ficam
 * aguardando — não inventamos número.
 *
 * FAIL-SOFT TOTAL (igual ./kpis.ts, ./tinta.ts e ./patio.ts): este módulo NUNCA
 * lança. A leitura é feita dentro de try/catch e, em qualquer falha (view
 * inexistente, token ausente, RLS, timeout), degrada para vazio/zerado. A tela
 * renderiza mesmo com banco vazio ou sem sessão — só mostra "—".
 *
 * Sem digitação dupla: tudo é derivado da view existente; nada é recriado. O
 * oficina_id NUNCA é enviado — a RLS isola por oficina via JWT.
 *
 * PREMISSAS contábeis (defaults da planilha v2.0, viram config depois): ficam
 * centralizadas em `PREMISSAS_DRE`. Hoje só documentam a intenção — as linhas
 * que dependem delas seguem aguardando até a fonte real existir, para a DRE não
 * mostrar um imposto "chutado" como se fosse medido.
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';
import { intervaloDoPeriodo, inicioDoMes, dataLocalDoTimestamp, type Periodo } from '@/lib/periodo';

/* ─────────────────────────── Premissas (defaults) ────────────────────────── */

/**
 * Premissas contábeis padrão da planilha v2.0 (Simples Nacional / oficina). São
 * apenas referência documentada por enquanto: as linhas que as usariam (ISS,
 * IRPJ+CSLL) permanecem aguardando dado, pois o regime/alíquota efetivos vêm da
 * configuração fiscal e do faturamento acumulado — tabelas ainda sem aplicar no
 * TEST. Centralizadas aqui para virarem config sem mexer na tela.
 */
export const PREMISSAS_DRE = {
  /** ISS sobre serviços (~5%, varia por município). */
  issPct: 5,
  /** IRPJ + CSLL no Simples Nacional (faixa típica de oficina). */
  irpjCsllPct: 6,
} as const;

/* ─────────────────────────── Identidade das linhas ───────────────────────── */

/**
 * Chave estável de cada linha da DRE, na ordem contábil canônica (espelha a
 * aba 📑 DRE). Subtotais (=) e detalhes de cada bloco têm chaves próprias para
 * a tela montar a hierarquia.
 */
export type DreChave =
  // Receita Operacional Bruta
  | 'receita_bruta'
  | 'receita_servicos'
  | 'receita_pecas'
  // Deduções
  | 'deducoes'
  | 'deducoes_iss'
  // Receita Líquida
  | 'receita_liquida'
  // Custo dos Serviços Prestados (CSP)
  | 'csp'
  | 'csp_mao_de_obra'
  | 'csp_pecas'
  | 'csp_tintas'
  // Lucro Bruto
  | 'lucro_bruto'
  // Despesas Operacionais
  | 'despesas_operacionais'
  | 'despesas_admin_fixas'
  | 'despesas_variaveis'
  | 'despesas_comerciais'
  // EBITDA
  | 'ebitda'
  // Resultado antes dos impostos
  | 'resultado_antes_impostos'
  // Impostos sobre o lucro
  | 'impostos_lucro'
  // Resultado Líquido
  | 'resultado_liquido';

/**
 * Papel visual/contábil da linha — diz à tela como renderizar:
 *  - `grupo`    : cabeçalho de bloco com subtotal (ex.: RECEITA BRUTA).
 *  - `detalhe`  : item dentro de um grupo (recuado, menor).
 *  - `deducao`  : linha subtrativa (ex.: (-) Deduções) — sinal negativo.
 *  - `subtotal` : linha de resultado parcial (=) em destaque.
 *  - `resultado`: o resultado final (número-herói).
 */
export type DrePapel = 'grupo' | 'detalhe' | 'deducao' | 'subtotal' | 'resultado';

/** Sinal contábil da linha no encadeamento (sobe ou desce o resultado). */
export type DreSinal = 'soma' | 'subtrai' | 'neutro';

/** Metadados de apresentação fixos por linha (rótulo, papel, sinal). */
export const DRE_META: Record<DreChave, { nome: string; papel: DrePapel; sinal: DreSinal }> = {
  receita_bruta: { nome: 'Receita operacional bruta', papel: 'grupo', sinal: 'soma' },
  receita_servicos: { nome: 'Faturamento de serviços', papel: 'detalhe', sinal: 'soma' },
  receita_pecas: { nome: 'Receita de peças aplicadas', papel: 'detalhe', sinal: 'soma' },

  deducoes: { nome: '(−) Deduções', papel: 'deducao', sinal: 'subtrai' },
  deducoes_iss: { nome: 'ISS sobre serviços (~5%)', papel: 'detalhe', sinal: 'subtrai' },

  receita_liquida: { nome: 'Receita operacional líquida', papel: 'subtotal', sinal: 'neutro' },

  csp: { nome: '(−) Custo dos serviços prestados (CSP)', papel: 'grupo', sinal: 'subtrai' },
  csp_mao_de_obra: { nome: 'Mão-de-obra direta (folha)', papel: 'detalhe', sinal: 'subtrai' },
  csp_pecas: { nome: 'Custo de peças aplicadas', papel: 'detalhe', sinal: 'subtrai' },
  csp_tintas: { nome: 'Tintas e insumos', papel: 'detalhe', sinal: 'subtrai' },

  lucro_bruto: { nome: 'Lucro bruto', papel: 'subtotal', sinal: 'neutro' },

  despesas_operacionais: { nome: '(−) Despesas operacionais', papel: 'grupo', sinal: 'subtrai' },
  despesas_admin_fixas: { nome: 'Administrativas fixas', papel: 'detalhe', sinal: 'subtrai' },
  despesas_variaveis: { nome: 'Variáveis', papel: 'detalhe', sinal: 'subtrai' },
  despesas_comerciais: { nome: 'Comerciais', papel: 'detalhe', sinal: 'subtrai' },

  ebitda: { nome: 'EBITDA', papel: 'subtotal', sinal: 'neutro' },

  resultado_antes_impostos: {
    nome: 'Resultado antes dos impostos',
    papel: 'subtotal',
    sinal: 'neutro',
  },

  impostos_lucro: { nome: '(−) IRPJ + CSLL (Simples Nacional)', papel: 'deducao', sinal: 'subtrai' },

  resultado_liquido: { nome: 'Resultado líquido', papel: 'resultado', sinal: 'neutro' },
};

/* ─────────────────────────── Resultado de uma linha ──────────────────────── */

/** Leitura completa de uma linha da DRE: valor (ou null), % AV e estado. */
export type DreLinha = {
  chave: DreChave;
  /** Valor monetário da linha; `null` quando a fonte ainda não existe. */
  valor: number | null;
  /**
   * Análise vertical: o valor como % da Receita Operacional Líquida (base da AV
   * contábil). `null` quando o valor está ausente ou a base é zero/ausente.
   */
  avPct: number | null;
  /**
   * `true` quando a fonte da verdade ainda não está disponível sem aplicar
   * migrations no TEST — a tela mostra "aguardando dados", não um erro.
   */
  aguardandoDados: boolean;
  /** Nota curta de contexto/limitação da medição (apresentação honesta). */
  nota?: string;
};

/** Indicador derivado da DRE (Markup, Ponto de Equilíbrio). */
export type DreDerivado = {
  chave: 'markup' | 'ponto_equilibrio';
  nome: string;
  /** Valor já calculado; `null` quando depende de linha aguardando dado. */
  valor: number | null;
  /** Unidade de exibição (multiplicador "x" ou moeda). */
  unidade: 'multiplo' | 'moeda';
  aguardandoDados: boolean;
  nota: string;
};

/** A DRE inteira: linhas na ordem contábil + derivados + flag de receita real. */
export type Dre = {
  linhas: DreLinha[];
  derivados: DreDerivado[];
  /** Receita líquida usada como base da AV (null quando aguardando/zero). */
  baseAv: number | null;
  /** Quantas OS entraram no agregado (transparência da medição). */
  qtdOs: number;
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

/**
 * Linha mínima da view de margem real (v_os_margem_real, migration 0016) para a
 * DRE. `valor` = receita da OS; `custo_itens` = peças/itens do orçamento;
 * `custo_material` = tintas/insumos baixados do estoque; `margem_real` = receita
 * − custo_total. Valores podem vir como string do PostgREST → sempre `Number()`.
 */
type MargemDreLinha = {
  /** Id da OS na view (`os_id`) — usado só para cruzar a data-âncora do período. */
  os_id: string | null;
  status: string;
  valor: number;
  custo_itens: number;
  custo_material: number;
  margem_real: number;
};

/**
 * Lê a margem real por OS (view financeira) — fail-soft (retorna []).
 *
 * RECORTE DE PERÍODO — decisão documentada: a view `v_os_margem_real` (0016)
 * NÃO expõe coluna de data (só status/valores/os_id), então o filtro por
 * período é resolvido com uma SEGUNDA leitura em `os_comercial` (0009), que
 * expõe as datas reais. A DATA-ÂNCORA da receita reconhecida é
 * `data_entrega_real` quando existir (o serviço saiu de fato) e, no fallback,
 * `data_aprovacao` (OS `concluida` ainda sem entrega registrada não tem outra
 * data de conclusão na tabela — usar a aprovação é o mais próximo do fato
 * gerador que existe hoje, e fica documentado aqui). O cruzamento é por
 * `os_id` no app: sem migration nova, sem depender de FK inferida em view.
 */
async function lerMargem(periodo: Periodo): Promise<MargemDreLinha[]> {
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('v_os_margem_real')
        .select('os_id, status, valor, custo_itens, custo_material, margem_real')
    )) as QueryResult<MargemDreLinha[]>;
    if (error || !data) return [];
    if (periodo === 'tudo') return data;

    // Datas-âncora das OS (leitura leve: id + as duas datas candidatas).
    const { de, ate } = intervaloDoPeriodo(periodo);
    const { data: datas, error: erroDatas } = (await withTimeout(
      getSupabase().from('os_comercial').select('id, data_aprovacao, data_entrega_real')
    )) as QueryResult<{ id: string; data_aprovacao: string | null; data_entrega_real: string | null }[]>;
    // Sem as datas não dá para recortar com verdade: devolver tudo rotulado de
    // "este mês" mentiria o período — degrada para vazio (aguardando dados).
    if (erroDatas || !datas) return [];

    const ancoraPorOs = new Map<string, string>();
    for (const d of datas) {
      // timestamptz vem em ISO/UTC; converter para a DATA LOCAL da oficina
      // (UTC-3) antes de comparar com o período — que também é local. Um
      // slice(0,10) cru usaria o calendário UTC e uma OS entregue às 22h do
      // dia 31 migraria de mês.
      const bruto = d.data_entrega_real ?? d.data_aprovacao ?? '';
      const ancora = bruto ? dataLocalDoTimestamp(bruto) : '';
      if (ancora) ancoraPorOs.set(d.id, ancora);
    }
    return data.filter((m) => {
      const ancora = m.os_id ? ancoraPorOs.get(m.os_id) : undefined;
      if (!ancora) return false;
      return (de === null || ancora >= de) && (ate === null || ancora <= ate);
    });
  } catch {
    return [];
  }
}

/* ───────────────────── Despesas do período (v_dre_despesas) ─────────────────── */

/**
 * Linha da view `v_dre_despesas` (0019): despesas agregadas por mês de
 * COMPETÊNCIA × tipo × categoria. Numéricos podem vir como string → `Number()`.
 */
type DespesaDreLinha = {
  competencia_mes: string;
  tipo: string;
  total: number | string;
};

/**
 * Totais de despesas do período para a DRE. `disponivel: false` = fonte ainda
 * indisponível (view/tabela da 0019 ausente, erro, timeout) → as linhas de
 * despesas seguem "aguardando dados". `disponivel: true` com totais zerados =
 * vazio REAL (sem despesas no período) — linha viva com R$ 0, honesta.
 */
type DespesasDre = { disponivel: boolean; totalFixa: number; totalVariavel: number };

const DESPESAS_DRE_INDISPONIVEL: DespesasDre = { disponivel: false, totalFixa: 0, totalVariavel: 0 };

/**
 * Lê a view `v_dre_despesas` com recorte de período — fail-soft. A view agrega
 * por MÊS de competência (granularidade natural da DRE): o filtro compara o
 * bucket `competencia_mes` com os meses das pontas do intervalo. Para
 * `ultimos_90`, entram os meses que tocam a janela (a DRE é por competência
 * mensal — recortar dia a dia quebraria o bucket da view).
 */
async function lerDespesasDre(periodo: Periodo): Promise<DespesasDre> {
  try {
    let q = getSupabase().from('v_dre_despesas').select('competencia_mes, tipo, total');
    if (periodo !== 'tudo') {
      const { de, ate } = intervaloDoPeriodo(periodo);
      if (de) q = q.gte('competencia_mes', inicioDoMes(de));
      if (ate) q = q.lte('competencia_mes', inicioDoMes(ate));
    }
    const { data, error } = (await withTimeout(q)) as QueryResult<DespesaDreLinha[]>;
    if (error) return DESPESAS_DRE_INDISPONIVEL;
    const linhas = data ?? [];
    let totalFixa = 0;
    let totalVariavel = 0;
    for (const l of linhas) {
      const v = Number(l.total);
      const valor = Number.isFinite(v) ? v : 0;
      if (l.tipo === 'fixa') totalFixa += valor;
      else totalVariavel += valor;
    }
    return { disponivel: true, totalFixa, totalVariavel };
  } catch {
    return DESPESAS_DRE_INDISPONIVEL;
  }
}

/* ───────────────────────────── Montagem da DRE ───────────────────────────── */

/**
 * Receita RECONHECIDA (regime de competência): só conta na DRE a OS já
 * CONCLUÍDA e a ENTREGUE — o serviço foi efetivamente prestado. OS `aberta`/
 * `em_producao` ainda NÃO geraram receita reconhecível (o trabalho está em
 * andamento) e `cancelada` nunca gera — incluí-las inflava receita e lucro.
 * A view `v_os_margem_real` (0016) expõe `oc.status`, então filtramos aqui.
 * Enum de status: aberta | em_producao | concluida | entregue | cancelada (0009).
 */
const RECEITA_RECONHECIDA = new Set(['concluida', 'entregue']);

/** Soma segura (PostgREST pode devolver número como string). */
function num(v: number): number {
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/** % de `valor` sobre `base` (AV), ou `null` quando não há base. */
function avSobre(valor: number | null, base: number | null): number | null {
  if (valor === null || base === null || base === 0) return null;
  return (valor / base) * 100;
}

/** Linha ao vivo (valor calculado), com AV resolvida sobre a base. */
function linhaViva(chave: DreChave, valor: number, base: number | null, nota?: string): DreLinha {
  return { chave, valor, avPct: avSobre(valor, base), aguardandoDados: false, nota };
}

/** Linha "aguardando dados" (fonte ainda indisponível no TEST). */
function linhaAguardando(chave: DreChave, nota: string): DreLinha {
  return { chave, valor: null, avPct: null, aguardandoDados: true, nota };
}

/** Nota padrão para linhas que dependem de tabelas ainda sem aplicar no TEST. */
const NOTA_TABELA_FALTA = 'Aguardando a tabela correspondente no ambiente — preenche sozinho quando aplicada.';

/**
 * Monta a DRE inteira a partir do agregado de margem real por OS.
 *
 * Decisões de paridade contábil:
 *  - RECEITA BRUTA é a soma de `valor` (a view não separa serviços × peças no
 *    MVP); por isso "Faturamento de serviços" e "Receita de peças aplicadas"
 *    ficam aguardando o desmembramento, mas o TOTAL bruto é real.
 *  - CSP: peças = soma `custo_itens`; tintas/insumos = soma `custo_material`
 *    (ambos AO VIVO). Mão-de-obra direta (folha) aguarda RH.
 *  - DESPESAS OPERACIONAIS agora são REAIS: vêm da view v_dre_despesas (0019)
 *    já recortadas pelo período. Admin fixas = tipo 'fixa'; variáveis = tipo
 *    'variavel'. O recorte "comerciais" segue aguardando: a tabela só separa
 *    fixa × variável, e o TOTAL já inclui tudo — somar categoria por texto
 *    livre duplicaria valor.
 *  - Como Deduções (ISS) e Mão-de-obra ainda não existem, RECEITA LÍQUIDA, CSP
 *    total e tudo a jusante (Lucro Bruto líquido de folha, EBITDA, Resultado)
 *    seguem aguardando — não fabricamos subtotal sobre buraco. O LUCRO BRUTO
 *    PARCIAL (receita − peças − tintas) é exibido como medida ao vivo honesta.
 */
function montarDre(margem: MargemDreLinha[], despesas: DespesasDre): Dre {
  // Só receita reconhecida (OS concluídas/entregues) — exclui aberta/em_producao
  // (receita ainda não realizada) e cancelada. A view já remove cancelada no SQL,
  // mas o filtro aqui é a fonte da verdade contábil da tela.
  const validas = margem.filter((m) => RECEITA_RECONHECIDA.has(m.status));
  const qtdOs = validas.length;

  const receitaBruta = validas.reduce((a, m) => a + num(m.valor), 0);
  const custoPecas = validas.reduce((a, m) => a + num(m.custo_itens), 0);
  const custoTintas = validas.reduce((a, m) => a + num(m.custo_material), 0);

  const temReceita = receitaBruta > 0;

  // Base da Análise Vertical = Receita Líquida. Como as Deduções (ISS) ainda
  // não existem, NÃO temos a líquida real; usamos a BRUTA como base honesta da
  // AV (a nota da tela explica), preservando a leitura de proporção sem mentir
  // um número de imposto. Quando o ISS existir, a base vira a líquida real.
  const baseAv = temReceita ? receitaBruta : null;

  // Lucro bruto PARCIAL ao vivo (receita − peças − tintas; sem folha/ISS ainda).
  const lucroBrutoParcial = temReceita ? receitaBruta - custoPecas - custoTintas : null;

  const linhas: DreLinha[] = [
    // ── Receita Operacional Bruta ─────────────────────────────────────────
    temReceita
      ? linhaViva(
          'receita_bruta',
          receitaBruta,
          baseAv,
          'Receita de OS concluídas/entregues (receita reconhecida) — abertas/em produção ficam de fora.'
        )
      : linhaAguardando(
          'receita_bruta',
          'Sem OS concluídas/entregues ainda — conclua e entregue para reconhecer receita.'
        ),
    linhaAguardando(
      'receita_servicos',
      'O total bruto é real; o desmembramento serviços × peças aguarda o detalhe de receita por tipo.'
    ),
    linhaAguardando(
      'receita_pecas',
      'O total bruto é real; o desmembramento serviços × peças aguarda o detalhe de receita por tipo.'
    ),

    // ── Deduções (ISS) ────────────────────────────────────────────────────
    linhaAguardando(
      'deducoes',
      'ISS e cancelamentos dependem da configuração fiscal por município. ' + NOTA_TABELA_FALTA
    ),
    linhaAguardando('deducoes_iss', `Padrão da planilha: ~${PREMISSAS_DRE.issPct}% sobre serviços. ` + NOTA_TABELA_FALTA),

    // ── Receita Líquida ───────────────────────────────────────────────────
    linhaAguardando(
      'receita_liquida',
      'Depende das deduções (ISS). Até lá, a Análise Vertical usa a receita bruta como base.'
    ),

    // ── CSP ───────────────────────────────────────────────────────────────
    linhaAguardando(
      'csp',
      'Peças e tintas já são reais; o total do CSP fecha quando a mão-de-obra direta (folha) entrar.'
    ),
    linhaAguardando('csp_mao_de_obra', 'Mão-de-obra direta vem da folha (RH). ' + NOTA_TABELA_FALTA),
    temReceita
      ? linhaViva('csp_pecas', custoPecas, baseAv)
      : linhaAguardando('csp_pecas', 'Sem custo de peças ainda — registra com OS produzidas.'),
    temReceita
      ? linhaViva('csp_tintas', custoTintas, baseAv)
      : linhaAguardando('csp_tintas', 'Sem custo de tintas/insumos ainda — baixa do estoque alimenta esta linha.'),

    // ── Lucro Bruto ───────────────────────────────────────────────────────
    lucroBrutoParcial !== null
      ? linhaViva(
          'lucro_bruto',
          lucroBrutoParcial,
          baseAv,
          'Lucro bruto PARCIAL (receita − peças − tintas). Fecha quando a mão-de-obra direta (folha) entrar.'
        )
      : linhaAguardando('lucro_bruto', 'Depende de receita e custos diretos — aprove e produza para medir.'),

    // ── Despesas Operacionais (AO VIVO via v_dre_despesas, por período) ───
    despesas.disponivel
      ? linhaViva(
          'despesas_operacionais',
          despesas.totalFixa + despesas.totalVariavel,
          baseAv,
          despesas.totalFixa + despesas.totalVariavel > 0
            ? 'Despesas do módulo Despesas, por competência, no período selecionado.'
            : 'Sem despesas lançadas no período — lance no módulo Despesas e a linha preenche sozinha.'
        )
      : linhaAguardando(
          'despesas_operacionais',
          'Admin fixas, variáveis e comerciais vêm do módulo Despesas. ' + NOTA_TABELA_FALTA
        ),
    despesas.disponivel
      ? linhaViva('despesas_admin_fixas', despesas.totalFixa, baseAv)
      : linhaAguardando('despesas_admin_fixas', 'Despesas fixas mensais. ' + NOTA_TABELA_FALTA),
    despesas.disponivel
      ? linhaViva('despesas_variaveis', despesas.totalVariavel, baseAv)
      : linhaAguardando('despesas_variaveis', 'Despesas variáveis (caixa). ' + NOTA_TABELA_FALTA),
    // "Comerciais" segue aguardando MESMO com a fonte ligada: a tabela separa
    // só fixa × variável e o total acima JÁ inclui tudo — somar por categoria
    // de texto livre contaria o mesmo gasto duas vezes.
    linhaAguardando(
      'despesas_comerciais',
      'O total acima já inclui todas as despesas; o recorte comercial aguarda uma marcação própria (hoje só fixa × variável).'
    ),

    // ── EBITDA ────────────────────────────────────────────────────────────
    linhaAguardando(
      'ebitda',
      despesas.disponivel
        ? 'As despesas já são reais; o EBITDA fecha quando o lucro bruto fechar (mão-de-obra direta da folha).'
        : 'Depende das despesas operacionais e do lucro bruto fechado.'
    ),

    // ── Resultado antes dos impostos ──────────────────────────────────────
    linhaAguardando(
      'resultado_antes_impostos',
      'Depende do EBITDA, depreciação e resultado financeiro.'
    ),

    // ── IRPJ + CSLL ───────────────────────────────────────────────────────
    linhaAguardando(
      'impostos_lucro',
      `Padrão da planilha: ~${PREMISSAS_DRE.irpjCsllPct}% (Simples Nacional). ` + NOTA_TABELA_FALTA
    ),

    // ── Resultado Líquido (herói) ─────────────────────────────────────────
    linhaAguardando(
      'resultado_liquido',
      'O resultado líquido fecha quando deduções, folha, despesas e impostos entrarem.'
    ),
  ];

  // ── Derivados ────────────────────────────────────────────────────────────
  // Markup geral (ao vivo, aproximado): receita ÷ custos diretos conhecidos
  // (peças + tintas). Honesto enquanto a folha não entra — a nota diz "parcial".
  const custosDiretos = custoPecas + custoTintas;
  const markup = temReceita && custosDiretos > 0 ? receitaBruta / custosDiretos : null;

  const derivados: DreDerivado[] = [
    {
      chave: 'markup',
      nome: 'Markup geral',
      valor: markup,
      unidade: 'multiplo',
      aguardandoDados: markup === null,
      nota:
        markup === null
          ? 'Sem custos diretos registrados ainda.'
          : 'Parcial: receita ÷ (peças + tintas). Inclui a folha quando o CSP fechar.',
    },
    {
      chave: 'ponto_equilibrio',
      nome: 'Ponto de equilíbrio',
      valor: null,
      unidade: 'moeda',
      aguardandoDados: true,
      nota: despesas.disponivel
        ? 'As despesas fixas já são reais; falta a margem de contribuição fechar (mão-de-obra direta da folha).'
        : 'Exige despesas fixas e margem de contribuição (Despesas + folha). ' + NOTA_TABELA_FALTA,
    },
  ];

  return { linhas, derivados, baseAv, qtdOs };
}

/**
 * Carrega a DRE do PERÍODO selecionado (default: mês atual), derivada das
 * fontes JÁ existentes (v_os_margem_real + v_dre_despesas). FAIL-SOFT TOTAL:
 * jamais lança; a leitura degrada para vazio. As linhas sem fonte disponível
 * sem migrations no TEST voltam com `aguardandoDados: true`.
 *
 * Sempre devolve a estrutura contábil completa, na ordem da planilha, para a
 * tela renderizar em qualquer cenário (banco vazio, sem token, view ausente).
 */
export async function carregarDre(periodo: Periodo = 'mes_atual'): Promise<Dre> {
  // MODO DEMO: DRE completa (todas as linhas vivas) do dataset fictício. O
  // dataset é um retrato único, sem série temporal — o período não recorta
  // nada aqui (a tela demo mostra o mesmo retrato em qualquer pill).
  if (DEMO) {
    const { DRE_DEMO } = await import('@/lib/demo/dataset');
    return DRE_DEMO;
  }
  const [margem, despesas] = await Promise.all([lerMargem(periodo), lerDespesasDre(periodo)]);
  return montarDre(margem, despesas);
}

/** Ordem canônica das linhas na tela (espelha a aba 📑 DRE da planilha). */
export const ORDEM_DRE: DreChave[] = [
  'receita_bruta',
  'receita_servicos',
  'receita_pecas',
  'deducoes',
  'deducoes_iss',
  'receita_liquida',
  'csp',
  'csp_mao_de_obra',
  'csp_pecas',
  'csp_tintas',
  'lucro_bruto',
  'despesas_operacionais',
  'despesas_admin_fixas',
  'despesas_variaveis',
  'despesas_comerciais',
  'ebitda',
  'resultado_antes_impostos',
  'impostos_lucro',
  'resultado_liquido',
];
