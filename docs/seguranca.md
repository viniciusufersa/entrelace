# Modelo de ameaças

Priorização qualitativa. As propriedades citadas têm evidência na [matriz](evidencias.md). O que foi avaliado para reduzir os riscos restantes está em [decisões](decisoes.md). Nenhuma auditoria independente foi feita.

## Fronteiras

Pessoa → navegador e cofre → iniciador ou servidor → rede local → processo Node → SQLite. Um segundo canal, fora do sistema, liga as pessoas para comparar impressões e entregar convites.

## O que se protege

| Ativo | Onde fica |
|---|---|
| Texto das mensagens | Cofre das duas pessoas |
| Chaves privadas e estado das sessões | Cofre local, sob a frase |
| Senha, código de recuperação e token | Com a pessoa. O servidor guarda só verificador e resumos |
| Vínculo entre pessoas | Cofre. Também no servidor, nas conversas por conta |
| Identidade das chaves | Impressões comparadas e registro |
| Código do cliente | Versão assinada, para quem usa o iniciador |

## Adversários

| Quem | O que consegue | Controle | Risco restante |
|---|---|---|---|
| Observador da rede | Horários, volume, classes de tamanho | Conteúdo cifrado, preenchimento | Alto fora de loopback, porque não há TLS |
| Operador curioso | Pares e atividade das conversas por conta. Nas relações independentes, caixas e horários | Caixas sem conta, sem recibos | Médio. Correlação por endereço e tempo |
| Operador malicioso | Omitir, atrasar, mostrar histórias diferentes, tentar trocar chaves | Impressão no convite, consentimento assinado, registro verificável, comparação externa | Alto se ninguém comparar impressões |
| Quem distribui o cliente | Entregar outro código | Iniciador com versão assinada | **Alto** no modo em que o servidor entrega o cliente |
| Contato mal-intencionado | Guardar, divulgar, reenviar conteúdo | Bloqueio, encerramento, denúncia voluntária nas conversas por conta | Fora do alcance técnico |
| Abusador externo | Cadastro em massa, tentativa de senha, ocupar caixas | Prova de trabalho, pausas, cotas | Médio. Sem defesa distribuída |
| Quem copia o banco | Metadados, tentativa offline de senha | scrypt, HMAC com chave separada, tokens em digest | Médio |
| Quem copia o cofre fechado | Tentativa offline da frase | PBKDF2 com 600 mil iterações | Depende da frase |
| Quem copia o cofre aberto uma vez | Histórico guardado e estado atual | MLS: mensagens lidas não reabrem e a cópia perde acesso quando a parte exposta renova | Alto em v1 e v3 até renovar. Atacante ativo pode impedir a recuperação |
| Quem usa o navegador aberto | Ler e enviar como a pessoa | Encerramento após 30 minutos sem uso, ajustável | Alto dentro do prazo |
| Quem controla o aparelho | Tudo o que a pessoa vê | Nenhum | Total |
| Computador quântico futuro | Depende da composição | Sigilo híbrido em todos os perfis, assinatura híbrida no v3 | Assinatura clássica nas contas, no v1 e no MLS |

## Hipóteses necessárias

1. O aparelho e o navegador são íntegros durante o uso.
2. As impressões foram comparadas por um canal que o operador não controla.
3. O convite chegou apenas à pessoa certa.
4. X-Wing, HKDF, AES-GCM, Ed25519 e ML-DSA-65 oferecem o que suas especificações descrevem, e as bibliotecas as implementam corretamente.
5. A impressão da chave de versões veio por um canal diferente do que entregou os arquivos.

## O que não é prometido

Anonimato, resistência a análise de tráfego, recuperação contra atacante ativo, sigilo diante de um aparelho comprometido, disponibilidade, entrega garantida, negação plausível, prova de identidade civil.
