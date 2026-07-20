// =============================================================================
// /api/placa — busca os dados do veículo PELA PLACA num provedor externo pago.
// =============================================================================
// POR QUE UMA ROTA DE SERVIDOR: a chave da API de placa é SEGREDO. Se fosse lida
// no cliente (NEXT_PUBLIC_*), vazaria no bundle. Aqui ela vive só no servidor
// (env PLACA_API_TOKEN / PLACA_API_URL) — o navegador chama a NOSSA rota, e a
// nossa rota chama o provedor. O front nunca vê a chave.
//
// PROVEDOR-AGNÓSTICO: em vez de amarrar num provedor, a URL é um TEMPLATE em env
// (PLACA_API_URL) com {PLACA} e {TOKEN}. Assim qualquer API de placa por GET
// funciona só configurando o .env — sem mexer no código. Ex. (API Placas):
//   PLACA_API_URL="https://wdapi2.com.br/consulta/{PLACA}/{TOKEN}"
//   PLACA_API_TOKEN="seu_token_aqui"
// O parser abaixo é TOLERANTE (procura marca/modelo/ano/cor/chassi por nomes
// comuns, em qualquer nível do JSON), então cobre formatos diferentes.
//
// >>> ANTES DE LIGAR COM CHAVE REAL: proteger esta rota para SÓ usuário logado
//     (evita abuso que gera custo). Enquanto PLACA_API_URL não existe, a rota é
//     inerte (responde "nao_configurado") — nada é chamado, nada é cobrado.
// =============================================================================

import { NextResponse } from 'next/server';

export const runtime = 'nodejs';

/** Acha o 1º valor (string/number) sob qualquer uma das chaves-alvo, até 3 níveis. */
function achar(raw: unknown, alvos: string[]): string | null {
  const set = new Set(alvos);
  let achado: string | null = null;
  const visita = (o: unknown, prof: number) => {
    if (achado !== null || prof > 3 || !o || typeof o !== 'object') return;
    for (const [k, val] of Object.entries(o as Record<string, unknown>)) {
      if (achado !== null) return;
      if (set.has(k.toLowerCase()) && (typeof val === 'string' || typeof val === 'number')) {
        const s = String(val).trim();
        if (s) {
          achado = s;
          return;
        }
      }
      if (val && typeof val === 'object') visita(val, prof + 1);
    }
  };
  visita(raw, 0);
  return achado;
}

/** "R$ 84.312,00" | "84312.00" → 84312 (número) | null. */
function numeroBR(v: string | null): number | null {
  if (!v) return null;
  const limpo = v.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3}(\D|$))/g, '').replace(',', '.');
  const n = Number(limpo);
  return Number.isFinite(n) ? n : null;
}

function normalizar(raw: unknown) {
  return {
    marca: achar(raw, ['marca', 'brand', 'fabricante']),
    modelo: achar(raw, ['modelo', 'model', 'submodelo']),
    ano_modelo: achar(raw, ['anomodelo', 'ano_modelo', 'ano', 'anofabricacao', 'ano_fabricacao', 'year']),
    cor: achar(raw, ['cor', 'color']),
    chassi: achar(raw, ['chassi', 'chassis', 'vin']),
    combustivel: achar(raw, ['combustivel', 'fuel']),
    fipe_valor: numeroBR(achar(raw, ['valor', 'fipe', 'valorfipe', 'preco', 'valor_fipe'])),
  };
}

export async function GET(req: Request) {
  const placa = (new URL(req.url).searchParams.get('placa') ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '');
  if (placa.length < 7) {
    return NextResponse.json({ status: 'error', message: 'Placa inválida (confira os 7 caracteres).' });
  }

  const template = process.env.PLACA_API_URL;
  const token = process.env.PLACA_API_TOKEN ?? '';
  if (!template) {
    // Inerte: sem chave configurada, nada é chamado (a UI segue no manual).
    return NextResponse.json({ status: 'nao_configurado' });
  }

  const alvo = template
    .replaceAll('{PLACA}', encodeURIComponent(placa))
    .replaceAll('{TOKEN}', encodeURIComponent(token));

  try {
    const resp = await fetch(alvo, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(9000),
    });
    if (!resp.ok) {
      return NextResponse.json({ status: 'error', message: `O provedor respondeu ${resp.status}. Tente de novo.` });
    }
    const raw = (await resp.json()) as unknown;
    const dados = normalizar(raw);
    if (!dados.marca && !dados.modelo) {
      return NextResponse.json({ status: 'empty', message: 'Placa não encontrada na base do provedor.' });
    }
    return NextResponse.json({ status: 'success', data: dados });
  } catch {
    return NextResponse.json({ status: 'error', message: 'Não foi possível consultar a placa agora.' });
  }
}
