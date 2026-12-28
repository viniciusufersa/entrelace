# Operação local

Procedimentos ensaiados em Windows com Node 24.14.1. Não há operação pública.

| Tarefa | Comando | Observação |
|---|---|---|
| Iniciar | `npm start` | Escuta só em 127.0.0.1. `PORT` e `DB_PATH` são opcionais |
| Servidor só de dados | `$env:SERVE_CLIENT = "0"; npm start` | O cliente vem do [iniciador](distribuicao.md) |
| Copiar | `node apps/server/backup.ts <pasta nova>` | Funciona com o servidor em uso e confere a integridade |
| Restaurar | `$env:DB_PATH = "<pasta>\entrelace.sqlite"; npm start` | Os três arquivos precisam ficar juntos: banco, testemunha e `.pepper` |
| Ler denúncias | `node apps/server/reports.ts` | Texto declarado por quem denuncia |
| Atualizar | Copiar, trocar a versão, iniciar | A passagem da 0.7 foi [ensaiada antes da publicação](reproducao.md#o-que-não-dá-para-repetir-daqui) |

[backup.test.ts](../tests/backup.test.ts) registra uma conta, copia em uso, sobe a cópia e confere acesso, reserva de nome e recusa com chave trocada.

## Restaurar tem consequências

Para manutenção planejada, interrompa as escritas, faça a cópia em diretório privado novo e conserve o original. Com os dois conjuntos parados, rode `node apps/server/check-backup.ts <pasta-da-cópia> <banco-de-referência>`. Use uma referência atual, confiável e distinta da cópia. O comando não inicia o servidor. Saída diferente de zero impede a aprovação operacional. Isole qualquer cópia parcial. A pasta existir não indica sucesso.

O verificador compara o resumo de reserva da chave, a integridade SQLite, cada canal e sua testemunha, contas, relações, convites, eventos, reservas, denúncias, filas e caixas. Recusa inclusive inclusões posteriores. A comparação pode ler toda a base. As duas operações [VACUUM INTO](https://www.sqlite.org/lang_vacuum.html) são sequenciais e não congelam o conjunto. O processo de inicialização continua separado dessa verificação. Uma cópia antiga coerente ainda pode ser aberta diretamente ou coincidir com uma referência também revertida.

Sem referência atual, mantenha o serviço isolado. O responsável pela operação deve reconciliar exclusões, revogações, reservas e filas com registros independentes antes de reabrir. Sem evidência suficiente, suspenda a retomada. Não reproduza sessões divergentes. Exija novo estabelecimento autenticado. Um incidente com chave ou cópia exposta exige interromper o acesso, preservar evidências sob restrição e envolver o responsável de segurança.

Para a bancada, o objetivo de perda (RPO) é zero nas paradas planejadas, com escritas suspensas até a comparação. Em desastre, a perda potencial abrange tudo desde a última cópia confiável. Não há limite temporal garantido. O objetivo de retomada (RTO) local é até 15 minutos para verificar, abrir em isolamento e testar login, reservando tempo para intervenção manual. Divergência suspende esse objetivo. [O teste](../tests/backup.test.ts) mede só a abertura até o login e demonstra a perda de um cadastro posterior.

O operador local guarda banco, testemunha e chave em volume cifrado com acesso restrito. A equipe de manutenção responde pelo build e pelas dependências. Custódia de assinatura e resposta a incidentes precisam de responsáveis designados antes da operação externa (#11, #13). O ensaio usa loopback, sem contratação. Uma cópia integral adicional requer aproximadamente outro volume de dados, mais espaço temporário. Dois conjuntos de cerca de 136 MB como na [carga sintética](../research/evidencias/lote-a/carga.json) ocupam cerca de 272 MB antes de folgas e arquivos auxiliares. Para ambiente remoto, estimar armazenamento por retenção, tráfego, certificados e horas de plantão antes de contratar. Exigir TLS, isolamento de ambientes e segredos distintos. Acompanhar contagens agregadas de 429 e 5xx, latência, espaço livre e idade da cópia sem identificadores. Saturação sustentada (#19), disco insuficiente ou falha de verificação impedem abertura pública.

- O servidor volta no tempo. Contas criadas, bloqueios e exclusões feitos depois da cópia se perdem.
- Conversas MLS mais avançadas no aparelho do que no servidor ficam bloqueadas, de propósito, e precisam de nova sessão.
- Quem excluiu a conta reaparece se a cópia for anterior. Repita a exclusão antes de reabrir o serviço.

A cópia contém metadados, digests de senha e a chave que protege nomes reservados. Guarde cifrada e com prazo de descarte.

## Se algo der errado

| Situação | Ação |
|---|---|
| Suspeita de acesso ao banco | Parar o processo, preservar uma cópia, trocar o `.pepper` só com plano para os nomes reservados, avisar as pessoas, pedir troca de senha |
| Suspeita de cliente adulterado | Rodar `research/verify-client.mjs`, interromper o uso, renovar relações a partir de um cliente conferido |
| Chave de versões exposta | Gerar outra, divulgar a nova impressão por canal separado e refazer a versão. Não há revogação automática |
| Dependência vulnerável | `npm audit`, atualizar, executar `npm run check` e `npm run reproduce`, assinar nova versão |

## Manutenção

Mensal: `npm audit` e `npm audit signatures` nas duas árvores. A cada atualização do Node: suíte completa, porque `node:sqlite` ainda é experimental. A cada mudança em `packages/relay.ts`: vetor congelado, interoperabilidade Java e modelo formal.
