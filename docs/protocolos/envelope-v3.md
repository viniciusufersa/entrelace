# Envelope v3 e caixas sem conta

Transporte das [relações independentes](relacoes-independentes.md): caixas sem conta, envelope selado, assinatura dupla e preenchimento. Os perfis HPKE v1 e MLS continuam disponíveis e identificados, com exposição maior.

O formato é definido em [relay.ts](../../packages/relay.ts). Qualquer mudança exige nova versão, novo vetor congelado e revisão do [ensaio Java](../../research/interop/relation.ts) e do [modelo formal](../../research/formal/relation.pv).

## O que o operador consegue ver

As colunas HPKE v1 e Caixa v3 vêm da observação do banco após a mesma sequência de 5 textos, com 1, 40, 200, 900 e 1.800 bytes ([observer.ts](../../research/observer.ts), [resultado](../../research/evidencias/observador.json)). A coluna MLS vem da leitura do esquema e do código, fora desse ensaio.

| Informação | HPKE v1 | MLS | Caixa v3 |
|---|---|---|---|
| Contas nas linhas armazenadas | Remetente e destinatário nas 5 linhas | Par de contas no canal | Nenhuma conta |
| Relação entre contas | 1 linha | 1 linha | Nenhuma linha acrescentada |
| Tamanho | 5 valores distintos | 3 classes (1.024, 2.560 e 4.608 B) | 1 valor distinto neste ensaio, 2 classes possíveis |
| Horário armazenado | Hora cheia | Sem horário, com ordem | Dia |
| Quantidade | Por par | Por par | Por caixa |
| Recibo de entrega | Ligado ao remetente | Ligado ao par | Não existe |

Ficam expostos, mesmo no v3, para quem controla o servidor em execução:

- endereço de rede e horário real de cada pedido, inclusive os que criam, leem e enviam para caixas;
- correlação entre pedidos feitos pela mesma conexão ou em sequência, o que pode religar uma caixa à sessão de uma conta;
- frequência de uso e quantidade de mensagens pendentes por caixa;
- volume total e o fato de o perfil v3 estar em uso.

O servidor implementado não registra essas informações. Um operador malicioso pode registrar. Isso não é anonimato.

## Caixas

Cada caixa tem três valores aleatórios de 256 bits: endereço, capacidade de leitura e capacidade de escrita. O servidor guarda apenas SHA-256 dos três, o dia do último uso e uma sequência por caixa. A rota `/relay` recusa qualquer pedido com os cabeçalhos Authorization ou Cookie, para que um cliente defeituoso não ligue a caixa a uma sessão. Caixa inexistente e capacidade errada têm a mesma resposta. A criação exige prova de trabalho. Limites de 100 mensagens por caixa, 60 envios por minuto por caixa, 7 dias por mensagem e 30 dias sem leitura por caixa.

## Envelope v3

Campos públicos: versão, encapsulamento X-Wing e corpo. Sem remetente, destinatário ou identificador.

1. Identidade: chave X-Wing (1.216 B), Ed25519 (32 B) e ML-DSA-65 (1.952 B). Impressão = SHA-256 de `["entrelace/3/party", kem, verify, pq]`.
2. Conteúdo JSON com identificador e tipo: request, accept, text, rotate ou close.
3. Dados assinados = `["entrelace/3/sign", caixa, impressão do destinatário, impressão do remetente, encapsulamento, conteúdo]`. A vinculação ao destinatário impede reencaminhar uma mensagem assinada a outra pessoa.
4. Assinaturas Ed25519 e ML-DSA-65 (FIPS 204, contexto `entrelace/3/sign`) sobre os mesmos dados. As duas são obrigatórias.
5. Texto aberto = comprimento em 4 B, assinaturas, conteúdo e zeros até 8.192 ou 16.384 B. O receptor confere os zeros.
6. HPKE Base, X-Wing, HKDF-SHA-256 e AES-256-GCM, contexto novo por mensagem, dado adicional `[3, caixa]`.

Nenhuma primitiva é própria. A composição é específica do projeto e não passou por revisão independente. [Vetor congelado](../../tests/relay-vector.json) com chaves sintéticas.

## Alternativas avaliadas

| Mecanismo | Decisão |
|---|---|
| Sealed sender do Signal | A ideia de identificar o remetente só dentro do conteúdo cifrado foi adotada. [Martiny e outros, NDSS 2021](https://www.ndss-symposium.org/ndss-paper/improving-signals-sealed-sender/) mostram que recibos automáticos permitem correlação estatística. Por isso o v3 não emite recibos. |
| Filas unidirecionais por contato, como no SimpleX | Modelo mais próximo do adotado. |
| Oblivious HTTP (RFC 9458) e Privacy Pass (RFC 9576) | Exigem um segundo operador sem conluio ou emissor separado. Não aplicável a uma instalação de um único processo local. |
| Tor ou mixnet | Ocultariam o endereço de rede. Sem efeito em loopback. Recomendados antes de qualquer uso remoto. |
| Tráfego de cobertura | Não implementado. Sem adversário de rede medido, o custo não teria justificativa verificável. |

## Limites

A chave de recepção é fixa entre rotações. Quem obtiver a chave privada e os envelopes gravados abre as mensagens daquele período. O v3 não tem forward secrecy por mensagem. Assinaturas dão prova de autoria a quem recebe, portanto não há negabilidade.
