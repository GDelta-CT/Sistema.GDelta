/**
 * Adapter da Focus NFe (https://focusnfe.com.br) — implementação REAL.
 *
 * Fica INERTE até haver `process.env.FISCAL_FOCUS_TOKEN`: sem token os métodos
 * lançam "não configurado" (o `getAgregador()` só devolve esta classe quando o
 * token existe, mas mantemos a checagem como defesa em profundidade). Com token
 * + config fiscal da oficina preenchida, emite/consulta/cancela de verdade.
 *
 * ── Shape da API Focus NFe ────────────────────────────────────────────────
 * Autenticação: HTTP Basic, token como usuário e senha vazia
 *   Authorization: Basic base64(`${FISCAL_FOCUS_TOKEN}:`)
 * Ambientes: produção (https://api.focusnfe.com.br) e homologação
 *   (https://homologacao.focusnfe.com.br). O ambiente vem do prestador
 *   (config da oficina) e cai para FISCAL_FOCUS_AMBIENTE / 'homologacao'.
 *
 * 1) EMITIR — POST assíncrono com REF IDEMPOTENTE (usamos o osComercialId):
 *      NFS-e: POST /v2/nfse?ref={ref}
 *    A resposta inicial costuma vir { status: "processando_autorizacao" } (202).
 * 2) CONSULTAR (polling): GET /v2/nfse/{ref}; no estado final "autorizado" traz
 *    numero e caminho_xml_nota_fiscal / caminho_danfe (e chave_nfe na NF-e).
 * 3) CANCELAR — DELETE /v2/nfse/{ref} body { justificativa } (>= 15 chars).
 *
 * Mapeamento de status Focus -> StatusNota:
 *   processando_autorizacao        -> 'processando'
 *   autorizado                     -> 'autorizada'
 *   cancelado                      -> 'cancelada'
 *   erro_autorizacao / denegado    -> 'rejeitada'
 *
 * Segurança: o token NUNCA aparece em mensagem de erro/log. Falha de rede ou
 * 5xx vira mensagem limpa (o chamador mantém a nota como rascunho); erro de
 * validação (4xx) vira NotaResultado 'rejeitada' com o motivo da prefeitura.
 *
 * Requer runtime Node (usa Buffer) — as rotas fixam `runtime = 'nodejs'`.
 */

import type {
  AgregadorFiscal,
  AmbienteFiscal,
  NotaInput,
  NotaResultado,
  StatusNota,
  TipoNota,
} from './types';

const MENSAGEM_NAO_CONFIGURADO =
  'Agregador fiscal não configurado: defina FISCAL_AGREGADOR e a chave de API.';
const MENSAGEM_CONFIG_INCOMPLETA =
  'Configuração fiscal incompleta: preencha CNPJ, inscrição municipal e município da oficina.';
const MENSAGEM_REDE =
  'Não foi possível contatar o agregador fiscal. Tente novamente em instantes.';
const MENSAGEM_NFE_NAO_SUPORTADA =
  'Emissão de NF-e (produto) ainda não implementada; use NFS-e (serviço).';

const BASE_PRODUCAO = 'https://api.focusnfe.com.br';
const BASE_HOMOLOGACAO = 'https://homologacao.focusnfe.com.br';

/** Forma parcial da resposta da Focus que nos interessa (tudo opcional). */
type FocusResposta = {
  status?: string;
  numero?: string;
  chave_nfe?: string;
  caminho_xml_nota_fiscal?: string;
  caminho_xml?: string;
  caminho_danfe?: string;
  caminho_pdf?: string;
  url?: string;
  mensagem?: string;
  mensagem_sefaz?: string;
  erros?: unknown;
  codigo?: string;
};

/** Só a NFS-e está implementada; NF-e exige payload próprio (fora de escopo). */
function segmentoTipo(tipo: TipoNota): 'nfse' {
  if (tipo === 'nfe') throw new Error(MENSAGEM_NFE_NAO_SUPORTADA);
  return 'nfse';
}

export class FocusNfeAgregador implements AgregadorFiscal {
  readonly nome = 'focus';

  /**
   * Lê o token só no uso (não no construtor), para instanciar o adapter nunca
   * quebrar. Nunca é logado nem devolvido — vira só o header Authorization.
   */
  private requireToken(): string {
    const token = process.env.FISCAL_FOCUS_TOKEN;
    if (!token) throw new Error(MENSAGEM_NAO_CONFIGURADO);
    return token;
  }

  /** Basic auth: token como usuário, senha vazia. Node runtime (Buffer). */
  private authHeader(token: string): string {
    return 'Basic ' + Buffer.from(`${token}:`).toString('base64');
  }

  /** Ambiente do prestador tem prioridade; cai para env e depois homologação. */
  private ambientePadrao(): AmbienteFiscal {
    return process.env.FISCAL_FOCUS_AMBIENTE === 'producao' ? 'producao' : 'homologacao';
  }

  private baseUrl(ambiente: AmbienteFiscal): string {
    return ambiente === 'producao' ? BASE_PRODUCAO : BASE_HOMOLOGACAO;
  }

  /** Torna caminhos relativos da Focus (ex.: /arquivos/..) absolutos. */
  private absolutizar(base: string, caminho: string | undefined): string | null {
    if (!caminho) return null;
    if (caminho.startsWith('http://') || caminho.startsWith('https://')) return caminho;
    return base + (caminho.startsWith('/') ? caminho : '/' + caminho);
  }

  private mapStatus(focus: string | undefined): StatusNota {
    switch (focus) {
      case 'autorizado':
        return 'autorizada';
      case 'cancelado':
        return 'cancelada';
      case 'erro_autorizacao':
      case 'denegado':
        return 'rejeitada';
      case 'processando_autorizacao':
      default:
        return 'processando';
    }
  }

  /** Extrai uma mensagem legível de um corpo de erro da Focus (sem segredos). */
  private mensagemDeErro(body: FocusResposta | null, httpStatus: number): string {
    if (body?.mensagem) return body.mensagem;
    if (body?.mensagem_sefaz) return body.mensagem_sefaz;
    if (Array.isArray(body?.erros) && body.erros.length > 0) {
      const primeiro = body.erros[0] as { mensagem?: string } | string;
      if (typeof primeiro === 'string') return primeiro;
      if (primeiro?.mensagem) return primeiro.mensagem;
    }
    if (body?.codigo) return `Rejeição do agregador (${body.codigo}).`;
    return `Falha na comunicação com o agregador (HTTP ${httpStatus}).`;
  }

  private mapResposta(base: string, ref: string, body: FocusResposta): NotaResultado {
    return {
      status: this.mapStatus(body.status),
      agregador: this.nome,
      agregadorRef: ref,
      numero: body.numero ?? null,
      chaveAcesso: body.chave_nfe ?? null,
      xmlUrl: this.absolutizar(base, body.caminho_xml_nota_fiscal ?? body.caminho_xml),
      pdfUrl: this.absolutizar(base, body.caminho_danfe ?? body.caminho_pdf ?? body.url),
      mensagem: body.mensagem ?? body.mensagem_sefaz ?? null,
    };
  }

  /** fetch tolerante: erro de rede vira mensagem limpa; nunca vaza o token. */
  private async requisitar(
    url: string,
    init: RequestInit,
  ): Promise<{ resposta: Response; body: FocusResposta | null }> {
    // Timeout defensivo (15s): a Focus lenta/pendurada não segura a requisição
    // pra sempre (esgotamento de recurso). O abort cai no catch → MENSAGEM_REDE.
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), 15000);
    let resposta: Response;
    try {
      resposta = await fetch(url, { ...init, signal: ac.signal });
    } catch {
      throw new Error(MENSAGEM_REDE);
    } finally {
      clearTimeout(timer);
    }
    let body: FocusResposta | null = null;
    try {
      const texto = await resposta.text();
      body = texto ? (JSON.parse(texto) as FocusResposta) : null;
    } catch {
      body = null;
    }
    return { resposta, body };
  }

  async emitir(input: NotaInput): Promise<NotaResultado> {
    const token = this.requireToken();
    const seg = segmentoTipo(input.tipo);

    const prestador = input.prestador;
    // Essenciais para montar a NFS-e municipal; sem eles não há o que enviar.
    if (!prestador?.cnpj || !prestador.inscricaoMunicipal || !prestador.municipioIbge) {
      throw new Error(MENSAGEM_CONFIG_INCOMPLETA);
    }

    const ambiente = prestador.ambiente ?? this.ambientePadrao();
    const base = this.baseUrl(ambiente);
    const ref = input.osComercialId;

    const tomadorDoc = somenteDigitos(input.tomador.documento);
    const discriminacao =
      (input.descricao && input.descricao.trim()) || `Serviços - OS ${ref}`;

    const payload = {
      data_emissao: new Date().toISOString(),
      prestador: {
        cnpj: somenteDigitos(prestador.cnpj),
        inscricao_municipal: prestador.inscricaoMunicipal,
        codigo_municipio: prestador.municipioIbge,
      },
      tomador: {
        razao_social: input.tomador.nome,
        ...(tomadorDoc.length === 14
          ? { cnpj: tomadorDoc }
          : tomadorDoc.length === 11
            ? { cpf: tomadorDoc }
            : {}),
      },
      servico: {
        aliquota: prestador.aliquotaIssPct ?? undefined,
        discriminacao,
        iss_retido: prestador.issRetido,
        item_lista_servico: prestador.itemListaServico ?? undefined,
        codigo_tributario_municipio: prestador.codigoTributarioMunicipio ?? undefined,
        valor_servicos: input.valor,
      },
    };

    const { resposta, body } = await this.requisitar(
      `${base}/v2/${seg}?ref=${encodeURIComponent(ref)}`,
      {
        method: 'POST',
        headers: {
          Authorization: this.authHeader(token),
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
      },
    );

    // 2xx (202 típico): aceita e mapeia o estado inicial.
    if (resposta.ok) {
      return this.mapResposta(base, ref, body ?? { status: 'processando_autorizacao' });
    }
    // 5xx: transiente — deixa o chamador manter o rascunho e tentar de novo.
    if (resposta.status >= 500) {
      throw new Error(MENSAGEM_REDE);
    }
    // 4xx: validação/regra — a nota é rejeitada com o motivo da prefeitura.
    return {
      status: 'rejeitada',
      agregador: this.nome,
      agregadorRef: ref,
      mensagem: this.mensagemDeErro(body, resposta.status),
    };
  }

  async consultar(agregadorRef: string, ambienteArg?: AmbienteFiscal): Promise<NotaResultado> {
    const token = this.requireToken();
    const ambiente = ambienteArg ?? this.ambientePadrao();
    const base = this.baseUrl(ambiente);
    const ref = agregadorRef;

    const { resposta, body } = await this.requisitar(`${base}/v2/nfse/${encodeURIComponent(ref)}`, {
      method: 'GET',
      headers: { Authorization: this.authHeader(token) },
    });

    if (resposta.ok && body) {
      return this.mapResposta(base, ref, body);
    }
    if (resposta.status === 404) {
      throw new Error('Nota não encontrada no agregador fiscal.');
    }
    if (resposta.status >= 500) {
      throw new Error(MENSAGEM_REDE);
    }
    // 4xx com corpo: devolve o estado/motivo em vez de estourar.
    if (body) {
      return this.mapResposta(base, ref, body);
    }
    throw new Error(this.mensagemDeErro(body, resposta.status));
  }

  async cancelar(agregadorRef: string, motivo: string, ambienteArg?: AmbienteFiscal): Promise<NotaResultado> {
    const token = this.requireToken();
    const justificativa = (motivo ?? '').trim();
    if (justificativa.length < 15) {
      throw new Error('A justificativa do cancelamento precisa de ao menos 15 caracteres.');
    }
    const ambiente = ambienteArg ?? this.ambientePadrao();
    const base = this.baseUrl(ambiente);
    const ref = agregadorRef;

    const { resposta, body } = await this.requisitar(`${base}/v2/nfse/${encodeURIComponent(ref)}`, {
      method: 'DELETE',
      headers: {
        Authorization: this.authHeader(token),
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ justificativa }),
    });

    if (resposta.ok) {
      const resultado = this.mapResposta(base, ref, body ?? { status: 'cancelado' });
      // Sucesso do DELETE = cancelamento aceito, mesmo que o corpo venha magro.
      return { ...resultado, status: resultado.status === 'processando' ? 'cancelada' : resultado.status };
    }
    if (resposta.status >= 500) {
      throw new Error(MENSAGEM_REDE);
    }
    throw new Error(this.mensagemDeErro(body, resposta.status));
  }
}

/** Mantém só dígitos de um documento (CPF/CNPJ) — a Focus recusa máscara. */
function somenteDigitos(valor: string | null | undefined): string {
  return (valor ?? '').replace(/\D+/g, '');
}
