# Contas, contatos e consentimento

Conversas por conta usam os perfis HPKE v1 ou MLS. O servidor conhece os pares. Para não revelar o par, use uma [relação independente](relacoes-independentes.md).

## Identificadores

| Nome | Para que serve | Quem vê |
|---|---|---|
| Identificador de acesso | Entrar. Prefixo `a`, 92 bits aleatórios | A pessoa e o servidor |
| Rota | Endereçar mensagens. Prefixo `p`, 92 bits aleatórios | Contatos aceitos e servidor |
| Pseudônimo | Apresentação. Opcional, até 32 caracteres, pode repetir | Contatos e quem recebe o pedido |
| Usuário | Descoberta exata. Opcional, desligado por padrão, 3 a 24 caracteres | Quem souber o nome exato |

Nenhum nome civil, telefone, e-mail ou documento é solicitado. Um nome de usuário trocado ou removido fica reservado para sempre, para que outra pessoa não o assuma. Contas anteriores à 0.7 mantêm o nome antigo como acesso e rota.

## Senha, cofre e recuperação

- Senha de 12 a 128 caracteres, verificada com scrypt (N 32768, r 8, p 3, sal de 32 bytes). O servidor guarda o verificador, nunca a senha.
- A frase do cofre é outra e não sai do navegador. Protege o IndexedDB com PBKDF2-SHA-256, 600 mil iterações, e AES-256-GCM.
- Token de sessão aleatório, guardado só como digest. Expira com 30 minutos sem pedidos ou 8 horas. Com a aba aberta há pedidos automáticos, e a página encerra a sessão após 30 minutos sem toque ou teclado. O prazo muda em Segurança. Um novo login encerra o anterior.
- O código de recuperação aparece uma vez. Dele derivam, por HKDF, uma credencial de autenticação e uma chave Ed25519. O servidor recebe só a credencial. A chave assina a passagem da identidade antiga para a nova, e os contatos verificam a cadeia.
- Recuperar troca senha, acesso, código e chaves, cria um cofre vazio e suspende as relações. Não devolve o histórico nem restaura relações independentes.
- Sem a senha e sem o código, a conta não tem recuperação.

## Do pedido à conversa

1. Um convite tem 32 bytes aleatórios, vale 24 horas e um uso. O servidor guarda o digest. O primeiro portador pode consumi-lo.
2. O pedido é assinado por quem solicita e cita o digest do convite ou do usuário. Vai sem texto livre.
3. Quem recebe compara as impressões e aceita. O aceite é assinado e cobre o pedido e as duas impressões.
4. Cada cliente verifica o par de assinaturas antes de liberar envio e leitura. O servidor também exige a relação aceita.
5. Recusar impede novo pedido por 24 horas. Bloquear vale nos dois sentidos, encerra o canal e apaga a fila. O bloqueio também fica no cofre, então uma relação reativada pelo servidor não volta a funcionar.

O aceite não prova que as pessoas compararam as impressões. Relações aceitas antes da 0.8 não têm assinatura e ficam suspensas até novo aceite.

## Abuso

| Controle | Valor |
|---|---|
| Prova de trabalho no cadastro e na criação de caixas | Hashcash de 15 bits, uso único |
| Pausa por senha errada | 15 minutos após 8 falhas, por acesso e endereço, igual para acessos inexistentes |
| Limites | Reposição contínua, por endereço e por conta |
| Pedido a usuário inexistente, oculto ou já relacionado | Mesma resposta |
| Denúncia | Voluntária. A pessoa escolhe até 3 mensagens recebidas, nenhuma marcada de início, e vê a prévia do que o operador vai ler. O registro não guarda quem denunciou, mas o servidor em execução vê de qual conta o pedido partiu. Expira em 30 dias |

Limites vivem na memória de um processo. Não impedem ataques distribuídos. Quem compartilha o endereço pode provocar a pausa de um acesso que conheça.

## Inventário de dados

| Dado | Onde | Prazo | Correlação que resta |
|---|---|---|---|
| Acesso, rota e identificador interno | SQLite | Até excluir a conta | O operador liga conta, rota e pares |
| Pseudônimo e usuário | SQLite | Alteráveis. Reserva por HMAC, sem prazo | Repetição de nomes. Teste de disponibilidade |
| Chaves públicas e eventos | SQLite, cofre dos contatos | Até excluir a conta | Continuidade deliberada entre identidades |
| Verificador de senha, digest de recuperação | SQLite | Trocados na recuperação | Tentativa offline por quem copiar o banco |
| Sessões, limites, endereços | Memória | Sessão, minutos ou reinício | Atividade visível ao operador em execução |
| Pedidos, aceites e bloqueios | SQLite | Pendência 7 dias, recusa 24 h, demais sem prazo | Grafo de contatos |
| Fila HPKE v1 | SQLite | Até confirmar, no máximo 7 dias | Pares, tamanho, hora cheia |
| Quadros MLS | SQLite | Até confirmar ou encerrar | Pares, ordem, classe de tamanho |
| Histórico, chaves e estado MLS | IndexedDB cifrado | Escolha da pessoa | Cópias antigas, aparelho comprometido |
| Denúncias | SQLite | 30 dias | Material escolhido por quem denuncia |

O servidor não grava corpos, endereços ou telemetria. Um operador malicioso pode gravar. WAL e backups podem conter resíduos.

Excluir a conta remove credenciais, perfil, chaves, relações, convites, fila, canais e registro. Ficam os resumos que reservam os identificadores e as denúncias até o prazo. Cópias em contatos e backups não são alcançadas.

## Limites conhecidos

- Assinaturas Ed25519, sem proteção pós-quântica.
- A prova de continuidade demonstra posse do código, não identidade civil. Por isso nunca dispensa novo aceite.
- Uma conta nova contorna um bloqueio.
- Passkeys dependem de um domínio. A origem atual é um endereço IP, e o Chrome responde com SecurityError no teste `should_record_passkey_limit_when_origin_is_an_ip_address`.
- Os campos usam `username`, `current-password` e `new-password`. Extensões de gerenciadores de senha específicas não foram ensaiadas.

Evidências em [server.test.ts](../../tests/server.test.ts), [account.test.ts](../../tests/account.test.ts) e [chat.spec.ts](../../tests/chat.spec.ts).
