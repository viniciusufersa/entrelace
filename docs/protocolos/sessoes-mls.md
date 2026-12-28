# Sessões MLS

Perfil opcional das conversas por conta. Usa Messaging Layer Security 1.0 ([RFC 9420](https://www.rfc-editor.org/rfc/rfc9420)) com grupos de duas pessoas. Experimental: a suíte fica na faixa privada da [IANA](https://www.iana.org/assignments/mls/mls.xhtml) e não há segundo cliente compatível com ela.

## Suítes

| Código | Onde | Composição |
|---|---|---|
| `0xf00d` | Mensageiro e laboratório | X-Wing, HKDF-SHA-512, AES-256-GCM, Ed25519 |
| `0xf017` | Só laboratório | X-Wing, HKDF-SHA-256, AES-256-GCM, ML-DSA-65 |
| `0x0001` | Só controle de pesquisa | X25519, HKDF-SHA-256, AES-128-GCM, Ed25519 |

A biblioteca é [ts-mls 2.0.1](https://github.com/LukaJCB/ts-mls), MIT, sem auditoria formal declarada. A seleção é explícita, sem negociação nem fallback. O código `0xf00d` não equivale ao [rascunho pós-quântico da IETF](https://datatracker.ietf.org/doc/html/draft-ietf-mls-pq-ciphersuites-09), que tem identificadores e parâmetros próprios.

São da aplicação, e não do MLS: o convite, a distribuição autenticada das chaves de assinatura, a política de dois membros, o JSON v2, a fila, a posição global e o controle de continuidade.

## Do convite à renovação

1. As pessoas já compararam impressões. A primeira ativa o MLS e publica um KeyPackage exclusivo para aquela sessão. A chave privada correspondente fica no cofre.
2. A outra aceita, valida o pacote, cria o grupo e envia Welcome com a árvore. Cada lado distribui a chave pública MLS dentro de um envelope v1 assinado, com contexto HPKE separado (`entrelace/2/mls-key-distribution`).
3. O cliente confere versão, suíte, identificador, época, dois membros e chaves distintas. A credencial básica liga a sessão à impressão do dispositivo.
4. Cada envio avança a árvore do próprio participante. Renovar produz um Commit e muda a época. A janela retém até quatro gerações, nenhuma época passada e avança no máximo 12 passos.
5. Com o canal aberto, o servidor recusa envelopes v1 para o par. Depois do encerramento, cada pessoa escolhe o perfil de novo.

O encerramento é administrativo. Não é um Remove assinado do MLS.

## Persistência e falhas

O estado MLS e o histórico são cifrados juntos no cofre. O IndexedDB compara a revisão anterior dentro da transação, com durabilidade estrita. O servidor guarda, por par, posição, reserva e até 64 quadros pendentes. Um arquivo `.witness.sqlite` conserva uma referência da fila.

| Ponto de falha | Comportamento |
|---|---|
| Antes de reservar | Nada é cifrado. Uma posição ocupada recusa a concorrente |
| Depois da reserva, durante a gravação | Bloqueia. É preciso encerrar e criar outra sessão |
| Depois de gravar, antes de publicar | O mesmo quadro é publicado ao sincronizar |
| Resposta perdida | Reenvio de bytes idênticos, entregue uma vez |
| Duas abas | Uma grava. A outra recebe conflito |
| Cofre antigo restaurado | A sequência diverge e a sessão bloqueia |
| Cofre e servidor revertidos juntos | **Não detectado.** Falta uma referência externa |

Não há transação distribuída nem garantia de entrega exatamente uma vez. O modo WAL não oferece atomicidade entre os dois arquivos em queda de energia. Corte de energia e encerramento abrupto do navegador não foram ensaiados.

## Evidências

- Testes: [sessões](../../tests/sessions.test.ts), [participante](../../tests/participant.test.ts), [fila](../../tests/channel.test.ts), [exposição de estado](../../tests/exposure.test.ts) e [navegador](../../tests/chat.spec.ts).
- Vetores públicos do [grupo de trabalho MLS](https://github.com/mlswg/mls-implementations/tree/main/test-vectors): [primitivas](../../tests/mlswg.json) e [quadros](../../tests/mls-wire.json). Recodificar um Welcome externo não equivale a ingressar no grupo.
- Modelos TLA+ da [fila de saída](../../research/formal/Outbox.tla) e da [continuidade](../../research/formal/Continuity.tla). Resultados em [evidências](../evidencias.md#modelos-de-coordenação).
- Interoperabilidade com Java apenas em `0x0001`. O cliente Java recusa os dois códigos privados. Ver [evidências](../evidencias.md#interoperabilidade).
- Custos em [medições](../medicoes.md#conversas-completas).
