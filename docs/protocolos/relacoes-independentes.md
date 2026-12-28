# Relações independentes

Chaves, endereço e pseudônimo próprios para cada contato, sobre o [envelope v3](envelope-v3.md). Convive com as conversas por conta (HPKE v1 e MLS), que continuam expondo o par ao servidor. A interface identifica cada perfil e nunca troca de um para outro sozinha.

## Funcionamento

1. **Convite.** Quem convida gera chaves X-Wing, Ed25519 e ML-DSA-65 e uma caixa só para aquela relação. O código `r3.` contém endereço da caixa, capacidade de escrita e impressão das chaves (96 bytes).
2. **Pedido.** Quem recebe baixa as chaves, confere a impressão com o convite e gera a própria identidade para essa relação. O pedido segue selado. Se o servidor trocar as chaves, a operação para.
3. **Aceite.** Quem convidou vê o pseudônimo e as impressões, aceita e abre outra caixa. A caixa do convite é apagada, o que encerra o convite.
4. **Mensagens.** Seladas, com duas assinaturas e numeração interna. Uma falha na sequência aparece no inspetor.
5. **Renovação.** Novas chaves e nova caixa, anunciadas com a assinatura das chaves anteriores. As antigas ficam até o contato usar o novo endereço, no máximo 7 dias.
6. **Encerramento e bloqueio.** Ambos apagam chaves e caixa. Encerrar avisa o contato. Bloquear não avisa.
7. **Cópia cifrada.** PBKDF2-SHA-256 com 600 mil iterações e AES-256-GCM. O código de recuperação da conta não restaura relações independentes.

## Independência e correlação

| Quem tenta ligar duas relações | Resultado |
|---|---|
| Dois contatos que comparam o que receberam | Chaves, endereços, capacidades e pseudônimos distintos. Teste `should_use_unlinkable_identities_when_one_person_has_two_relations`. |
| Quem lê o banco | Caixas sem conta. Tabelas de relações, fila e canal vazias após o ensaio no navegador. |
| Operador com o servidor em execução | Pode correlacionar por endereço de rede, horário e sequência de pedidos. |
| Contato que reconhece o conteúdo, estilo ou pseudônimo repetido | Fora do alcance técnico. |

Trocar só o pseudônimo não cria independência. A independência vem das chaves e dos endereços distintos.

## Evidências

- [relations.test.ts](../../tests/relations.test.ts): 8 cenários com o módulo real do servidor. Mensagens em trânsito durante renovação, renovação simultânea, resposta perdida sem duplicação, falha de rede em cada etapa, chaves trocadas, mensagem omitida, remetente falso, convite reutilizado, convite vazado e perda do aparelho.
- [relations.spec.ts](../../tests/relations.spec.ts): fluxo completo no Chrome em 1440 e 375 px, sem Authorization ou cookie em `/relay`, sem texto aberto nos corpos e sem rolagem horizontal.

## Limites

- Quem copiar o convite antes do uso, ou um servidor malicioso mesmo sem o convite ([modelo](../evidencias.md#modelo-do-v3)), pode pedir a conversa no lugar da pessoa esperada. A comparação das impressões por outro canal resolve a dúvida.
- Até 5 pedidos aguardam por convite. Quem tiver um convite vazado pode ocupar as vagas. Cancele e crie outro.
- Sem forward secrecy por mensagem. A renovação é manual e não há prova de recuperação após comprometimento.
- MLS não está disponível nestas relações, porque o canal MLS atual é indexado pelo par de contas.
- Denúncias não alcançam estas relações. O servidor não conhece as partes. Resta bloquear.
- Uma cópia antiga pode conter chaves já substituídas. Dois navegadores com a mesma cópia disputam as mesmas mensagens.
- A consulta às caixas ocorre a cada 4 segundos com a página visível, sem aviso por socket, para não vincular caixas à sessão.
