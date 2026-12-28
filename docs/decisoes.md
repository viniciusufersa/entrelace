# Decisões e próximos passos

O que foi avaliado para depois desta versão. Nada nesta página está implementado, salvo quando indicado. Mudança de protocolo, de formato gravado ou de política de privacidade só começa depois de aprovada por quem mantém o projeto.

Situação dos rascunhos consultada em dezembro de 2026. Eles mudam. Confira a página de cada um antes de decidir.

## 1. Relação independente com chaves que evoluem

**Lacuna.** Nenhum perfil reúne tudo. O v3 esconde o par e assina com Ed25519 e ML-DSA-65, mas uma chave copiada abre o passado até a renovação. O MLS avança as chaves, mas o servidor conhece o par e a assinatura é só clássica.

**Ameaça.** Alguém grava o tráfego e, depois, copia o estado de um aparelho. Alguém com computador quântico futuro tenta se passar por um contato.

| Opção | A favor | Contra | Posição |
|---|---|---|---|
| MLS dentro das caixas do v3, com suíte do [rascunho pós-quântico da IETF](https://datatracker.ietf.org/doc/draft-ietf-mls-pq-ciphersuites/) | Protocolo padronizado ([RFC 9420](https://www.rfc-editor.org/rfc/rfc9420)). O repositório já usa MLS e já mede custo. O rascunho prevê KEM híbrido e assinaturas ML-DSA | Ainda é rascunho. Falta segundo cliente com a mesma suíte. O v3 é assíncrono e sem ordem garantida, e o MLS exige um Commit por época | **Preferida**, condicionada ao plano abaixo |
| [Triple Ratchet do Signal](https://signal.org/blog/spqr/) | Feito para conversa a dois, com chaves novas por mensagem e parte pós-quântica | Implementação de referência em Rust, sob AGPL, sem pacote mantido para navegador. A autenticação continua clássica | Alternativa, se houver implementação reconhecida para navegador |
| Renovar o v3 automaticamente a cada mensagem | Pequena mudança no código | Seria um ratchet próprio, sem análise | **Rejeitada** |
| Somar MLS e v3 numa camada criada aqui | Reaproveita os dois | Composição artesanal. A segurança das partes não garante a do conjunto | **Rejeitada** |
| Manter como está | Sem risco novo | A lacuna continua | Estado atual |

**Hipóteses da opção preferida.** A assinatura da credencial MLS pertence só àquela relação. A caixa continua sem conta. Há uma regra pública para Commits concorrentes. A suíte tem código registrado e dois clientes independentes.

**Plano de validação, na ordem.**

1. Escolher a suíte quando houver código registrado e biblioteca que a implemente.
2. Reproduzir vetores e trocar mensagens com um segundo cliente, nos dois sentidos.
3. Escrever o formato como perfil novo, sem alterar o v3. Quem não o entende recusa.
4. Modelar a ordem de entrega e a renovação concorrente antes do código.
5. Repetir os ensaios de [exposição](evidencias.md#exposição-de-estado-fs-e-pcs), agora com atacante ativo.
6. Medir bytes e tempo ao lado dos perfis atuais.
7. Migrar por convite assinado e aceite das duas pessoas, sem troca silenciosa.

## 2. Identidade verificável por terceiros

**Lacuna.** Registro, monitor e referências rodam sob a mesma pessoa. Restaurar todos juntos passa despercebido, como mostra [monitor.test.ts](../tests/monitor.test.ts).

O caminho indicado é acompanhar o [Key Transparency da IETF](https://datatracker.ietf.org/doc/draft-ietf-keytrans-protocol/), que prevê auditor externo, em vez de ampliar o formato próprio. O passo que falta não é de código: outra organização precisa guardar as referências. Um segundo processo na mesma máquina não conta.

## 3. Distribuição do cliente

O [iniciador](distribuicao.md) já confere a versão assinada fora da página. SRI não resolve o caso em que a origem troca o HTML e os resumos juntos.

A chave de versões é descartável. Uma publicação real precisa de chave guardada fora da máquina de build, rotação e revogação anunciadas, e ao menos uma pessoa que refaça o build e publique o próprio resumo. Quem guarda a chave é decisão de quem publica.

## 4. Chaves e cofre

| Tema | Situação | Próximo passo |
|---|---|---|
| Derivação da frase | PBKDF2 com 600 mil iterações, sem custo de memória | Argon2id exige dependência em WebAssembly e novo formato do cofre, com migração. Precisa de aprovação |
| Passkey para entrar | Impossível na origem atual, que é um endereço IP ([teste](../tests/chat.spec.ts)) | Exige domínio e HTTPS. Deve ser opcional |
| Passkey para abrir o cofre | A extensão [PRF](https://www.w3.org/TR/webauthn-3/#prf-extension) permite, mas o suporte varia entre navegadores e gerenciadores | A frase precisa continuar existindo. Perder a passkey não pode significar perder o cofre sem aviso |
| Segundo fator | Ausente | Um segundo fator ligado a telefone contraria o projeto. Avaliar junto da passkey |
| Chaves fora da página | O código da página alcança as chaves enquanto a sessão está aberta | Um worker isolado reduz o alcance de um XSS, mas não impede o uso das chaves. CSP e Trusted Types já estão ativos |
| Apagamento | A página descarta as referências ao encerrar | JavaScript e SSD não permitem afirmar que os bytes sumiram |

## 5. Metadados

O inventário por perfil está em [contas](protocolos/contas.md#inventário-de-dados) e em [envelope v3](protocolos/envelope-v3.md#o-que-o-operador-consegue-ver), e a página inicial mostra a comparação.

| Técnica | Ganho | Custo | Posição |
|---|---|---|---|
| Preenchimento no HPKE v1 | Esconde o tamanho exato | Muda o formato | Não. O v1 é legado, e os outros perfis já usam classes |
| Entrega em lotes, com atraso | Dificulta ligar envio e leitura | A conversa fica mais lenta | Avaliar com medição |
| Tráfego de cobertura | Esconde quando há conversa | Banda, bateria e limite de abuso | Só com modelo de adversário definido |
| Rede de anonimato | Esconde o endereço de rede | Operação externa e bloqueios | Fora do alcance local |

Nenhuma delas autoriza prometer resistência a quem observa a rede inteira.

## 6. Digitando, online e visto

| Recurso | O que revelaria | Decisão |
|---|---|---|
| "Digitando" | Ritmo de escrita e mensagens abandonadas | Não |
| Presença | Rotina da pessoa, para contatos e servidor | Não |
| Confirmação de leitura | Quando e se a pessoa leu. Recibos também [permitem correlação](https://www.ndss-symposium.org/ndss-paper/improving-signals-sealed-sender/) | Não por padrão. Se houver demanda, opcional, cifrada e recíproca |

A interface mostra só o que o sistema sabe: pendente neste navegador, enviada ao servidor ou entregue ao navegador do contato. A relação independente não tem confirmação de entrega.

## 7. Negação plausível

Todos os perfis usam assinaturas que terceiros podem conferir. Quem recebe consegue demonstrar que uma chave assinou uma mensagem. Trocar por autenticação negável mudaria consentimento, renovação e denúncia, e é um projeto separado. Até lá, o Entrelace não oferece essa propriedade.

## 8. Uso por outras organizações

Uma biblioteca para terceiros dependeria de formatos estáveis, vetores publicados por perfil, política de versões, responsabilidade definida sobre chaves e revisão externa. Hoje só o v3 tem [vetor congelado](../tests/relay-vector.json) e segundo cliente. Não há SDK, e a recomendação é não criar um antes da revisão.

## 9. Decisões desta versão

| Decisão | Motivo |
|---|---|
| A página encerra a sessão após 30 minutos sem uso | O servidor conta pedidos, e a sincronização automática renovava o prazo. Com a aba aberta, a sessão durava até 8 horas. Pode ser ajustado em Segurança |
| Rascunhos só na memória | Gravar um rascunho criaria uma cópia que a pessoa não pediu. O preço é perdê-lo ao encerrar |
| Limite da mensagem mostrado em bytes | É o limite real. Letras com acento ocupam dois |
| Denúncia com prévia exata e nada marcado | A pessoa vê o que o operador vai ler antes de enviar |
| Confirmação própria no lugar da janela do navegador | Permite explicar o alcance de cada ação e deixar o foco em Cancelar quando não há volta |
| Demonstração com cifra real, feita na página | Evita números inventados. O transporte aparece como ilustração |
| Desenhos em SVG próprio, sem biblioteca | Nenhuma dependência nova, a política de conteúdo continua sem exceções e cada peça vira texto acessível |
| Listas de opção nativas com estilo próprio | Teclado e leitor de tela vêm do navegador. Onde ele não aceita o estilo, aparece a lista do sistema |
| Seleção marcada por forma e cor | Uma linha, um ponto ou um contorno acompanham sempre a cor |
