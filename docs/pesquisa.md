# Pesquisa

Documento de síntese. Resume o problema, o método, os resultados e os limites, e aponta para os detalhes. Revisão dirigida de literatura, consultada em 26 e 27/12/2026, sem pretensão de exaustividade. Sem revisão por pares.

## Problema

Mensageiros costumam exigir um identificador civil e pedem confiança em afirmações que a pessoa não consegue conferir. Ao mesmo tempo, tráfego gravado hoje pode ser decifrado no futuro se o acordo de chaves depender só de mecanismos clássicos. Combinar mecanismos clássicos e pós-quânticos responde a parte disso, com custo em bytes, tempo e complexidade.

## Perguntas

1. Quanto custa, em tempo e bytes, um estabelecimento híbrido frente aos mecanismos isolados?
2. Que perfil de conversa protege melhor cada situação, e a que preço?
3. Quanto da identidade e das relações o servidor precisa conhecer para entregar mensagens?
4. Quais afirmações de segurança do protótipo têm evidência, e de que tipo?

## Objetivos

Construir um mensageiro funcional sem dados civis obrigatórios, medir os perfis com método reproduzível, separar o que foi medido, testado, modelado e não demonstrado, e entregar material que terceiros possam repetir e contestar.

O projeto não propõe algoritmo novo nem reivindica ineditismo. A contribuição pretendida é a bancada reproduzível e a exposição explícita dos limites.

## Fundamentação

| Tema | Fonte | Como foi usada |
|---|---|---|
| Encapsulamento pós-quântico | [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final), [SP 800-227](https://csrc.nist.gov/pubs/sp/800/227/final) | ML-KEM-768. Um KEM não estabelece autoria |
| Assinatura pós-quântica | [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final) | ML-DSA-65 no envelope v3 e em ensaio MLS |
| Composição HPKE | [RFC 9180](https://www.rfc-editor.org/rfc/rfc9180) | Modo Base, uma operação por contexto |
| KEM híbrido | [X-Wing, rascunho](https://datatracker.ietf.org/doc/draft-connolly-cfrg-xwing-kem/) | X25519 com ML-KEM-768. A biblioteca segue a revisão 06. O primeiro vetor coincide com o da revisão 11 |
| Mensagens em grupo | [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420), [RFC 9750](https://www.rfc-editor.org/rfc/rfc9750) | MLS com dois membros |
| Análise do MLS | [Análise de versão preliminar](https://eprint.iacr.org/2019/1189) | Orienta os cenários de exposição. Não se transfere à implementação |
| Análise do Signal | [Cohn-Gordon e outros](https://eprint.iacr.org/2016/1013) | Mostra que cada protocolo exige modelo próprio |
| Acordo e ratchet | [PQXDH](https://signal.org/docs/specifications/pqxdh/), [Double Ratchet](https://signal.org/docs/specifications/doubleratchet/) | Alternativas avaliadas e não adotadas |
| Metadados | [Martiny e outros, NDSS 2021](https://www.ndss-symposium.org/ndss-paper/improving-signals-sealed-sender/) | Recibos automáticos permitem correlação. O v3 não emite recibos |
| Transparência | [RFC 9162](https://www.rfc-editor.org/rfc/rfc9162) | Árvore e provas do registro de identidades |

Resultados sobre esses protocolos não se transferem para o Entrelace.

## Decisões

| Decisão | Motivo | Consequência |
|---|---|---|
| Usar bibliotecas existentes e nenhum combinador próprio | Reduz o risco de erro criptográfico | Dependência de bibliotecas JavaScript sem garantia de tempo constante |
| AES-256-GCM do Web Crypto | Mesma AEAD nativa em todos os ensaios | Equipamento sem aceleração pode mudar a escolha |
| Manter três perfis identificados | Cada um responde a uma situação | Mais superfície para revisar. Nenhuma troca automática |
| Não criar ratchet próprio | Exigiria projeto e análise especializados | HPKE v1 e v3 não têm sigilo futuro por mensagem |
| Um dispositivo por conta | Evita reconciliar sessões | Uso limitado |
| Node, SQLite e TypeScript, sem serviços externos | Reproduzir em um computador comum | Não serve para operação pública |

As bibliotecas libsignal e SPQR têm licença AGPL e integração nativa. Não foi identificada integração pronta para o navegador na pilha usada.

## Arquitetura, ameaças e protocolos

- [Arquitetura](arquitetura.md) e [modelo de ameaças](seguranca.md)
- [Contas e consentimento](protocolos/contas.md), [envelope v1](arquitetura.md#envelope-v1), [sessões MLS](protocolos/sessoes-mls.md), [envelope v3](protocolos/envelope-v3.md), [relações independentes](protocolos/relacoes-independentes.md), [registro de identidades](protocolos/registro-identidades.md)
- [Distribuição verificável do cliente](distribuicao.md)

## Metodologia

**Ambiente.** Um computador com Windows, Ryzen 7 5700G, Node 24.14.1 e Chrome 159. Identidades e mensagens sintéticas.

| Variável | Papel |
|---|---|
| Mecanismo (X25519, ML-KEM-768, X-Wing) ou perfil (v1, MLS, v3) | Independente |
| Tamanho da mensagem, quantidade de mensagens | Independente, por série |
| Tempo de parede e bytes transmitidos | Dependente |
| HKDF, AEAD, versões, ordem rotativa, aquecimento | Fixada |
| Temperatura, frequência, outros processos, coleta de lixo | Não controlada |

**Controles.** Todo resultado negativo tem um controle em que o mesmo procedimento precisa funcionar. Nas bancadas, uma mensagem adulterada precisa ser recusada a cada amostra. Nos modelos formais, cenários com chaves expostas precisam falhar.

**Tipos de evidência.** *Medido* é número observado em uma execução. *Testado* é comportamento do código em casos definidos. *Modelo* é resultado simbólico com primitivas ideais. *Não demonstrado* é o que falta. Nenhum dos três primeiros prova a segurança da aplicação.

## Resultados

1. **Custo do híbrido.** A mediana de X-Wing ficou entre 4,1 e 4,6 vezes a de X25519 e o encapsulamento ocupou 32 bytes a mais que o de ML-KEM-768. Compatível com a hipótese. [Exploratório](medicoes.md#estabelecimento-hpke).
2. **Custo da conversa.** Com 24 mensagens curtas, o MLS com Ed25519 transmitiu menos que o HPKE por mensagem. Com 4, transmitiu mais. A assinatura ML-DSA-65 dominou o custo em bytes. [Exploratório](medicoes.md#conversas-completas).
3. **Direção da renovação.** No MLS, uma cópia passiva do estado perde acesso quando a parte exposta renova. Se só o outro lado renova, a cópia continua lendo. [Testado com controles](evidencias.md#exposição-de-estado-fs-e-pcs).
4. **Autenticação dupla.** No v3, a origem continua autenticada com um dos dois esquemas exposto. [Modelo](evidencias.md#modelo-do-v3).
5. **Comparar impressões é indispensável.** Sem a comparação, o modelo do v3 encontra o ataque em que o servidor se passa por quem aceita o convite. [Modelo](evidencias.md#modelo-do-v3).
6. **Relações sem par armazenado.** Caixas sem conta retiram do banco a ligação entre as pessoas. Um operador com o servidor em execução ainda pode correlacionar endereço e horário. [Observado](protocolos/envelope-v3.md#o-que-o-operador-consegue-ver).
7. **Interoperabilidade.** O envelope v3 foi lido e emitido por uma segunda implementação, em Java. O MLS híbrido **não** foi. [Testado](evidencias.md#interoperabilidade).

## Resultados negativos e correções

- A primeira versão do modelo do v3 aprovava um controle que deveria falhar. As chaves públicas de quem aceita nunca chegavam ao atacante. O modelo foi corrigido.
- Uma restauração em que todas as referências voltam juntas passa despercebida pelo monitor.
- A maioria das cifras individuais no navegador ficou abaixo da resolução do relógio.
- Um teste de relações passou de 60 segundos uma vez. **A causa não foi determinada.** A prova de trabalho foi medida e descartada como causa isolada (P99 de 1,64 s e máximo de 1,88 s com seis páginas). Depois, 30 repetições com seis navegadores em paralelo passaram, entre 17 e 30 segundos. Cada ação agora tem limite de 15 segundos, para que uma nova ocorrência aponte a linha.

## Limitações

- Nenhuma auditoria independente do código, dos protocolos ou dos modelos.
- HPKE v1 e v3 não têm sigilo futuro por mensagem.
- Recuperação contra um atacante **ativo** com a chave de assinatura não foi demonstrada em nenhum perfil.
- Assinatura pós-quântica só no v3. Contas, consentimento, recuperação e o MLS do mensageiro usam Ed25519.
- MLS `0xf00d` sem segunda implementação.
- Registro, testemunha e monitor sem independência administrativa.
- Resistência a análise de tráfego e canais laterais não avaliada.
- Quem entrega o cliente web pode entregar outro código. O [iniciador](distribuicao.md) reduz o problema só para quem o utiliza.
- [Obrigações jurídicas](obrigacoes.md) levantadas, sem parecer profissional.
- Sem testes com participantes, leitores de tela ou celulares físicos.

## Ameaças à validade

| Tipo | Ameaça |
|---|---|
| Interna | Sem controle de temperatura, energia ou processos. Amostras da mesma execução não são independentes. Mesma pessoa escreveu código, testes e modelos |
| De construto | Tempo de parede em JavaScript mistura algoritmo, implementação e agendamento. Bytes comparam JSON com formato binário |
| Externa | Um computador, um sistema, um navegador, loopback. Nada sobre celulares, redes ou pessoas |
| De conclusão | Séries pequenas e descritivas. Sem teste de significância |

## Trabalho futuro

Auditoria independente, repetição em outros computadores e celulares, MLS híbrido com identificador padronizado e segundo cliente, ratchet de implementação reconhecida nas relações, monitor operado por terceiro e estudo com pessoas sobre a comparação de impressões.
