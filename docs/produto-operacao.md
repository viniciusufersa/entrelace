# Produto e operação no ambiente experimental

Base `230e8eb`. O escopo de #20–26 combina decisões de produto, controles de compatibilidade e uma bancada operacional. Os resultados negativos do [Lote A](decisoes-lote-a.md) continuam aplicáveis. Os contratos abaixo delimitam funcionalidades desabilitadas. Não existem novos formatos, migrações ou serviços.

## #20 · Plataforma

| Ambiente | Suporte e risco | Validação necessária e custo |
|---|---|---|
| Web local | Chromium com cofre no navegador. Uma página adulterada pode usar chaves durante a sessão | Manter uma interface e repetir a suíte por navegador. A origem e o dispositivo continuam na base de confiança |
| Desktop | Iniciador Node confere artefatos, sem isolamento nativo do cofre | Requer manutenção do runtime, canal de atualização e verificação da chave por fora. O teste recusa servidor HTTP remoto |
| Android | Sem cliente. [Keystore](https://developer.android.com/privacy-and-security/keystore) é candidato para custódia local, sujeito às capacidades do dispositivo | Aparelhos físicos, assinatura e distribuição. Ensaiar bloqueio, reinstalação, perda e TalkBack |
| iOS | Sem cliente. Avaliar [Keychain](https://developer.apple.com/documentation/security/keychain-services), políticas de acesso e cópias | Equipamento, manutenção de assinatura e distribuição. Ensaiar restauração, revogação, atualização e VoiceOver |

Decisão vinculada a #10 e #12. Manter web e iniciador local. Compartilhar vetores e contratos só após reproduzir a mesma validação nos dispositivos. Recusar qualquer portabilidade que exija exportar chaves em claro, aceite atualização sem origem verificável ou deixe de revogar o acesso anterior. Avaliar o ciclo completo com [MASVS](https://mas.owasp.org/MASVS/) e especialistas antes de alegar proteção por hardware.

## #21 · Autorização e histórico

O servidor mantém um dispositivo por conta. Login com credenciais válidas substitui a sessão anterior. Em duas autenticações concorrentes só um token permanece aceito. Revogar exige sessão e senha. Duas revogações concorrentes resultam em um sucesso e uma recusa. Uma sessão substituída não pode revogar a atual. A recuperação troca as credenciais e exige nova conferência dos contatos. Um aparelho perdido ainda pode guardar histórico e chaves de relações independentes.

Uma segunda autorização simultânea continua bloqueada por #8 e #12. Exigiria aprovação do aparelho confiável, comparação externa de identidade, consentimento explícito e propagação verificável de revogação, inclusive após reconexão. Começar sem histórico reduz exposição. Transferir histórico exige cópia protegida autorizada, sem clonar o estado ativo MLS. Uma restauração antiga não pode autorizar um aparelho. O ensaio com [dois acessos](../tests/server.test.ts) cobre tokens do servidor. A [restauração de relações](../tests/relations.spec.ts) não comprova sincronização entre aparelhos.

## #22 · Membros e ordem

Preservar conversas individuais conforme #2. A entrega por par e as duas credenciais fixadas não representam um grupo. A [arquitetura MLS](https://www.rfc-editor.org/rfc/rfc9750.html) exige separar autenticação e entrega. Um administrador poderia propor mudanças de membros, cada participante verificaria o conjunto e o servidor só encaminharia eventos. A lista, o ritmo e as mudanças de época podem revelar vínculos. Um membro pode guardar ou divulgar conteúdo.

Um ensaio de grupo exigiria três identidades sintéticas autenticadas, duas propostas concorrentes, uma ordem de commits aceita por época e bloqueio de visões divergentes. Verificar que o novo membro começa sem histórico, que o removido não recebe dados da nova época e que atraso não reabre a antiga. O [teste de ordem](../tests/channel.test.ts) cobre só o par atual. Sem #7 e revisão de privacidade e gestão de membros, não habilitar grupos.

## #23 · Objetos e mídia

Limite atual de anexos por mensagem igual a zero. O servidor recusa campos adicionais e pedidos de envio acima de 12.000 unidades de texto JSON. Isso não constitui um limite de bytes para arquivos. O [teste de fronteira](../tests/server.test.ts) exige 400 para extensão desconhecida e 413 para excesso, sem item na caixa.

| Alternativa | Dados expostos | Condição de aceitação |
|---|---|---|
| Objeto local | Nome, tipo, tamanho e metadados embutidos podem ficar no aparelho | Sem abrir, gerar prévia ou exportar antes da verificação e consentimento |
| Objeto remoto | Capacidade de acesso, tamanho, tempo, volume e expiração podem correlacionar pessoas | Exigir especificação revisada com integridade do objeto completo, ordem e tamanho autenticados, chaves separadas, cotas e prazo de exclusão verificável |

Sem #12, #14 e revisão de mídia, nenhum objeto é armazenado pelo recurso. Para validar retomada, interromper antes do último bloco, repetir o envio e perder a confirmação. Exigir um único objeto final idêntico e nenhuma publicação parcial. Recusar truncamento, troca de bloco, excesso e referência expirada. Confirmar descarte dos temporários e documentar cópias que não se pode remover.

## #24 · Chamadas

| Caminho | Observador e risco | Decisão |
|---|---|---|
| Mídia direta | Contato pode observar endereço e tempo. Sinalização substituída pode desviar a chamada | Exigir vínculo autenticado com a conversa, permissão contextual e encerramento verificável |
| Intermediário | Operador observa volume e pontas. Há custo de banda e disponibilidade | Sem operador e avaliação da mídia, recusar operação. Falha não pode provocar troca silenciosa para conexão direta |

## #24 · Notificações

| Caminho | Observador e risco | Decisão |
|---|---|---|
| Consulta local | Servidor observa cadência. Há custo de bateria e latência | Manter sincronização existente sem presença pública |
| Push | Provedor observa destino e tempo. A tela bloqueada pode revelar conteúdo | Sem serviço externo. Exigir opção explícita, aviso genérico, expiração e cancelamento no logout |

As duas capacidades dependem de #2 e #16. [WebRTC](https://www.rfc-editor.org/rfc/rfc8827.html) e [Web Push](https://www.rfc-editor.org/rfc/rfc8030.html) são referências distintas. Interromper se a recusa de permissão ainda abrir captura, se a reconexão publicar mídia sem consentimento ou se o aviso expuser remetente ou conteúdo. O [teste local](../tests/client.spec.ts) verifica a política de câmera e microfone e a ausência de registro de service worker em contexto novo. Não houve captura, chamada ou envio de push.

## #25 · Continuidade

O [procedimento operacional](operacao.md) define custódia, custo, parada, objetivos de recuperação e verificação offline. Na bancada Windows com Node 24.14.1, a abertura de uma cópia até o login levou 978 ms em uma execução. A conta criada depois da cópia ficou ausente. A comparação com referência atual recusou inclusão, revogação e exclusão posteriores. A verificação de canal falhou após alteração isolada da sequência. A restauração coordenada permanece uma limitação. A medição exclui investigação, reconciliação e decisão de reabertura. #11, #13 e #19 continuam condicionando operação externa.

## #26 · Experiência e consentimento

| Tarefa | Evidência observável | Critério [WCAG 2.2](https://www.w3.org/TR/WCAG22/) |
|---|---|---|
| Criar convite e sair | Código independente ausente da página após navegar. Convite entregue continua utilizável | Teclado e foco, 2.1.1 e 2.4.3 |
| Conferir identidade | Abrir perfil, identificar impressão e limite de confiança, cancelar e recuperar foco | Ordem e nome acessível, 2.4.3 e 4.1.2 |
| Recuperar acesso | Enter com campo vazio mantém foco e descrição com orientação e erro | Identificação de erros, 3.3.1 e 3.3.2 |
| Revogar ou excluir | Senha associada à descrição das consequências. Cancelar não deve confirmar a ação | Prevenção de erros, 3.3.4 |

Em sessão assistida, explicar objetivo e descarte antes de obter consentimento. Oferecer interrupção sem justificativa. Usar apenas contas fictícias e a tecnologia preferida da pessoa. Solicitar cada tarefa sem indicar controles. Registrar com autorização somente conclusão, barreira e necessidade de ajuda, sem gravação, credenciais ou transcrição de códigos. Encerrar ao surgirem dados pessoais e descartar anotações individuais após consolidar resultados. Solicitar parecer jurídico sobre papéis, base de tratamento, retenção de reservas, cópias e denúncias, exclusão e comunicação de incidentes. Nenhuma pessoa foi recrutada. Automação não demonstra conformidade jurídica ou acessibilidade integral.

## Reprodução

Após instalar as duas árvores conforme [reprodução](reproducao.md), executar na raiz em sequência.

```powershell
npm run build
node --test tests/backup.test.ts tests/monitor.test.ts tests/server.test.ts tests/channel.test.ts tests/participant.test.ts tests/relay.test.ts
npm run e2e -- tests/access.spec.ts tests/client.spec.ts tests/relations.spec.ts --workers=1
```
