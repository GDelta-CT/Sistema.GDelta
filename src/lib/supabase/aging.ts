/**
 * Camada de dados do Aging — idade de recebíveis e pagáveis (aba 📅 Aging da
 * Planilha-Sistema GDelta v2.0).
 *
 * O QUE FAZ: lê a view `v_aging` (migration 0019) — recebíveis + pagáveis EM
 * ABERTO, cada título já classificado pelo banco numa faixa de idade pela
 * distância de hoje ao vencimento (`a_vencer | 1-30 | 31-60 | 60+`). Aqui só
 * AGREGAMOS: por lado (receber × pagar) × faixa, somando valor e contando
 * títulos, mais o total de cada lado. O banco faz a classificação; o app só
 * organiza e apresenta — sem recriar a regra de faixa (sem digitação dupla).
 *
 * FAIL-SOFT com LEITURA HONESTA (padrão ./fluxo.ts e ./fornecedores.ts): este
 * módulo NUNCA lança, mas distingue os três cenários de aging zerado:
 *  - FONTE AUSENTE (view `v_aging` inexistente — 0019 não aplicada) →
 *    `aguardandoDados: true`, estado vazio honesto;
 *  - ERRO TRANSITÓRIO (timeout/rede/token) → `erroTransitorio: true`, e a tela
 *    diz "não foi possível atualizar" com nova tentativa — NUNCA afirma "ainda
 *    não há títulos" sobre um zero que não é real (informação financeira);
 *  - VAZIO REAL (view ok, zero títulos em aberto) → `aguardandoDados: true`,
 *    estado vazio honesto.
 *
 * O oficina_id NUNCA é enviado — a RLS isola por oficina via JWT (a view tem
 * security_invoker, herda a RLS das tabelas base).
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';

/* ─────────────────────────── Identidade das faixas ───────────────────────── */

/**
 * Faixa de idade de um título, EXATAMENTE como a view `v_aging` rotula. Ordem
 * crescente de severidade: a vencer (saudável) → 60+ (perigo / provisão alta).
 */
export type FaixaAging = 'a_vencer' | '1-30' | '31-60' | '60+';

/** Lado do Aging: o que a oficina vai RECEBER × o que vai PAGAR. */
export type LadoAging = 'receber' | 'pagar';

/** Ordem canônica das faixas na tela (da mais saudável à mais crítica). */
export const ORDEM_FAIXAS: FaixaAging[] = ['a_vencer', '1-30', '31-60', '60+'];

/** Ordem canônica dos lados na tela (recebíveis primeiro). */
export const ORDEM_LADOS: LadoAging[] = ['receber', 'pagar'];

/**
 * Severidade de cada faixa — diz à tela o tom do semáforo, sem cor crua aqui:
 *  - `a_vencer` : neutro/saudável (ainda no prazo).
 *  - `1-30`     : atenção leve (começou a vencer).
 *  - `31-60`    : atenção forte (atraso relevante).
 *  - `60+`      : perigo (provisão de risco alta).
 */
export type SeveridadeFaixa = 'saudavel' | 'atencao' | 'alerta' | 'perigo';

/** Mapa faixa → severidade (a tela traduz severidade em tom/cor). */
export const SEVERIDADE_FAIXA: Record<FaixaAging, SeveridadeFaixa> = {
  a_vencer: 'saudavel',
  '1-30': 'atencao',
  '31-60': 'alerta',
  '60+': 'perigo',
};

/** Rótulo PT-BR de cada faixa (apresentação). */
export const ROTULO_FAIXA: Record<FaixaAging, string> = {
  a_vencer: 'A vencer',
  '1-30': '1–30 dias',
  '31-60': '31–60 dias',
  '60+': '60+ dias',
};

/**
 * Linha de apoio de cada faixa, POR LADO — a ação sugerida muda de dono:
 *  - `receber`: o dinheiro é da oficina → a ação é COBRAR o cliente;
 *  - `pagar`: a dívida é da PRÓPRIA oficina → a ação é PRIORIZAR/NEGOCIAR o
 *    pagamento (nunca "cobrar", que trataria a dívida como crédito).
 */
export const AJUDA_FAIXA: Record<LadoAging, Record<FaixaAging, string>> = {
  receber: {
    a_vencer: 'Dentro do prazo — vence hoje ou no futuro.',
    '1-30': 'Vencido há até 30 dias — cobre o cliente logo.',
    '31-60': 'Vencido entre 31 e 60 dias — intensifique a cobrança; risco crescendo.',
    '60+': 'Vencido há mais de 60 dias — provisão de risco alta.',
  },
  pagar: {
    a_vencer: 'Dentro do prazo — vence hoje ou no futuro.',
    '1-30': 'Vencido há até 30 dias — priorize este pagamento ou renegocie o prazo.',
    '31-60': 'Vencido entre 31 e 60 dias — negocie antes de juros e multa crescerem.',
    '60+': 'Vencido há mais de 60 dias — dívida crítica; renegocie com o fornecedor.',
  },
};

/** Rótulo PT-BR de cada lado. */
export const ROTULO_LADO: Record<LadoAging, string> = {
  receber: 'A receber',
  pagar: 'A pagar',
};

/* ─────────────────────────── Estrutura do resultado ──────────────────────── */

/** Agregado de uma faixa: total em R$, nº de títulos e participação no lado. */
export type FaixaResultado = {
  faixa: FaixaAging;
  /** Soma dos valores dos títulos desta faixa (R$). */
  total: number;
  /** Quantidade de títulos nesta faixa. */
  qtd: number;
  /** Participação desta faixa no total do lado (0–100), `null` se o lado é zero. */
  pctDoLado: number | null;
};

/** Agregado de um lado (receber|pagar): as 4 faixas + os totais do lado. */
export type LadoResultado = {
  lado: LadoAging;
  /** As 4 faixas, sempre na ORDEM_FAIXAS (mesmo zeradas). */
  faixas: FaixaResultado[];
  /** Total geral do lado (soma das 4 faixas), em R$. */
  total: number;
  /** Total de títulos do lado. */
  qtd: number;
  /**
   * Provisão de risco: soma das faixas vencidas (1-30, 31-60, 60+) — o que NÃO
   * está mais "a vencer". A leitura honesta de risco do lado.
   */
  vencido: number;
  /** Total vencido há mais de 60 dias (a faixa de perigo), em R$. */
  perigo: number;
};

/** O Aging inteiro: os dois lados + flag honesta de "aguardando dados". */
export type Aging = {
  /** Os dois lados (receber, pagar), sempre na ORDEM_LADOS. */
  lados: LadoResultado[];
  /**
   * `true` quando a fonte (`v_aging`) ainda não está disponível sem aplicar a
   * migration 0019 no TEST, OU quando não há NENHUM título em aberto. A tela
   * mostra "aguardando dados", não um erro. (Sem títulos = nada para envelhecer
   * ainda; o estado vazio honesto cobre os dois casos.) Fica `false` num erro
   * transitório — nesse caso quem manda é `erroTransitorio`.
   */
  aguardandoDados: boolean;
  /**
   * `true` quando a leitura falhou por motivo TRANSITÓRIO (timeout/rede/token):
   * o zero NÃO é vazio real — a tela deve dizer "não foi possível atualizar",
   * jamais "ainda não há títulos". OPCIONAL porque o dataset demo monta Aging
   * sem ele; `carregarAging` sempre preenche.
   */
  erroTransitorio?: boolean;
  /** Total de títulos em aberto lidos da view (transparência da medição). */
  qtdTitulos: number;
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
 * Linha mínima da view `v_aging` (migration 0019). `lado` e `faixa` chegam já
 * classificados pelo banco; `valor` pode vir como string do PostgREST → sempre
 * `Number()`. Lemos só o necessário para agregar — não trazemos descrição/datas.
 */
type AgingLinha = {
  lado: LadoAging;
  faixa: FaixaAging;
  valor: number;
};

/**
 * Código/texto PostgREST de relação/coluna inexistente (objeto não criado).
 * DELIBERADAMENTE estreito (achado M2 da revisão): 'relation'/'not exist'
 * soltos casariam "permission denied for relation X" e erro de grant viraria
 * "aguardando dados" — o zero desonesto de volta.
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
 * Resultado da leitura — três cenários distintos de aging zerado:
 *  - `fonteAusente`: a view não existe (0019 não aplicada) → "aguardando dados";
 *  - `erroTransitorio`: timeout/rede/token/erro inesperado → "tente de novo"
 *    (NUNCA "ainda não há títulos": o zero de erro não é zero real);
 *  - ambos `false` com linhas vazias: vazio REAL (view ok, sem títulos).
 */
type LeituraAging = {
  linhas: AgingLinha[];
  fonteAusente: boolean;
  erroTransitorio: boolean;
};

/**
 * Lê a view de aging — fail-soft com leitura honesta: nunca lança; distingue
 * fonte ausente × erro transitório × vazio real (padrão ./fluxo.ts).
 */
async function lerAging(): Promise<LeituraAging> {
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('v_aging').select('lado, faixa, valor')
    )) as QueryResult<AgingLinha[]>;
    if (error) {
      // Só a classificação de fonte ausente usa o texto do PostgREST — o caminho
      // feliz não depende de parse. Qualquer outro erro é transitório: o zero
      // NÃO é "sem títulos", a tela pede nova tentativa.
      if (ehFonteAusente(error.message)) {
        return { linhas: [], fonteAusente: true, erroTransitorio: false };
      }
      return { linhas: [], fonteAusente: false, erroTransitorio: true };
    }
    // Sucesso: `data` vazio = vazio REAL (view existe, sem títulos em aberto).
    if (!data) return { linhas: [], fonteAusente: false, erroTransitorio: false };
    return { linhas: data, fonteAusente: false, erroTransitorio: false };
  } catch {
    // Timeout / rede / token: falha TRANSITÓRIA — pedir nova tentativa.
    return { linhas: [], fonteAusente: false, erroTransitorio: true };
  }
}

/* ───────────────────────────── Montagem do Aging ─────────────────────────── */

/** Soma segura (PostgREST pode devolver número como string). */
function num(v: number): number {
  return Number.isFinite(Number(v)) ? Number(v) : 0;
}

/** Faixas vencidas (entram na provisão de risco) — tudo que não é "a vencer". */
const FAIXAS_VENCIDAS: ReadonlySet<FaixaAging> = new Set(['1-30', '31-60', '60+']);

/** Monta o agregado de um lado a partir das linhas já filtradas por lado. */
function montarLado(lado: LadoAging, linhas: AgingLinha[]): LadoResultado {
  // Acumula por faixa (R$ e contagem), aceitando só as faixas conhecidas.
  const acc = new Map<FaixaAging, { total: number; qtd: number }>();
  for (const f of ORDEM_FAIXAS) acc.set(f, { total: 0, qtd: 0 });

  for (const l of linhas) {
    const slot = acc.get(l.faixa);
    if (!slot) continue; // faixa desconhecida: ignora (fail-soft, não quebra)
    slot.total += num(l.valor);
    slot.qtd += 1;
  }

  const total = ORDEM_FAIXAS.reduce((a, f) => a + (acc.get(f)?.total ?? 0), 0);
  const qtd = ORDEM_FAIXAS.reduce((a, f) => a + (acc.get(f)?.qtd ?? 0), 0);

  const faixas: FaixaResultado[] = ORDEM_FAIXAS.map((faixa) => {
    const slot = acc.get(faixa) ?? { total: 0, qtd: 0 };
    return {
      faixa,
      total: slot.total,
      qtd: slot.qtd,
      pctDoLado: total > 0 ? (slot.total / total) * 100 : null,
    };
  });

  const vencido = ORDEM_FAIXAS.filter((f) => FAIXAS_VENCIDAS.has(f)).reduce(
    (a, f) => a + (acc.get(f)?.total ?? 0),
    0
  );
  const perigo = acc.get('60+')?.total ?? 0;

  return { lado, faixas, total, qtd, vencido, perigo };
}

/** Monta o Aging inteiro a partir da leitura honesta da view. */
function montarAging(leitura: LeituraAging): Aging {
  const { linhas } = leitura;
  const lados: LadoResultado[] = ORDEM_LADOS.map((lado) =>
    montarLado(
      lado,
      linhas.filter((l) => l.lado === lado)
    )
  );

  const qtdTitulos = linhas.length;

  return {
    lados,
    // Sem nenhuma linha E sem erro: ou a view não existe (0019 não aplicada) ou
    // não há título em aberto — estado vazio honesto. Num erro transitório o
    // zero NÃO é vazio real: quem manda é `erroTransitorio` (a tela pede nova
    // tentativa em vez de afirmar "ainda não há títulos").
    aguardandoDados: !leitura.erroTransitorio && qtdTitulos === 0,
    erroTransitorio: leitura.erroTransitorio,
    qtdTitulos,
  };
}

/**
 * Carrega o Aging inteiro a partir da view `v_aging`. FAIL-SOFT com leitura
 * honesta: jamais lança. Quando a fonte ainda não existe (0019 sem aplicar no
 * TEST) ou não há títulos em aberto, devolve a estrutura completa com os dois
 * lados zerados e `aguardandoDados: true`; quando a leitura falha por rede/
 * timeout, devolve `erroTransitorio: true` — a tela pede nova tentativa em vez
 * de afirmar "ainda não há títulos".
 *
 * Sempre devolve os dois lados com as 4 faixas, para a tela renderizar em
 * qualquer cenário (banco vazio, sem token, view ausente, erro transitório).
 */
export async function carregarAging(): Promise<Aging> {
  // MODO DEMO: aging dos dois lados (receber × pagar) por faixa, do dataset.
  if (DEMO) {
    const { AGING_DEMO } = await import('@/lib/demo/dataset');
    return AGING_DEMO;
  }
  return montarAging(await lerAging());
}
