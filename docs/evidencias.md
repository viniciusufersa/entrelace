# Propriedades e evidências

Cada linha vale para o perfil e a condição indicados. "Testado" descreve comportamento observado na implementação. "Modelo" descreve um resultado simbólico com primitivas ideais. Nenhum dos dois equivale a prova da aplicação.

A aba **Evidências** do Crypto Lab apresenta este resumo ao lado das medições.

![Aba Evidências do Crypto Lab](imagens/evidencias.png)

## Perfis

| | HPKE v1 | MLS 0xf00d | Relação v3 |
|---|---|---|---|
| Uso | Conversas por conta, legado | Conversas por conta, opcional | Relações independentes |
| Sigilo | X-Wing, HKDF-SHA-256, AES-256-GCM | X-Wing, HKDF-SHA-512, AES-256-GCM | X-Wing, HKDF-SHA-256, AES-256-GCM |
| Autenticação | Ed25519 | Ed25519 | Ed25519 **e** ML-DSA-65 |
| O servidor conhece o par | Sim | Sim | Não pelos dados armazenados |

## Matriz

| Propriedade | HPKE v1 | MLS | Relação v3 | Evidência |
|---|---|---|---|---|
| Só o destinatário abre | Testado | Testado | Testado e modelo | [relay.test.ts](../tests/relay.test.ts) · [proverif.txt](../research/evidencias/proverif-v3.txt) |
| Origem autenticada | Testado e modelo | Testado | Testado e modelo | [envelope.pv](../research/formal/envelope.pv) · [relation.pv](../research/formal/relation.pv) |
| Autenticação resiste à exposição de um dos esquemas de assinatura | Não | Não | Modelo | Cenários `ed25519-exposta` e `mldsa-exposta` |
| Mensagem lida não reabre com o estado posterior (FS) | Não. Chave estática | Testado | Não, até renovar | [exposure.test.ts](../tests/exposure.test.ts) |
| Cópia antiga perde acesso após renovação da parte exposta (PCS) | Não | Testado, atacante passivo | Testado e modelo, atacante passivo | mesmo teste · `kem-exposto-depois` |
| Segunda implementação | Vetor X-Wing e abertura entre bibliotecas | Só no controle 0x0001 | Nos dois sentidos com Bouncy Castle | [interop.jsonl](../research/evidencias/interop-java-v3.jsonl) |
| Troca de chaves detectável | Comparação, registro | Idem | Impressão dentro do convite | [relations.test.ts](../tests/relations.test.ts) |
| Repetição recusada | Testado | Testado | Testado | sessions, relations e server.test.ts |
| Omissão perceptível | Não | Parcial, sequência do canal | Numeração interna | relations.test.ts |
| Rollback do cofre | Não | Detectado pela sequência | Não | [falhas](protocolos/sessoes-mls.md#persistência-e-falhas) |

## Ficha das propriedades

Estados possíveis: planejada, implementada, testada, interoperável, verificada no modelo, auditada. **Nenhuma está auditada.**

| Propriedade e perfil | Significa que | Contra quem | Supõe | Teste positivo | Controle negativo | Estado |
|---|---|---|---|---|---|---|
| Sigilo, v3 | Só quem tem a chave da relação abre | Servidor e rede | Impressões comparadas, aparelho íntegro | `should_open_when_sealed…` em relay.test.ts | Contexto e signatário trocados. Cenário com chave exposta no modelo | Testada, interoperável, verificada no modelo |
| Integridade, v1 | Alteração impede a abertura | Servidor e rede | Chave conferida | `should_open_when_delivered_out_of_order` em crypto.test.ts | `should_reject_when_identity_or_payload_changes` | Testada. Origem verificada no modelo |
| FS, MLS | Estado copiado depois da leitura não abre o que foi lido | Quem copia o estado | Histórico do cofre não foi copiado | `should_not_reopen…` em exposure.test.ts | Cópia feita antes da leitura abre | Testada |
| PCS, MLS e v3 | A cópia perde acesso quando a parte exposta renova | Quem só escuta | O atacante não interfere | `should_lock_out_old_copy…` em exposure.test.ts | Renovação só do outro lado, que não recupera | Testada. No v3, também verificada no modelo |
| Troca de chaves percebida | Chave diferente bloqueia o envio | Servidor malicioso | Alguém comparou antes | relations.test.ts e transparency.test.ts | Sem comparação, o modelo falha | Testada, verificada no modelo |
| Reversão percebida | Registro antigo é recusado | Servidor malicioso | Referência guardada fora dele | monitor.test.ts | Referência também revertida **passa** | Testada, com limite |
| Isolamento de relações, v3 | Duas relações da mesma pessoa não têm dado em comum no servidor | Quem lê o banco | Não cobre endereço nem horário | `should_use_unlinkable_identities…` em relations.test.ts | Correlação por tempo não ensaiada | Testada |
| Versão do cliente, iniciador | Arquivo alterado não é servido | Quem distribui | Impressão da chave por outro canal | client.spec.ts | Um byte a mais recusa a abertura | Testada |

## Exposição de estado (FS e PCS)

O ensaio copia o estado sintético de um participante e tenta abrir mensagens com o próprio cliente. Cada recusa tem um controle em que o mesmo procedimento abre.

| Cenário | Resultado |
|---|---|
| MLS, cópia feita antes da leitura | Abre (controle) |
| MLS, cópia feita depois da leitura | Não abre |
| MLS, cópia feita na época seguinte | Não abre. Nenhum dos segredos do escalonamento anterior aparece no estado |
| MLS, a parte exposta renova | A cópia não acompanha |
| MLS, **só o outro lado renova** | A cópia acompanha e lê. Renovar no aparelho errado não recupera nada |
| v3, chave exposta | Abre tudo que foi selado para ela até a renovação |

Condições: a comparação cobre o estado serializado, não a memória do processo nem cópias do histórico aberto no cofre. Um atacante **ativo** com a chave de assinatura pode agir como a vítima e não foi ensaiado. Mensagens fora de ordem retêm até 4 gerações.

## Modelo do v3

| Cenário | Sigilo A→B | Sigilo B→A | Sigilo após renovar | Origem A | Origem B |
|---|---|---|---|---|---|
| Base | sim | sim | sim | sim | sim |
| Chaves Ed25519 expostas | sim | sim | sim | sim | sim |
| Chaves ML-DSA-65 expostas | sim | sim | sim | sim | sim |
| Ambas expostas (controle) | sim | sim | sem prova | sem prova | **falso** |
| Chaves de abertura expostas depois | **falso** | sem prova | sim | sim | sim |
| Quem convida não compara impressões | **falso** | sim | sim | sim | **falso** |

A última linha é uma limitação prática: quem aceita o convite não está autenticado até a comparação, e um servidor malicioso pode se passar por essa pessoa. A primeira versão do modelo aprovava o controle negativo porque as chaves públicas de quem aceita nunca chegavam ao atacante. Foi corrigida, e o controle passou a falhar como esperado.

Fora do modelo: repetição, ordem, tamanho, tempo, composição interna do X-Wing, código TypeScript.

## Modelo do envelope v1

[envelope.pv](../research/formal/envelope.pv) confirma uma correspondência simples: todo identificador aceito foi enviado antes ([saída](../research/evidencias/proverif-v1.txt)). Supõe chave conferida, assinatura ideal e participantes fixos. Não cobre sigilo, unicidade, JSON ou MLS.

## Modelos de coordenação

TLC 2.19 percorreu dois modelos finitos em TLA+, sem encontrar contraexemplo.

| Modelo | Estados distintos | Profundidade | O que verifica |
|---|---:|---:|---|
| [Outbox](../research/formal/Outbox.tla) · [saída](../research/formal/Outbox.txt) | 1.551 | 26 | Geração não reutilizada, publicação só do que foi gravado, uma pendência por vez |
| [Continuity](../research/formal/Continuity.tla) · [saída](../research/formal/Continuity.txt) | 7.010 | 26 | Referências coerentes e identidade válida ao avançar |

Os modelos abstraem o TypeScript, a rede e a criptografia. A validade das provas é uma entrada. Não verificam progresso nem reversão de todas as referências ao mesmo tempo.

## Interoperabilidade

| Ensaio | Resultado |
|---|---|
| Vetor X-Wing publicado e encapsulamento entre hpke-js e Noble | Aprovado. Cobre o KEM, não o perfil inteiro |
| Envelope v3 com Bouncy Castle Java 1.87, nos dois sentidos | [Aprovado](../research/evidencias/interop-java-v3.jsonl) |
| MLS `0x0001` com Bouncy Castle, duas épocas, três sessões | [Aprovado](../research/evidencias/interop-java-mls.jsonl). Um sentido de estabelecimento |
| MLS `0xf00d` e `0xf017` com Bouncy Castle | **Não realizado.** A biblioteca não reconhece os códigos |

A primeira tentativa do controle MLS foi recusada porque o prazo de validade padrão do pacote Java excedia o limite do ts-mls. O pacote passou a declarar uma hora. A validação não foi afrouxada.

## Retenção de gerações no MLS

[Contagem](../research/evidencias/retencao-mls.json) após restaurar um estado sintético: três gerações pendentes antes e depois da restauração, duas após abrir uma mensagem atrasada e nenhuma após o Commit. Conta registros da biblioteca. Não demonstra que cópias foram apagadas.

## Questões em aberto

| Tema | Situação |
|---|---|
| Forward secrecy | Demonstrada em ensaio no MLS. Ausente em v1 e v3. Não foi criado um ratchet próprio. |
| Pós-comprometimento | Demonstrado em ensaio contra cópia passiva. Aberto para atacante ativo. |
| Autenticação pós-quântica | Entregue no v3. Consentimento, recuperação e registro de contas continuam em Ed25519. |
| Interoperabilidade híbrida | Entregue para o v3. Para MLS 0xf00d a biblioteca Java recusa o código privado, e não há segundo cliente. |
| Independência das referências | Aberta. Monitor, testemunha e registro são executados pela mesma pessoa. Exige um terceiro. |

O caminho avaliado para cada tema está em [decisões](decisoes.md). Comandos em [reprodução](reproducao.md). Custos em [medições](medicoes.md).
