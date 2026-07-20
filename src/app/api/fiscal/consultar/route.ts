/**
 * Route Handler: CONSULTA fiscal SERVER-SIDE (Marco 3).
 *
 * A emissão da NFS-e é assíncrona: nasce 'processando' e a prefeitura autoriza
 * depois. Este endpoint faz o "poll" — pergunta ao agregador o estado atual de
 * uma nota (pela referência que guardamos) e grava o retorno na linha da nota.
 *
 * Mesma segurança da rota de emissão:
 *  - o token do agregador (FISCAL_*) NUNCA chega ao browser: `getAgregador()` lê
 *    os segredos server-side e só o resultado normalizado volta ao cliente;
 *  - a RLS por oficina é a fronteira: o client Supabase ASSUME a identidade do
 *    usuário (Authorization Bearer), então a leitura/escrita da nota respeita o
 *    claim `oficina_id` do JWT.
 */

// Garante runtime Node (não Edge): a camada fiscal usa process.env server-side.
export const runtime = 'nodejs';

import { createClient } from '@supabase/supabase-js';
import { getAgregador, type AmbienteFiscal } from '@/lib/fiscal';

/** Corpo aceito pelo endpoint. */
type ConsultarBody = {
  nota_id?: unknown;
};

/** Recorte da nota necessário para consultar/atualizar. */
type NotaParaConsulta = {
  id: string;
  status: string;
  agregador_ref: string | null;
};

type QueryResult<T> = { data: T | null; error: { message: string } | null };

export async function POST(req: Request): Promise<Response> {
  try {
    // 1) Sessão: exige Authorization Bearer <access_token do usuário Supabase>.
    const authHeader = req.headers.get('Authorization');
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return Response.json({ ok: false, message: 'Sessão ausente.' }, { status: 401 });
    }

    // 2) Client Supabase server-side com a identidade do usuário (RLS aplica
    //    como o usuário). Sem persistir sessão — é uma requisição única.
    const supa = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: { headers: { Authorization: authHeader } },
        auth: { persistSession: false, autoRefreshToken: false },
      }
    );

    const {
      data: { user },
    } = await supa.auth.getUser();
    if (!user) {
      return Response.json({ ok: false, message: 'Sessão ausente.' }, { status: 401 });
    }

    // 3) Body: { nota_id: string }.
    let body: ConsultarBody;
    try {
      body = (await req.json()) as ConsultarBody;
    } catch {
      return Response.json({ ok: false, message: 'Requisição inválida.' }, { status: 400 });
    }

    const notaId = typeof body.nota_id === 'string' ? body.nota_id.trim() : '';
    if (!notaId) {
      return Response.json({ ok: false, message: 'nota_id é obrigatório.' }, { status: 400 });
    }

    // 4) Carrega a nota. A RLS já restringe à oficina do usuário; ausência -> 404.
    const { data: nota, error: notaError } = (await supa
      .from('notas_fiscais')
      .select('id, status, agregador_ref')
      .eq('id', notaId)
      .maybeSingle()) as QueryResult<NotaParaConsulta>;

    if (notaError || !nota) {
      return Response.json({ ok: false, message: 'Nota não encontrada.' }, { status: 404 });
    }

    // 5) Sem referência do agregador, não há o que consultar (nota nunca enviada).
    if (!nota.agregador_ref) {
      return Response.json({
        ok: false,
        status: nota.status,
        message: 'Nota ainda não foi enviada ao agregador. Emita primeiro.',
        nota_id: notaId,
      });
    }

    // 6a) Ambiente por-tenant: a oficina define homologacao/producao (coluna
    //     fiscal_ambiente; a RLS restringe à oficina do usuário). A EMISSÃO usa
    //     esse mesmo valor, então a CONSULTA precisa bater — senão a ref não
    //     existe no host consultado (404) e a nota trava em 'processando'.
    const { data: cfg } = (await supa
      .from('oficinas')
      .select('fiscal_ambiente')
      .maybeSingle()) as QueryResult<{ fiscal_ambiente: string | null }>;
    let ambiente: AmbienteFiscal | undefined = undefined;
    if (cfg) {
      ambiente = cfg.fiscal_ambiente === 'producao' ? 'producao' : 'homologacao';
    }

    // 6) Consulta server-side. Sem token/config, o agregador lança "não
    //    configurado" — a nota não muda e a mensagem volta ao cliente.
    try {
      const r = await getAgregador().consultar(nota.agregador_ref, ambiente);

      // Espelha registrarRetornoNota: só carimba emitida_em quando AUTORIZADA
      // (nunca zera um valor já gravado) e carimba cancelada_em quando CANCELADA.
      const patch: Record<string, unknown> = {
        status: r.status,
        agregador: r.agregador,
        agregador_ref: r.agregadorRef ?? nota.agregador_ref,
        numero: r.numero ?? null,
        chave_acesso: r.chaveAcesso ?? null,
        xml_url: r.xmlUrl ?? null,
        pdf_url: r.pdfUrl ?? null,
        mensagem: r.mensagem ?? null,
      };
      if (r.status === 'autorizada') patch.emitida_em = new Date().toISOString();
      if (r.status === 'cancelada') patch.cancelada_em = new Date().toISOString();
      await supa.from('notas_fiscais').update(patch).eq('id', notaId);

      return Response.json({
        ok: true,
        status: r.status,
        message: r.mensagem ?? 'Consulta concluída.',
        nota_id: notaId,
      });
    } catch (e) {
      // Falha esperada sem agregador/credencial, ou erro de rede limpo do adapter.
      return Response.json({
        ok: false,
        status: nota.status,
        message: e instanceof Error ? e.message : 'Agregador fiscal não configurado.',
        nota_id: notaId,
      });
    }
  } catch {
    // Erro inesperado. Nunca vaza detalhes/segredos.
    return Response.json({ ok: false, message: 'Falha ao consultar a nota.' }, { status: 500 });
  }
}
