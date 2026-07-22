/**
 * Camada de dados do módulo Veículo (Fase 1).
 * Mesmo padrão do Clientes. oficina_id é auto-preenchido pelo trigger (JWT);
 * a RLS isola por oficina. Placa normalizada em maiúsculas (única por oficina).
 */

import { getSupabase } from './client';
import { DEMO } from '@/lib/demo/mode';
import type { FetchState } from './clientes';

export type Veiculo = {
  id: string;
  cliente_id: string | null;
  placa: string;
  marca: string | null;
  modelo: string | null;
  ano_modelo: string | null;
  combustivel: string | null;
  cor: string | null;
  chassi: string | null;
  renavam: string | null;
  fipe_codigo: string | null;
  fipe_valor: number | null;
  criado_em: string;
};

export type VeiculoComCliente = Veiculo & { cliente: { nome: string } | null };

const TIMEOUT_MS = 8000;
const COLS = 'id, cliente_id, placa, marca, modelo, ano_modelo, combustivel, cor, chassi, renavam, fipe_codigo, fipe_valor, criado_em';
const COLS_COM_CLIENTE = `${COLS}, cliente:clientes(nome)`;

function withTimeout<T>(promise: PromiseLike<T>, ms = TIMEOUT_MS): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Conexão demorou demais. Verifique a internet.')), ms);
    Promise.resolve(promise).then(
      (v) => { clearTimeout(timer); resolve(v); },
      (e) => { clearTimeout(timer); reject(e); }
    );
  });
}

function traduzirErro(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes('duplicate') || m.includes('unique') || m.includes('23505')) return 'Já existe um veículo com essa placa nesta oficina.';
  if (m.includes('jwt') || m.includes('invalid api key')) return 'Sessão inválida. Faça login de novo.';
  if (m.includes('permission') || m.includes('rls') || m.includes('policy') || m.includes('denied')) return 'Sem permissão para esta ação.';
  if (m.includes('network') || m.includes('fetch')) return 'Sem conexão com o servidor.';
  return msg;
}

/** Maiúsculas + só letras/números (ABC1D23 / ABC1234). */
export function normalizarPlaca(crua: string): string {
  return (crua || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

// A coluna `placa` é varchar(8) no banco (migration 0004). Validar AQUI evita
// que um insert/update estoure o limite e devolva erro cru do Postgres em inglês.
const PLACA_MIN = 7;
const PLACA_MAX = 8;

/** Valida a placa JÁ normalizada. Devolve a mensagem de erro em PT-BR, ou null se ok. */
function validarPlaca(placa: string): string | null {
  if (placa.length < PLACA_MIN) return 'Placa inválida (confira os 7 caracteres).';
  if (placa.length > PLACA_MAX) return `Placa inválida: no máximo ${PLACA_MAX} letras e números (você digitou ${placa.length}).`;
  return null;
}

/** Chassi (VIN): maiúsculas, só letras/números, no máx. 17 caracteres. */
export function normalizarChassi(s: string): string {
  return (s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 17);
}

/** RENAVAM: só dígitos, no máx. 11 caracteres. */
export function normalizarRenavam(s: string): string {
  return (s || '').replace(/\D/g, '').slice(0, 11);
}

/** Hint suave: chassi (VIN) costuma ter exatamente 17 caracteres alfanuméricos. Nunca bloqueia. */
export function chassiPareceValido(s: string): boolean {
  return /^[A-Z0-9]{17}$/.test(normalizarChassi(s));
}

type QueryResult<T> = { data: T | null; error: { message: string } | null };

export async function listarVeiculos(): Promise<FetchState<VeiculoComCliente[]>> {
  // MODO DEMO: frota fictícia já com o nome do cliente resolvido (join).
  if (DEMO) {
    const { VEICULOS_DEMO } = await import('@/lib/demo/dataset');
    return VEICULOS_DEMO.length === 0 ? { status: 'empty' } : { status: 'success', data: VEICULOS_DEMO };
  }
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('veiculos').select(COLS_COM_CLIENTE).order('criado_em', { ascending: false })
    )) as QueryResult<VeiculoComCliente[]>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data || data.length === 0) return { status: 'empty' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/** Busca-antes-de-criar: procura um veículo pela placa (já normalizada). */
export async function buscarVeiculoPorPlaca(placaCrua: string): Promise<FetchState<Veiculo | null>> {
  const placa = normalizarPlaca(placaCrua);
  const erroPlaca = validarPlaca(placa);
  if (erroPlaca) return { status: 'error', message: erroPlaca };
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('veiculos').select(COLS).eq('placa', placa).maybeSingle()
    )) as QueryResult<Veiculo>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    return { status: 'success', data: data ?? null };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

/** Dados de veículo vindos do provedor externo de placa (via nossa rota /api/placa). */
export type PlacaExterna = {
  marca: string | null;
  modelo: string | null;
  ano_modelo: string | null;
  cor: string | null;
  chassi: string | null;
  combustivel: string | null;
  fipe_valor: number | null;
};

/**
 * Busca os dados do veículo PELA PLACA num provedor externo (via nossa rota de
 * servidor, que guarda a chave). "Menos digitação": preenche marca/modelo/ano/
 * cor/chassi sozinho. `nao_configurado` = a chave da API ainda não foi posta no
 * .env (a UI segue no manual, sem erro). Em DEMO não chama serviço externo.
 */
export async function buscarPlacaExterna(
  placaCrua: string
): Promise<
  | { status: 'success'; data: PlacaExterna }
  | { status: 'empty' }
  | { status: 'nao_configurado' }
  | { status: 'error'; message: string }
> {
  const placa = normalizarPlaca(placaCrua);
  const erroPlaca = validarPlaca(placa);
  if (erroPlaca) return { status: 'error', message: erroPlaca };
  if (DEMO) return { status: 'nao_configurado' };
  try {
    const resp = await withTimeout(fetch(`/api/placa?placa=${encodeURIComponent(placa)}`));
    const j = (await resp.json()) as
      | { status: 'success'; data: PlacaExterna }
      | { status: 'empty' }
      | { status: 'nao_configurado' }
      | { status: 'error'; message?: string };
    if (j.status === 'success') return { status: 'success', data: j.data };
    if (j.status === 'empty') return { status: 'empty' };
    if (j.status === 'nao_configurado') return { status: 'nao_configurado' };
    return { status: 'error', message: j.message ?? 'Não foi possível consultar a placa.' };
  } catch {
    return { status: 'error', message: 'Não foi possível consultar a placa agora.' };
  }
}

export type VeiculoInput = {
  placa: string;
  cliente_id?: string | null;
  marca?: string | null;
  modelo?: string | null;
  ano_modelo?: string | null;
  combustivel?: string | null;
  cor?: string | null;
  chassi?: string | null;
  renavam?: string | null;
  fipe_codigo?: string | null;
  fipe_valor?: number | null;
};

export async function criarVeiculo(input: VeiculoInput): Promise<FetchState<Veiculo>> {
  const placa = normalizarPlaca(input.placa);
  const erroPlaca = validarPlaca(placa);
  if (erroPlaca) return { status: 'error', message: erroPlaca };
  // REGRA DO FUNDADOR: todo carro nasce amarrado a um cliente — sem dono não há
  // como saber de quem é o carro no pátio. Validação no ponto único de criação.
  if (!input.cliente_id) return { status: 'error', message: 'Escolha o cliente dono do carro (todo veículo precisa de dono).' };
  // MODO DEMO: nada é persistido; mensagem honesta (sem tocar no Supabase).
  if (DEMO) return { status: 'error', message: 'Modo demonstração: dados fictícios não são salvos.' };
  try {
    const { data, error } = (await withTimeout(
      getSupabase()
        .from('veiculos')
        .insert({
          placa,
          cliente_id: input.cliente_id ?? null,
          marca: input.marca?.trim() || null,
          modelo: input.modelo?.trim() || null,
          ano_modelo: input.ano_modelo?.trim() || null,
          combustivel: input.combustivel?.trim() || null,
          cor: input.cor?.trim() || null,
          chassi: input.chassi ? normalizarChassi(input.chassi) || null : null,
          renavam: input.renavam ? normalizarRenavam(input.renavam) || null : null,
          fipe_codigo: input.fipe_codigo?.trim() || null,
          fipe_valor: input.fipe_valor ?? null,
        }) // oficina_id preenchido pelo trigger a partir do JWT
        .select(COLS)
        .single()
    )) as QueryResult<Veiculo>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao criar o veículo.' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}

export async function atualizarVeiculo(id: string, input: Partial<VeiculoInput>): Promise<FetchState<Veiculo>> {
  const patch: Record<string, unknown> = {};
  if (input.placa !== undefined) {
    const placa = normalizarPlaca(input.placa);
    const erroPlaca = validarPlaca(placa);
    if (erroPlaca) return { status: 'error', message: erroPlaca };
    patch.placa = placa;
  }
  if (input.cliente_id !== undefined) patch.cliente_id = input.cliente_id;
  if (input.marca !== undefined) patch.marca = input.marca?.trim() || null;
  if (input.modelo !== undefined) patch.modelo = input.modelo?.trim() || null;
  if (input.ano_modelo !== undefined) patch.ano_modelo = input.ano_modelo?.trim() || null;
  if (input.combustivel !== undefined) patch.combustivel = input.combustivel?.trim() || null;
  if (input.cor !== undefined) patch.cor = input.cor?.trim() || null;
  if (input.chassi !== undefined) patch.chassi = input.chassi ? normalizarChassi(input.chassi) || null : null;
  if (input.renavam !== undefined) patch.renavam = input.renavam ? normalizarRenavam(input.renavam) || null : null;
  if (input.fipe_codigo !== undefined) patch.fipe_codigo = input.fipe_codigo?.trim() || null;
  if (input.fipe_valor !== undefined) patch.fipe_valor = input.fipe_valor;
  if (Object.keys(patch).length === 0) return { status: 'error', message: 'Nada para atualizar.' };
  try {
    const { data, error } = (await withTimeout(
      getSupabase().from('veiculos').update(patch).eq('id', id).select(COLS).single()
    )) as QueryResult<Veiculo>;
    if (error) return { status: 'error', message: traduzirErro(error.message) };
    if (!data) return { status: 'error', message: 'Falha ao atualizar o veículo.' };
    return { status: 'success', data };
  } catch (e) {
    return { status: 'error', message: e instanceof Error ? e.message : 'Erro desconhecido.' };
  }
}
