/**
 * Preferências administrativas da oficina.
 *
 * A oficina é escolhida exclusivamente pela RLS através do `oficina_id` do JWT;
 * o cliente nunca envia um tenant id. A leitura é fail-soft para manter o
 * orçamento operacional antes da migration 0023.
 */

import { DEMO } from '@/lib/demo/mode';
import { getSupabase } from './client';
import type { FetchState } from './clientes';

export const MARGEM_MINIMA_PADRAO_PCT = 15;

type QueryResult<T> = { data: T | null; error: { message: string } | null };
type OficinaMargemRow = { margem_minima_pct: number | string };
type OficinaIdRow = { id: string };

const TIMEOUT_MS = 8000;
function withTimeout<T>(promise: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Conexão demorou demais. Verifique a internet.')), ms);
    Promise.resolve(promise).then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); }
    );
  });
}

function normalizarPct(value: number): number {
  if (!Number.isFinite(value)) return MARGEM_MINIMA_PADRAO_PCT;
  return Math.round(Math.max(0, Math.min(100, value)) * 100) / 100;
}

function migracaoAusente(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('margem_minima_pct') || lower.includes('schema cache') || lower.includes('42703');
}

/** Coluna saldo_inicial_caixa ausente (migration 0029 ainda não aplicada). */
function saldoInicialAusente(message: string): boolean {
  const lower = message.toLowerCase();
  return lower.includes('saldo_inicial_caixa') || lower.includes('schema cache') || lower.includes('42703');
}

type OficinaNomeRow = { nome: string | null };

/**
 * Lê o NOME da própria oficina (RLS resolve o tenant pelo JWT) — usado para
 * assinar a mensagem de WhatsApp da proposta. Fail-soft: qualquer falha → null
 * (a mensagem sai sem assinatura, nunca quebra o envio).
 */
export async function obterOficinaNome(): Promise<string | null> {
  if (DEMO) return 'Oficina Demonstração';
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('oficinas').select('nome').maybeSingle()
    )) as QueryResult<OficinaNomeRow>;
    if (error || !data?.nome) return null;
    const nome = String(data.nome).trim();
    return nome.length > 0 ? nome : null;
  } catch {
    return null;
  }
}

/** Lê o piso da própria oficina. Falha/coluna ausente → padrão seguro de 15%. */
export async function obterMargemMinimaPct(): Promise<number> {
  if (DEMO) return MARGEM_MINIMA_PADRAO_PCT;
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('oficinas').select('margem_minima_pct').maybeSingle()
    )) as QueryResult<OficinaMargemRow>;
    if (error || !data) return MARGEM_MINIMA_PADRAO_PCT;
    return normalizarPct(Number(data.margem_minima_pct));
  } catch {
    return MARGEM_MINIMA_PADRAO_PCT;
  }
}

/* ─────────────────────── Saldo inicial de caixa (0029) ─────────────────────── */

type OficinaSaldoRow = { saldo_inicial_caixa: number | string };

/**
 * Normaliza o saldo inicial: número finito com 2 casas. PODE ser negativo
 * (conta estourada é realidade de oficina — proibir mentiria o caixa).
 */
function normalizarSaldo(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

/**
 * Lê o saldo inicial de caixa da própria oficina (RLS resolve o tenant pelo
 * JWT). FAIL-SOFT no padrão de obterMargemMinimaPct: coluna ausente (migration
 * 0029 não aplicada), erro ou timeout → 0 — o mesmo comportamento de hoje
 * (projeção parte de zero), nunca um erro na tela.
 */
export async function obterSaldoInicialCaixa(): Promise<number> {
  // MODO DEMO: o dataset não define saldo de caixa — 0 honesto (sem inventar).
  if (DEMO) return 0;
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('oficinas').select('saldo_inicial_caixa').maybeSingle()
    )) as QueryResult<OficinaSaldoRow>;
    if (error || !data) return 0;
    return normalizarSaldo(Number(data.saldo_inicial_caixa));
  } catch {
    return 0;
  }
}

/**
 * Persiste o saldo inicial de caixa. A RLS oficinas_update_admin (0023)
 * autoriza somente dono e gerente — demais papéis recebem erro do banco, mesmo
 * chamando a função fora da UI; aqui só traduzimos a recusa em mensagem honesta.
 */
export async function salvarSaldoInicialCaixa(value: number): Promise<FetchState<number>> {
  const saldo_inicial_caixa = normalizarSaldo(value);
  if (DEMO) return { status: 'error', message: 'Modo demonstração: dados fictícios não são salvos.' };
  try {
    // Resolve a única oficina visível pela RLS (defesa em profundidade; o id
    // nunca vem do formulário) — mesmo desenho de salvarMargemMinimaPct.
    const { data: oficina, error: oficinaError } = (await withTimeout(
      getSupabase().from('oficinas').select('id').maybeSingle()
    )) as QueryResult<OficinaIdRow>;
    if (oficinaError || !oficina) {
      return { status: 'error', message: 'Não foi possível identificar a oficina da sessão.' };
    }
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('oficinas')
        .update({ saldo_inicial_caixa })
        .eq('id', oficina.id)
        .select('saldo_inicial_caixa')
        .single()
    )) as QueryResult<OficinaSaldoRow>;
    if (error) {
      if (saldoInicialAusente(error.message)) {
        return { status: 'error', message: 'Configuração disponível após aplicar a migration 0029 no TESTE.' };
      }
      const lower = error.message.toLowerCase();
      // Recusa da RLS aparece de duas formas: mensagem de policy (WITH CHECK) ou
      // 0 linhas atualizadas (USING não casou → .single() falha em coerção).
      // Como o SELECT do id acima FUNCIONOU (todos os papéis leem a oficina),
      // 0 linhas no UPDATE significa exatamente "papel sem permissão".
      if (
        lower.includes('permission') || lower.includes('policy') || lower.includes('rls') ||
        lower.includes('pgrst116') || lower.includes('0 rows') || lower.includes('coerce')
      ) {
        return { status: 'error', message: 'Somente dono ou gerente pode alterar o saldo inicial de caixa.' };
      }
      return { status: 'error', message: 'Não foi possível salvar o saldo inicial de caixa.' };
    }
    if (!data) return { status: 'error', message: 'Não foi possível salvar o saldo inicial de caixa.' };
    return { status: 'success', data: normalizarSaldo(Number(data.saldo_inicial_caixa)) };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Não foi possível salvar o saldo inicial de caixa.',
    };
  }
}

/**
 * Persiste somente a preferência permitida. A RLS da 0023 autoriza dono e
 * gerente; demais papéis recebem erro, mesmo que tentem chamar a função fora da UI.
 */
export async function salvarMargemMinimaPct(value: number): Promise<FetchState<number>> {
  const margem_minima_pct = normalizarPct(value);
  if (DEMO) return { status: 'success', data: margem_minima_pct };
  try {
    // Primeiro resolve a única oficina visível pela RLS. O id retornado serve
    // apenas como filtro de defesa em profundidade; nunca vem do formulário.
    const { data: oficina, error: oficinaError } = (await withTimeout(
      getSupabase().from('oficinas').select('id').maybeSingle()
    )) as QueryResult<OficinaIdRow>;
    if (oficinaError || !oficina) {
      return { status: 'error', message: 'Não foi possível identificar a oficina da sessão.' };
    }
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('oficinas')
        .update({ margem_minima_pct })
        .eq('id', oficina.id)
        .select('margem_minima_pct')
        .single()
    )) as QueryResult<OficinaMargemRow>;
    if (error) {
      if (migracaoAusente(error.message)) {
        return { status: 'error', message: 'Configuração disponível após aplicar a migration 0023 no TESTE.' };
      }
      const lower = error.message.toLowerCase();
      if (lower.includes('permission') || lower.includes('policy') || lower.includes('rls')) {
        return { status: 'error', message: 'Somente dono ou gerente pode alterar o piso de margem.' };
      }
      return { status: 'error', message: 'Não foi possível salvar o piso de margem.' };
    }
    if (!data) return { status: 'error', message: 'Não foi possível salvar o piso de margem.' };
    return { status: 'success', data: normalizarPct(Number(data.margem_minima_pct)) };
  } catch (error) {
    return {
      status: 'error',
      message: error instanceof Error ? error.message : 'Não foi possível salvar o piso de margem.',
    };
  }
}
