/**
 * Integração Eita Peças — v0 (deep-link). Espec:
 * docs/design/integracao-pecas-espec-v0-v2.md (decisão do fundador, 2026-07-22).
 *
 * O v0 é deliberadamente MÍNIMO: abrir o marketplace com o termo da peça
 * pré-preenchido, sem API e sem dependência do lado Peças. A URL base é
 * configurável por env para o dia em que o Peças mudar de domínio (VPS/domínio
 * próprio já autorizado) — e o parâmetro `q` é o palpite honesto de hoje: se o
 * Peças ignorá-lo, o orçamentista ainda cai na listagem com filtros.
 *
 * v1 (busca inline com as 3 condições — nova original, nova paralela, usada de
 * desmanche) substitui este link por um dropdown com resultados; este módulo
 * vira o cliente da API quando ela existir no lado Peças.
 */

/** URL base da listagem de peças do marketplace (env > default do piloto). */
const EITA_PECAS_URL =
  process.env.NEXT_PUBLIC_EITA_PECAS_URL ?? 'https://eitapecas.vercel.app/pecas';

/**
 * Monta o link de busca no Eita Peças para um termo (a descrição do item).
 * Devolve `null` quando não há termo útil — quem chama esconde o botão
 * (link sem termo só levaria a uma listagem genérica e viraria ruído).
 */
export function montarLinkBuscaPecas(termo: string | null | undefined): string | null {
  const t = (termo ?? '').trim();
  if (t.length < 2) return null;
  return `${EITA_PECAS_URL}?q=${encodeURIComponent(t)}`;
}
