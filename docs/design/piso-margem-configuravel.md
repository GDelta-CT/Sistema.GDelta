# Piso de margem configurável por oficina

## Objetivo

Transformar o piso fixo do orçamento em uma configuração multi-tenant. A margem continua sendo calculada ao vivo pelo motor puro existente; esta feature apenas define o limite mínimo que acende o alerta e posiciona o marcador visual.

## Estado atual

- `calcularTotais` calcula venda, custo, lucro e margem sem rede.
- `avaliarPisoMargem` interpreta a margem contra um piso, hoje fixo em 15%.
- A tela já apresenta alerta textual e visual, mas não permite calibrar o limite por oficina.
- `oficinas` já é a raiz do tenant e possui RLS por `oficina_id` carimbado no JWT.

## Alternativas avaliadas

| Opção | Vantagem | Custo/risco | Decisão |
|---|---|---|---|
| A. Coluna em `oficinas` | Menor modelo, uma leitura, acompanha o tenant | Exige migration e política de update por papel | **Escolhida** |
| B. Tabela `oficina_config` | Escala para muitas preferências | Entidade prematura e mais RLS/joins | Não agora |
| C. `localStorage` | Zero banco | Não sincroniza usuários/dispositivos e não é auditável | Rejeitada |

## Contrato

- Banco: `oficinas.margem_minima_pct numeric(5,2) not null default 15`, entre 0 e 100.
- Leitura: qualquer usuário autenticado da própria oficina.
- Escrita: somente `dono` ou `gerente`, validada por RLS. A interface nunca é a fronteira de autorização.
- Compatibilidade: se a migration ainda não existir, a camada retorna 15% e a tela continua funcionando.
- Demonstração: o ajuste vale apenas na sessão visual e informa que não foi persistido.
- O valor é armazenado em pontos percentuais; `avaliarPisoMargem` mantém o contrato atual em fração (`15% = 0.15`).

## Fluxo

1. A tela carrega os orçamentos e a configuração da oficina em paralelo.
2. O piso alimenta `avaliarPisoMargem(margemPct, pisoPct / 100)`.
3. Alterar o campo atualiza imediatamente o alerta e o marcador, antes de salvar.
4. Salvar persiste apenas a coluna permitida e devolve confirmação acessível.

## Segurança

- Nenhum `oficina_id` é aceito do formulário.
- A leitura e a escrita dependem do JWT emitido pelo servidor e da RLS.
- A migration substitui a política ampla de `oficinas` por políticas separadas de leitura e atualização.
- `WITH CHECK` impede mover/alterar outra oficina.
- Não há `security definer`, segredo ou chave pública nova.

## Plano de testes

1. Função pura: 14,99% fica abaixo de piso 15%; 15% não fica.
2. Limites: valores enviados menores que 0 ou maiores que 100 são rejeitados/sanitizados na camada e pelo banco.
3. Compatibilidade: coluna ausente retorna 15%, sem derrubar orçamento.
4. RLS: dono/gerente atualizam a própria oficina; operário/contador não atualizam; ninguém lê outra oficina.
5. UI: marcador acompanha o valor; mobile 375px sem overflow; confirmação usa `role=status` e erro usa `role=alert`.
6. Gate final: `npm run qa`, console sem erros e inspeção visual em modo demonstração.

## Rollback

O rollback restaura a política anterior e remove a coluna. A remoção perde apenas a preferência configurada, não altera orçamentos nem seus cálculos históricos.
