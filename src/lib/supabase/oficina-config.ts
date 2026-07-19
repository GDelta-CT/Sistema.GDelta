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
