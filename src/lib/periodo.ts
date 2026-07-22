/**
 * Recorte de PERÍODO — a régua única de tempo das telas financeiras/comerciais
 * (DRE, Despesas, Pipeline Comercial).
 *
 * O QUE FAZ: define os períodos que o usuário escolhe nas pills (Este mês /
 * Mês passado / 90 dias / Tudo) e converte cada um num INTERVALO de datas ISO
 * (`YYYY-MM-DD`, inclusivo nas duas pontas) que as camadas de dados aplicam
 * nas queries. Funções PURAS — sem I/O, sem Supabase, sem React — para o
 * mesmo recorte valer idêntico em qualquer módulo (sem digitação dupla).
 *
 * Datas em horário LOCAL (mesmo padrão do isoData de ./supabase/fluxo.ts):
 * o dono da oficina pensa em "este mês" no fuso dele, não em UTC.
 */

/* ─────────────────────────── Identidade ──────────────────────────── */

/** Períodos disponíveis nas pills, do mais usado ao mais amplo. */
export type Periodo = 'mes_atual' | 'mes_anterior' | 'ultimos_90' | 'tudo';

/** Ordem canônica de exibição das pills. */
export const PERIODOS: Periodo[] = ['mes_atual', 'mes_anterior', 'ultimos_90', 'tudo'];

/** Rótulo curto de cada pill (apresentação). */
export const ROTULO_PERIODO: Record<Periodo, string> = {
  mes_atual: 'Este mês',
  mes_anterior: 'Mês passado',
  ultimos_90: '90 dias',
  tudo: 'Tudo',
};

/**
 * O período como FRASE minúscula, para compor títulos e legendas
 * (ex.: "Conversão · este mês", "Total de despesas · últimos 90 dias").
 */
export const FRASE_PERIODO: Record<Periodo, string> = {
  mes_atual: 'este mês',
  mes_anterior: 'mês passado',
  ultimos_90: 'últimos 90 dias',
  tudo: 'todo o período',
};

/* ─────────────────────────── Intervalo ──────────────────────────── */

/**
 * Intervalo de um período: datas ISO (`YYYY-MM-DD`) INCLUSIVAS nas duas
 * pontas. `null` = sem limite naquela ponta (o período `tudo` é null/null).
 * Para filtrar colunas DATE: `.gte(col, de).lte(col, ate)`. Para colunas
 * timestamptz (ex.: criado_em): use `.lt(col, diaSeguinte(ate))` na ponta
 * superior, senão o último dia ficaria de fora (00:00 vs. 23:59).
 */
export type IntervaloPeriodo = { de: string | null; ate: string | null };

/** Formata uma Date como ISO local `YYYY-MM-DD` (sem fuso). */
function isoData(d: Date): string {
  const ano = d.getFullYear();
  const mes = String(d.getMonth() + 1).padStart(2, '0');
  const dia = String(d.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

/**
 * Converte um período no intervalo de datas correspondente. PURA — recebe a
 * data-base como parâmetro (default: agora) para ser testável e determinística.
 *
 *  - `mes_atual`   : do dia 1º ao último dia do mês corrente.
 *  - `mes_anterior`: do dia 1º ao último dia do mês passado.
 *  - `ultimos_90`  : de (hoje − 90 dias) até hoje.
 *  - `tudo`        : sem limite (null/null) — a query não filtra.
 */
export function intervaloDoPeriodo(p: Periodo, hoje: Date = new Date()): IntervaloPeriodo {
  const ano = hoje.getFullYear();
  const mes = hoje.getMonth();

  switch (p) {
    case 'mes_atual':
      // Date(ano, mes+1, 0) = último dia do mês corrente (dia 0 do mês seguinte).
      return { de: isoData(new Date(ano, mes, 1)), ate: isoData(new Date(ano, mes + 1, 0)) };
    case 'mes_anterior':
      return { de: isoData(new Date(ano, mes - 1, 1)), ate: isoData(new Date(ano, mes, 0)) };
    case 'ultimos_90': {
      const inicio = new Date(ano, mes, hoje.getDate() - 90);
      return { de: isoData(inicio), ate: isoData(new Date(ano, mes, hoje.getDate())) };
    }
    case 'tudo':
      return { de: null, ate: null };
  }
}

/**
 * O dia seguinte a uma data ISO (`YYYY-MM-DD` → `YYYY-MM-DD`). Serve de ponta
 * superior EXCLUSIVA ao filtrar colunas timestamptz (`.lt(col, diaSeguinte(ate))`
 * cobre o dia `ate` inteiro, até 23:59:59).
 */
export function diaSeguinte(iso: string): string {
  const [ano, mes, dia] = iso.split('-').map(Number);
  return isoData(new Date(ano, mes - 1, dia + 1));
}

/**
 * Primeiro dia do mês de uma data ISO (`YYYY-MM-DD` → `YYYY-MM-01`). Casa com
 * o bucket mensal de views como `v_dre_despesas` (date_trunc('month', ...)).
 */
export function inicioDoMes(iso: string): string {
  const [ano, mes] = iso.split('-');
  return `${ano}-${mes}-01`;
}

/* ─────────────────────── Fuso da oficina (UTC-3) ─────────────────────── */

/**
 * Fuso oficial do produto: as oficinas do piloto ficam em Sergipe/SP (UTC-3;
 * o Brasil não tem horário de verão desde 2019). Centralizado aqui para o dia
 * em que isso virar configuração por oficina.
 */
export const FUSO_OFICINA = '-03:00';
const TIMEZONE_OFICINA = 'America/Maceio';

/**
 * Converte uma data ISO local (`YYYY-MM-DD`) na PONTA de comparação para
 * colunas `timestamptz`: `2026-07-31` → `2026-07-31T00:00:00-03:00`. Sem o
 * offset explícito o banco compara em UTC — e um registro criado às 22h local
 * (01h UTC do dia seguinte) migraria de mês na virada.
 * Uso: `.gte(col, pontaLocal(de))` e `.lt(col, pontaLocal(diaSeguinte(ate)))`.
 */
export function pontaLocal(isoDia: string): string {
  return `${isoDia}T00:00:00${FUSO_OFICINA}`;
}

/**
 * Data local (`YYYY-MM-DD`, fuso da oficina) de um timestamp ISO/UTC. Para
 * ancorar comparações EM MEMÓRIA (ex.: `data_entrega_real` gravada em UTC) no
 * mesmo calendário do período local — determinístico em qualquer máquina,
 * independente do fuso do navegador.
 */
export function dataLocalDoTimestamp(ts: string): string {
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return ts.slice(0, 10);
  // en-CA formata YYYY-MM-DD; timeZone fixa o calendário da oficina.
  return d.toLocaleDateString('en-CA', { timeZone: TIMEZONE_OFICINA });
}
