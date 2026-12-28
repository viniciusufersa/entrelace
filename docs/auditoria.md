# Roteiro para revisão independente

Nenhuma revisão externa foi realizada. Consulte o [dossiê de avaliação](validacao-independente.md) para o escopo fixado, recibos, regras de engajamento e decisão operacional.

## Por onde começar

| Ordem | Arquivo | Pergunta |
|---|---|---|
| 1 | [packages/relay.ts](../packages/relay.ts) | A assinatura cobre tudo o que importa? O preenchimento vaza algo? |
| 2 | [packages/relation.ts](../packages/relation.ts) | Máquina de estados, renovação cruzada, convite reutilizado |
| 3 | [packages/crypto.ts](../packages/crypto.ts) | Envelope v1 e impressões |
| 4 | [apps/lab/mls/participant.ts](../apps/lab/mls/participant.ts) | Uso do ts-mls, validação de credencial, ordem de gravação |
| 5 | [packages/consent.ts](../packages/consent.ts), [recovery.ts](../packages/recovery.ts) | Consentimento e continuidade |
| 6 | [apps/server](../apps/server) | Autorização por par, caixas sem conta, limites |
| 7 | [apps/client/main.ts](../apps/client/main.ts) | Verificação antes de servir |

Especificações: [v3](protocolos/envelope-v3.md), [relações](protocolos/relacoes-independentes.md), [v1](arquitetura.md#envelope-v1), [MLS](protocolos/sessoes-mls.md), [contas](protocolos/contas.md) e [registro](protocolos/registro-identidades.md). Vetor congelado em [relay-vector.json](../tests/relay-vector.json), somente dados sintéticos.

## Escolhas que merecem contestação

1. Formato v3 próprio sobre HPKE Base, com assinatura dentro do texto selado e chaves distintas por relação.
2. Rotação manual e anunciada pelas chaves antigas. Um atacante ativo com elas pode anunciar a própria rotação.
3. Código MLS 0xf00d na faixa privada, sem correspondência garantida com o rascunho da IETF.
4. Dependências `@noble/post-quantum`, `@hpke/*` e `ts-mls`, em JavaScript, sem garantia de tempo constante.
5. PBKDF2 com 600 mil iterações no cofre, em vez de função com custo de memória.
6. Dois limites de aceitação por conveniência: até 5 pedidos por convite e chaves antigas por até 7 dias.

## Hipóteses de pesquisa que os dados permitem discutir

- Custo em bytes e tempo de autenticação híbrida por mensagem, em v1 e v3.
- Quanto a direção da renovação importa para recuperar uma sessão a dois.
- O que um operador ainda observa quando caixas não têm conta ([observer.json](../research/evidencias/observador.json)).

Não permitem concluir sobre população de usuários, aparelhos móveis, rede real ou adoção.
