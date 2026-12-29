# Entrelace

[English](README.en.md)

Mensageiro experimental que funciona sem nome real, telefone ou e-mail, com um laboratório aberto para medir a criptografia que ele usa.

![Página inicial do Entrelace](docs/imagens/inicio.png)

> **Projeto de estudo. Não use para comunicação sensível.** O código, os protocolos e os modelos não passaram por auditoria independente. Roda só no computador local, com dados fictícios.

## Por que existe

Mensageiros costumam pedir um telefone e confiança em promessas difíceis de conferir. O Entrelace investiga três perguntas: quanta identidade dá para dispensar, quanto o servidor precisa saber e quanto custa proteger mensagens com um método clássico e um pós-quântico ao mesmo tempo. Cada resposta vem com a evidência que a sustenta e com o que ainda não foi demonstrado.

## O que faz

- **Conta sem dados civis.** O identificador de acesso é gerado. Pseudônimo e usuário são opcionais.
- **Conversa com consentimento.** Convite de uso único, aceite assinado e comparação de impressões.
- **Relações independentes.** Chaves, endereço e pseudônimo próprios para cada contato.
- **Cofre local cifrado.** Chaves e histórico ficam no navegador, sob uma frase que não sai dele.
- **Inspetor.** Mostra o que protegeu cada mensagem e o que não foi demonstrado.
- **Demonstrações.** Camadas da arquitetura, percurso de uma mensagem com cifra real e o que o servidor enxerga em cada perfil.
- **Crypto Lab.** Medições, conceitos, protocolos passo a passo, simulação de falhas e evidências, sem conta.

| Conversa | Crypto Lab |
|---|---|
| ![Conversa cifrada entre dois pseudônimos](docs/imagens/conversa.png) | ![Tempos medidos de três mecanismos no Crypto Lab](docs/imagens/laboratorio.png) |

## Executar

Requer Node.js 24.14.1 e Google Chrome atual.

```powershell
npm ci --ignore-scripts
npm run lab:install
npm run dev
```

Abra [http://127.0.0.1:4173](http://127.0.0.1:4173), com o IP exato, e encerre com Ctrl+C. Se o PowerShell bloquear o `npm`, use `npm.cmd`.

Para ver uma conversa, abra dois perfis do Chrome, crie uma conta em cada um, gere um convite no primeiro e use o código no segundo. Mudar a porta muda a origem e esconde o cofre criado na anterior.

## Perfis de proteção

| | HPKE v1 | MLS | Relação v3 |
|---|---|---|---|
| Uso | Conversa por conta | Conversa por conta, opcional | Relação independente |
| Sigilo clássico e pós-quântico | Sim | Sim | Sim |
| Assinatura pós-quântica | Não | Não | Sim, junto da clássica |
| Mensagem lida continua protegida se o estado vazar depois | Não | Sim, em ensaio | Só após renovar |
| O servidor conhece o par | Sim | Sim | Não pelos dados guardados |

As condições de cada linha estão na [matriz de evidências](docs/evidencias.md). O operador ainda vê endereço de rede e horário em qualquer perfil.

## Resultados

Em um Ryzen 7 5700G com Node 24.14.1, mediana de 100 amostras:

| Mecanismo | Estabelecer contextos | Encapsulamento |
|---|---:|---:|
| X25519 | 1,484 ms | 32 B |
| ML-KEM-768 | 1,984 ms | 1.088 B |
| X-Wing, os dois juntos | 6,097 ms | 1.120 B |

São números de um computador. Veja [método e demais séries](docs/medicoes.md).

## Arquitetura

![Cinco camadas do Entrelace em perspectiva, com a camada Core em destaque](docs/imagens/camadas.png)

O navegador cifra, assina e guarda as chaves. O servidor autoriza e entrega envelopes que não consegue abrir. O laboratório roda em um worker separado, sem acesso ao cofre.

| Pasta | Conteúdo |
|---|---|
| `apps/web` | Interface |
| `apps/catalog` | Catálogo local dos componentes, com `npm run catalog` |
| `apps/server` | Contas, fila e caixas |
| `apps/client` | Iniciador que confere o cliente assinado |
| `apps/lab` | Medições e sessões MLS |
| `packages` | Criptografia, formatos e validação |
| `research` | Bancadas, modelos formais, interoperabilidade e dados |
| `tests` | Testes de Node e de navegador, com vetores |

TypeScript, Node.js, SQLite, Web Crypto, [hpke-js](https://github.com/dajiaji/hpke-js), [noble](https://github.com/paulmillr/noble-post-quantum) e [ts-mls](https://github.com/LukaJCB/ts-mls). Interface sem framework.

## Testar e reproduzir

```powershell
npm run check
npm run reproduce
```

O primeiro executa lint, tipos, build e testes. O segundo reconstrói o commit em pasta limpa e compara os arquivos. Medições, modelos e interoperabilidade estão no [guia de reprodução](docs/reproducao.md).

## Limites

- HPKE v1 e v3 não protegem mensagens anteriores se a chave vazar.
- Recuperação contra um atacante ativo não foi demonstrada.
- Contas e MLS usam assinatura clássica. O MLS híbrido não tem segunda implementação.
- As referências de identidade rodam sob a mesma pessoa que opera o servidor.
- Quem entrega o cliente web pode entregar outro código. O [iniciador](docs/distribuicao.md) reduz o problema para quem o usa.
- Sem avaliação jurídica, testes com pessoas ou celulares físicos.

Detalhes no [modelo de ameaças](docs/seguranca.md) e na [pesquisa](docs/pesquisa.md#limitações).

## Documentação

- **Entender:** [pesquisa](docs/pesquisa.md), [arquitetura](docs/arquitetura.md), [modelo de ameaças](docs/seguranca.md)
- **Protocolos:** [contas](docs/protocolos/contas.md), [MLS](docs/protocolos/sessoes-mls.md), [envelope v3](docs/protocolos/envelope-v3.md), [relações](docs/protocolos/relacoes-independentes.md), [registro](docs/protocolos/registro-identidades.md)
- **Conferir:** [evidências](docs/evidencias.md), [medições](docs/medicoes.md), [reprodução](docs/reproducao.md), [roteiro para auditoria](docs/auditoria.md), [expansão do Crypto Lab](docs/crypto-lab-especificacao.md), [laboratório interativo](docs/crypto-lab-interativo.md)
- **Operar:** [operação local](docs/operacao.md), [distribuição](docs/distribuicao.md), [obrigações jurídicas](docs/obrigacoes.md)
- **Decidir:** [alternativas avaliadas e próximos passos](docs/decisoes.md)
- **Participar:** [contribuir](CONTRIBUTING.md), [segurança](SECURITY.md), [versões](CHANGELOG.md), [licenças](docs/dependencias.md)

## Licença

[MIT](LICENSE). Fonte Manrope sob OFL-1.1. Nome e marca provisórios. Sem afiliação com os projetos citados.
