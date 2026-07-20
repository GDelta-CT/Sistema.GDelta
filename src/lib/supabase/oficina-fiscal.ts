/**
 * Camada de dados da CONFIG FISCAL da oficina (colunas fiscais de public.oficinas,
 * migration 0026). São os dados MUNICIPAIS que a NFS-e exige do prestador além do
 * tomador: CNPJ, inscrição municipal, município IBGE, item da lista de serviço,
 * alíquota ISS, etc.
 *
 * IMPORTANTE (segurança): estes campos NÃO são segredo — podem ir ao client e
 * ser editados na UI. O que é segredo é o TOKEN do agregador (FISCAL_FOCUS_TOKEN),
 * que vive SÓ no servidor e nunca passa por aqui.
 *
 * Padrão idêntico ao resto da camada: FetchState + withTimeout + traduzirErro,
 * RLS por oficina (a policy oficinas_update_admin autoriza dono/gerente a editar),
 * e cast manual via QueryResult. O oficina_id vem do JWT — nunca do formulário.
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';
import { traduzirErro, type FetchState } from './clientes';
import type { AmbienteFiscal } from '@/lib/fiscal/types';

/** Config fiscal do prestador (a oficina). Espelha as colunas da 0026. */
export type ConfigFiscal = {
  cnpj: string | null;
  razao_social: string | null;
  inscricao_municipal: string | null;
  /** Código IBGE do município do prestador (7 dígitos). */
  municipio_ibge: string | null;
  /** Item da lista de serviços LC 116/2003 (ex.: "14.01"). */
  item_lista_servico: string | null;
  codigo_tributario_municipio: string | null;
  aliquota_iss_pct: number | null;
  iss_retido: boolean;
  discriminacao_padrao: string | null;
  fiscal_ambiente: AmbienteFiscal;
};

const COLS =
  'cnpj, razao_social, inscricao_municipal, municipio_ibge, item_lista_servico, codigo_tributario_municipio, aliquota_iss_pct, iss_retido, discriminacao_padrao, fiscal_ambiente';

const TIMEOUT_MS = 8000;

type QueryResult<T> = { data: T | null; error: { message: string } | null };
type OficinaIdRow = { id: string };
type ConfigFiscalRow = {
  cnpj: string | null;
  razao_social: string | null;
  inscricao_municipal: string | null;
  municipio_ibge: string | null;
  item_lista_servico: string | null;
  codigo_tributario_municipio: string | null;
  aliquota_iss_pct: number | string | null;
  iss_retido: boolean | null;
  discriminacao_padrao: string | null;
  fiscal_ambiente: string | null;
};

/** Config fiscal fictícia do modo demonstração (não persiste). */
const CONFIG_DEMO: ConfigFiscal = {
  cnpj: '12.345.678/0001-90',
  razao_social: 'Auto Premium Demo LTDA',
  inscricao_municipal: '0000000',
  municipio_ibge: '3550308',
  item_lista_servico: '14.01',
  codigo_tributario_municipio: '1401',
  aliquota_iss_pct: 5,
  iss_retido: false,
  discriminacao_padrao: 'Serviços de funilaria e pintura automotiva.',
  fiscal_ambiente: 'homologacao',
};

function withTimeout<T>(promise: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Conexão demorou demais. Verifique a internet.')), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

function migracaoAusente(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('inscricao_municipal') ||
    lower.includes('municipio_ibge') ||
    lower.includes('fiscal_ambiente') ||
    lower.includes('schema cache') ||
    lower.includes('42703')
  );
}

function normalizarTexto(v: string | null | undefined): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  return t.length === 0 ? null : t;
}

function normalizarAliquota(v: number | string | null): number | null {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  if (!Number.isFinite(n)) return null;
  return Math.round(Math.max(0, Math.min(100, n)) * 100) / 100;
}

function normalizarAmbiente(v: string | null | undefined): AmbienteFiscal {
  return v === 'producao' ? 'producao' : 'homologacao';
}

/** Converte a linha crua do banco no tipo público, com defaults seguros. */
function daLinha(row: ConfigFiscalRow): ConfigFiscal {
  return {
    cnpj: normalizarTexto(row.cnpj),
    razao_social: normalizarTexto(row.razao_social),
    inscricao_municipal: normalizarTexto(row.inscricao_municipal),
    municipio_ibge: normalizarTexto(row.municipio_ibge),
    item_lista_servico: normalizarTexto(row.item_lista_servico),
    codigo_tributario_municipio: normalizarTexto(row.codigo_tributario_municipio),
    aliquota_iss_pct: normalizarAliquota(row.aliquota_iss_pct),
    iss_retido: row.iss_retido === true,
    discriminacao_padrao: normalizarTexto(row.discriminacao_padrao),
    fiscal_ambiente: normalizarAmbiente(row.fiscal_ambiente),
  };
}

/**
 * Lê a config fiscal da própria oficina (RLS). Sempre devolve 'success' com a
 * config (campos vazios viram null) — a UI trata "vazio" como "ainda a preencher".
 */
export async function obterConfigFiscal(): Promise<FetchState<ConfigFiscal>> {
  if (DEMO) return { status: 'success', data: CONFIG_DEMO };
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('oficinas').select(COLS).maybeSingle()
    )) as QueryResult<ConfigFiscalRow>;
    if (error) {
      if (migracaoAusente(error.message)) {
        return { status: 'error', message: 'Config fiscal disponível após aplicar a migration 0026 no TESTE.' };
      }
      return { status: 'error', message: traduzirErro(error.message) };
    }
    if (!data) return { status: 'error', message: 'Não foi possível identificar a oficina da sessão.' };
    return { status: 'success', data: daLinha(data) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/**
 * Persiste a config fiscal (RLS: dono/gerente). O oficina_id nunca vem do
 * formulário — resolvemos a única oficina visível pela RLS como filtro de
 * defesa em profundidade. Em DEMO retorna a config sem gravar.
 */
export async function salvarConfigFiscal(input: ConfigFiscal): Promise<FetchState<ConfigFiscal>> {
  const patch = {
    cnpj: normalizarTexto(input.cnpj),
    razao_social: normalizarTexto(input.razao_social),
    inscricao_municipal: normalizarTexto(input.inscricao_municipal),
    municipio_ibge: normalizarTexto(input.municipio_ibge),
    item_lista_servico: normalizarTexto(input.item_lista_servico),
    codigo_tributario_municipio: normalizarTexto(input.codigo_tributario_municipio),
    aliquota_iss_pct: normalizarAliquota(input.aliquota_iss_pct),
    iss_retido: input.iss_retido === true,
    discriminacao_padrao: normalizarTexto(input.discriminacao_padrao),
    fiscal_ambiente: normalizarAmbiente(input.fiscal_ambiente),
  };

  if (DEMO) return { status: 'success', data: { ...patch } };

  try {
    const { data: oficina, error: oficinaError } = (await withTimeout(
      getSupabase().from('oficinas').select('id').maybeSingle()
    )) as QueryResult<OficinaIdRow>;
    if (oficinaError || !oficina) {
      return { status: 'error', message: 'Não foi possível identificar a oficina da sessão.' };
    }

    const { data, error } = (await withTimeout(
      getSupabase().from('oficinas').update(patch).eq('id', oficina.id).select(COLS).single()
    )) as QueryResult<ConfigFiscalRow>;
    if (error) {
      if (migracaoAusente(error.message)) {
        return { status: 'error', message: 'Config fiscal disponível após aplicar a migration 0026 no TESTE.' };
      }
      const lower = error.message.toLowerCase();
      if (lower.includes('permission') || lower.includes('policy') || lower.includes('rls') || lower.includes('denied')) {
        return { status: 'error', message: 'Somente dono ou gerente pode alterar a config fiscal.' };
      }
      if (lower.includes('check')) {
        return { status: 'error', message: 'Ambiente fiscal inválido (use homologação ou produção).' };
      }
      return { status: 'error', message: traduzirErro(error.message) };
    }
    if (!data) return { status: 'error', message: 'Não foi possível salvar a config fiscal.' };
    return { status: 'success', data: daLinha(data) };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}
