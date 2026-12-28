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
