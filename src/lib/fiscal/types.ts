/**
 * Contrato AGNÓSTICO de agregador fiscal (Focus NFe / Nuvem Fiscal / PlugNotas).
 *
 * O resto do sistema fala com a interface `AgregadorFiscal` e NUNCA com um
 * provedor específico: trocar de agregador é trocar a implementação, não o
 * código que emite a nota. Os tipos abaixo são o denominador comum entre os
 * agregadores — campos opcionais cobrem o que só existe em parte deles
 * (ex.: `chaveAcesso` é de NF-e; NFS-e municipal normalmente não tem).
 */

/** NFS-e (serviço, municipal) ou NF-e (produto, estadual/SEFAZ). */
export type TipoNota = 'nfse' | 'nfe';

/** Ambiente de emissão: homologação (teste) ou produção (fiscal de verdade). */
export type AmbienteFiscal = 'homologacao' | 'producao';

/**
 * Dados fiscais do PRESTADOR (a própria oficina) que a NFS-e municipal exige
 * além do tomador. Vêm da config fiscal da oficina (public.oficinas, 0026); a
 * emissão só é possível quando os essenciais (cnpj/inscrição/município) existem.
 * NÃO é segredo (pode transitar no client); o token do agregador é que é.
 */
export type PrestadorFiscal = {
  cnpj: string | null;
  inscricaoMunicipal: string | null;
  /** Código IBGE do município do prestador (7 dígitos). */
  municipioIbge: string | null;
  /** Item da lista de serviços LC 116/2003 (ex.: "14.01"). */
  itemListaServico: string | null;
  /** Código de serviço da prefeitura (código tributário do município). */
  codigoTributarioMunicipio: string | null;
  aliquotaIssPct: number | null;
  issRetido: boolean;
  ambiente: AmbienteFiscal;
};

/**
 * Ciclo de vida normalizado da nota, independente do agregador:
 *  - rascunho:    montada localmente, ainda não enviada;
 *  - processando: enviada, aguardando autorização assíncrona da SEFAZ/prefeitura;
 *  - autorizada:  emitida com sucesso (tem numero/xml/pdf);
 *  - rejeitada:   recusada (ver `mensagem` para o motivo);
 *  - cancelada:   autorizada e depois cancelada.
 */
export type StatusNota = 'rascunho' | 'processando' | 'autorizada' | 'rejeitada' | 'cancelada';

/** Dados mínimos para emitir uma nota, vindos da OS Comercial. */
export type NotaInput = {
  osComercialId: string;
  tipo: TipoNota;
  valor: number;
  tomador: { nome: string; documento: string | null };
  descricao?: string;
  /**
   * Dados fiscais do prestador (a oficina). Opcional na forma do tipo porque a
   * OS não os conhece; a rota os carrega da config fiscal e os injeta antes de
   * emitir. Ausência/incompletude faz o adapter falhar com mensagem clara.
   */
  prestador?: PrestadorFiscal;
};

/** Retorno normalizado de qualquer operação (emitir/consultar/cancelar). */
export type NotaResultado = {
  status: StatusNota;
  /** Identificador do agregador que produziu o resultado (ex.: 'focus'). */
  agregador: string;
  /** Referência opaca do agregador, usada para consultar/cancelar depois. */
  agregadorRef?: string | null;
  numero?: string | null;
  chaveAcesso?: string | null;
  xmlUrl?: string | null;
  pdfUrl?: string | null;
  /** Motivo de rejeição/cancelamento ou aviso, quando houver. */
  mensagem?: string | null;
};

/**
 * Porta de saída do sistema para o mundo fiscal. Toda implementação concreta
 * (FocusNfeAgregador, etc.) honra este contrato; o app só conhece esta forma.
 */
export interface AgregadorFiscal {
  /** Nome estável do agregador, espelhado em `NotaResultado.agregador`. */
  readonly nome: string;
  /** Envia a nota para emissão. Tipicamente retorna status 'processando'. */
  emitir(input: NotaInput): Promise<NotaResultado>;
  /** Consulta o estado atual de uma nota pela referência do agregador. */
  consultar(agregadorRef: string, ambiente?: AmbienteFiscal): Promise<NotaResultado>;
  /** Solicita o cancelamento de uma nota já autorizada. */
  cancelar(agregadorRef: string, motivo: string, ambiente?: AmbienteFiscal): Promise<NotaResultado>;
}
