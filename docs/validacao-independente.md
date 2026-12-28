# Avaliação do Entrelace · Lote C

**Decisão interna em 28/12/2026 — GO para demonstração local sintética. NO-GO para beta, operação pública ou dados sensíveis.** Não houve auditoria, reprodução por terceiros nem teste de intrusão independente. Nenhuma pessoa ou organização externa designada. As quatro issues permanecem abertas.

Objeto fixado em [c9a0a234eece617505a811d2c8c5571d13d42b9b](https://github.com/viniciusufersa/entrelace/commit/c9a0a234eece617505a811d2c8c5571d13d42b9b), após #31 e #32. A versão no pacote é 1.0.0-experimental.5. A tag publicada antecede essas integrações e não identifica o objeto da avaliação. Registre separadamente a revisão dos instrumentos de reprodução.

## Termo de revisão · #27

Entregar ao especialista uma cópia somente leitura do código e das evidências, sem contas, chaves de distribuição, bancos ou acesso administrativo. Registrar identidade, vínculo, conflitos, método, datas, cobertura por arquivo e exclusões antes do parecer. Confrontar os fluxos da [arquitetura](arquitetura.md) com os [pontos de entrada e especificações](auditoria.md), o [modelo de ameaça](seguranca.md) e a [matriz por perfil](evidencias.md). Exigir rastreio de cada alegação até uma pré-condição, caminho de código, controle negativo e resultado. Revisão de implementação e composição, sem certificação das primitivas, hardware, terceiros ou segurança física.

| Fronteira e adversário | Contrato que precisa ser revisto | Evidência e risco residual |
|---|---|---|
| Convite ou diretório → cliente, servidor ativo | Conferência por canal independente, vínculo entre credencial, participante, consentimento e substituição. Seguir [contas](protocolos/contas.md) e [registro](protocolos/registro-identidades.md) | consent-chain, transparency e witness recusam inconsistências delimitadas. O primeiro contato e a diversidade real de testemunhas continuam dependências de confiança |
| Cliente → caixa, observador da rede | [v1](arquitetura.md#envelope-v1) e [v3](protocolos/envelope-v3.md) usam HPKE Base, X-Wing, HKDF-SHA-256 e AES-256-GCM. Conferir contexto, chave e destinatário. v1 usa Ed25519. v3 exige Ed25519 e ML-DSA-65 dentro do envelope e separa relações | crypto e relay. [Rotação v3](protocolos/relacoes-independentes.md) depende da identidade anterior. Sem sigilo futuro por mensagem em v1 ou v3. Preenchimento deixa tempo e volume observáveis. Ver [medições negativas](decisoes-lote-a.md) |
| [MLS](protocolos/sessoes-mls.md) → transporte e cofre, entrega mal ordenada ou estado temporariamente exposto | ts-mls 2.0.1, perfil privado 0xf00d, X-Wing, HKDF-SHA-512, AES-256-GCM e Ed25519. Conferir admissão, transcript, confirmação, commit, gravação antes do envio e descarte. 0xf017 fica no laboratório | profile, participant e sessions. Até quatro gerações retidas, sem épocas anteriores. [Ensaios históricos](../tests/exposure.test.ts) dependem de descarte e renovação honesta da parte exposta. Recuperação observada com cópia passiva não cobre controle ativo, histórico local ou cliente persistente comprometido |
| Compilação → navegador, distribuidor adulterado | [Verificação do cliente](distribuicao.md), origem da chave de confiança, revisão fixada e integridade antes de servir | Recompilação compara bytes. Uma referência recebida do mesmo servidor pode ser substituída. JavaScript hostil ou dispositivo comprometido alcança dados em uso |
| Serviço → armazenamento e referência do operador | [Continuidade](produto-operacao.md), revogação, retenção e restauração | backup e monitor. A comparação precisa de referência sobrevivente. Saturação prejudica disponibilidade mesmo com memória limitada |

Dependências de #27 — #6 fornece controles, #7, #9, #10, #17 e #18 delimitam a cobertura. Para #28 considerar #6 e #7. Divergências de implementação devem virar registros privados conforme #29.

## Reprodução · #28

Use uma máquina descartável sem credenciais, perfil de navegador ou dados de serviço. Execute em PowerShell 7 com Git, tar, Node 24.14.1 e npm 11.11.0. Parta de uma cópia Git completa dos instrumentos, com a base disponível no histórico. Confirme ambos os SHAs por canal confiável. Instale só artefatos dos dois lockfiles e ferramentas do [roteiro](reproducao.md). O cache pode precisar da rede para obter dependências. Restrinja a execução dos testes ao loopback. Diretório novo isola arquivos, não processos hostis.

~~~powershell
$base = 'c9a0a234eece617505a811d2c8c5571d13d42b9b'
git rev-parse HEAD
git worktree add --detach ../objeto-c $base
if ($LASTEXITCODE) { throw 'Falha ao preparar a base' }
$runner = (Resolve-Path research/reproduce.mjs).Path
$expected = (Resolve-Path research/evidencias/lote-c/reproducao.json).Path
Set-Location ../objeto-c -ErrorAction Stop
npm.cmd ci --ignore-scripts --no-fund --no-audit && npm.cmd run lab:install -- --no-fund --no-audit && npm.cmd run build
if ($LASTEXITCODE) { throw 'Falha no build de referência' }
node $runner $base --review > ../recibo-c.json
if ($LASTEXITCODE) { throw 'Reprodução incompleta' }
node -e "require('node:assert/strict').deepEqual(require('../recibo-c.json'),require(process.argv[1]))" $expected
if ($LASTEXITCODE) { throw 'Divergência no recibo' }
~~~

O [recibo interno](../research/evidencias/lote-c/reproducao.json) contém SHA-256 dos lockfiles, entradas formais, vetores, verificador Java, testes e oito saídas. O SHA Git fixa os demais fontes. Compare objetos JSON, sem depender de finais de linha. O programa extrai git archive em outro diretório temporário, reinstala, recompila e executa os testes em série. O processo descarta o diretório ao terminar. Guarde apenas resultados sanitizados. Uma igualdade não autentica o emissor.

### Registro interno e critérios de comparação

- Clone local sem hardlinks, Windows x64 10.0.26300, em 28/12/2026. Cache exclusivamente offline insuficiente para zod e ts-mls. Instalação com os lockfiles e acesso ao registro concluída. Oito saídas idênticas, 40 testes em 13 arquivos sem omissão. Arquivo extra em dist de cópia descartável produziu erro de inventário. O executor agora também interrompe em falha de criação de processo ou término sem código de saída.
- Vetores X-Wing draft 06 apêndice C, MLSWG suíte 1, quadros e transcripts em crypto e profile, envelope congelado em relay. Exigir igualdade exata e recusa de versão ou bytes excedentes. Os vetores clássicos não validam os identificadores privados.
- [Interoperabilidade Java](reproducao.md#interoperabilidade-com-java) com JDK 25.0.2, JARs Bouncy Castle 1.87 conferidos por check.ps1. [Registro](../research/evidencias/lote-c/interop.jsonl) bidirecional em MLS 0x0001 nas épocas 1 e 2 e em v3 com vetor e envelope novo, recusando caixa errada. Comparar campos de aceitação nos dois sentidos. Sem suporte Java a 0xf00d e 0xf017. Segunda biblioteca não constitui equipe independente.
- Execute npm.cmd run bench uma vez por série, sem outras cargas, e guarde report.json e samples.csv separados por máquina. [300 amostras internas](../research/evidencias/lote-c/samples.csv), Ryzen 7 5700G, carga de 64 bytes, 15 aquecimentos e 100 observações por algoritmo. Medianas de setup em ms e encapsulados em bytes, respectivamente X25519 1,662 / 32, ML-KEM-768 2,199 / 1088 e X-Wing 7,239 / 1120. Compare tamanhos exatamente e reporte mediana, intervalo interquartil e p95 por série. Variações de tempo exigem contexto, sem limiar de aprovação. Outras [séries históricas](medicoes.md) permanecem separadas.
- [TLC](reproducao.md#modelos-tla) 2.19, JAR com SHA-256 conferido. Execute também `java -cp $env:TLA_JAR tlc2.TLC -workers 1 -seed 42 Witness` na mesma pasta. [Extrato](../research/evidencias/lote-c/tlc.txt) sem violação dos invariantes das configurações. Outbox N=4, 1.551 estados distintos (gravação e geração), Continuity N=4, 7.010 (identidade e progresso limitado), Witness N=3, 288 (comparação abstrata). Exigir fila vazia e os mesmos totais. Não cobre o código TypeScript.
- [ProVerif 2.05](reproducao.md#modelos-proverif) reaproveitado, sem nova execução. Preservar os resultados negativos de assinaturas expostas, KEM exposto depois e ausência de comparação em [v3](../research/evidencias/proverif-v3.txt). Conferir consulta por consulta, separando falso, inconclusivo e verdadeiro. Os modelos de envelope não cobrem MLS. A imagem fixada ainda instala pacotes do sistema sem snapshot.

**Recibo externo pendente.** Quem reproduzir deve registrar nome, organização, independência, data UTC, revisões do objeto e instrumentos, sistema, CPU, versões, origem e hashes das ferramentas, comandos e códigos de saída. Anexar recibo, resultados negativos e amostras sanitizadas. Por divergência, registrar esperado, obtido, condição, repetição em pasta nova, impacto e conclusão assinada. Conservar o original. Ausência de ferramenta fica como não executado. Nenhum CI, execução assistida ou revisão automatizada preenche esse campo.

## Regras de engajamento · #29

Autorização atual limitada aos testes internos com dados gerados em máquina local descartável. Sem alvos públicos, terceiros, varreduras, exploração, contas pessoais ou carga externa. Acesso apenas ao código e às instâncias em 127.0.0.1 criadas pelos testes. Reservar portas 4287–4359, sem processos de serviço existentes. Usar usuário sem privilégios, diretório temporário privado e bloquear saída na bancada de testes após o provisionamento. O executor não impõe firewall. Um arquivo de testes por vez, sem multiplicar clientes ou volumes das fixtures. Interromper em 15 minutos, ao observar tráfego fora do escopo, processo residual, dado real, indisponibilidade do host ou destino incerto. Encerrar somente processos próprios, preservar evidência mínima e avisar o responsável.

Qualquer campanha externa requer autorização escrita do operador com equipe identificada, janela UTC, alvos, limites, contato de emergência, exclusões, descarte e direito de interrupção. Revisão com código permite rastrear decisões internas. Avaliação de caixa preta fica restrita ao comportamento observável e requer autorização separada. #27 e #19 continuam condicionantes.

| Controle exercitado em --review | Critério e resultado interno |
|---|---|
| crypto, profile, relay | Identidade, contexto, formato ou caixa incompatível recusados. Vetores válidos aceitos |
| participant, sessions, relations | Retomada entre participantes e entrega fora de ordem nos limites do perfil. Sessão ou época divergente recusada |
| consent-chain, transparency, witness | Continuidade ambígua recusada. Conflito de raízes distinguido de tamanhos diferentes |
| server | Convite concorrente consumido uma vez. Isolamento, replay e revogação verificados no cenário sintético |
| limits-resilience | Cotas existentes preservadas, recuperação após expiração. Novas entradas podem permanecer bloqueadas sob alimentação contínua |
| backup, monitor | Cópia anterior permite login original e perde cadastro posterior. Referência atual acusa divergência. Reversão coordenada das referências ainda passa |

### Tratamento privado e registro inicial

Aplicar [SECURITY.md](../SECURITY.md). Sem canal privado confirmado, solicitar contato sem divulgar detalhes. Manter evidência sanitizada e restrita até revalidação e descarte acordado. Nunca anexar bancos, segredos ou conteúdo de usuários. O mantenedor faz triagem e atribui responsável, segurança confirma alcance, engenharia corrige em privado e o relator coordena divulgação com o mantenedor.

| Impacto observado ou plausível | Decisão e revalidação |
|---|---|
| Crítico · exposição ampla de conteúdo ou perda sistêmica de autenticidade | Suspender uso, exigir reprodução e revalidação externa independente da correção |
| Alto · acesso indevido limitado, perda de continuidade ou indisponibilidade sustentada | Bloquear beta, exigir segundo revisor e regressão na revisão corrigida |
| Médio · degradação contida com recuperação comprovada | Correção e contraprova documentada antes de aceitar risco remanescente |
| Baixo · inconsistência sem perda de propriedade | Revisão pelo mantenedor e verificação dirigida |

Ficha por achado — ID, origem, data, revisão, perfil, hipótese, pré-condições, impacto e confiança, evidência redigida, severidade justificada, dono, prazo, estado, SHA de correção, teste antes/depois, controle válido, revisor, data e decisão. Reabrir se persistir, se o controle válido falhar ou se mudar a premissa. Aceite de risco não encerra achado técnico.

| Registro interno, classificação preliminar | Responsável funcional e condição de revalidação |
|---|---|
| #19 · alto, saturação persistente, aberto | Operação do serviço. Repetir limits-resilience e demonstrar admissão legítima sob pressão sem perder cotas |
| #25 · alto, restauração defasada, aberto | Operação de dados. Repetir backup e monitor com referência independente preservada e exercício de reconciliação |
| #27 · cobertura incompleta, sem parecer externo | Mantenedor. Obter revisão identificada e rastrear cada achado até revalidação |

## Decisão operacional · #30

O mantenedor aceita a limitação de #19 apenas na bancada experimental conforme a integração de #31. Os demais riscos não têm aceite operacional. Papéis abaixo são responsabilidades propostas, sem designações pessoais. A demonstração local exige dados sintéticos, loopback e ausência de uso sensível. Um beta ampliaria a exposição e exigiria todos os critérios abaixo simultaneamente.

| Entrada obrigatória para beta | Estado e responsável |
|---|---|
| #27–29 com três pareceres externos identificados, nenhuma divergência material sem explicação e zero achados críticos ou altos abertos | Pendente · segurança e avaliadores externos |
| Revisão e proveniência verificadas por operador distinto, testemunhas com custódia separada, zero divergências de identidade sem resolução | Pendente · distribuição e operadores |
| #19 com limites numéricos aprovados para participantes, requisições, armazenamento e indisponibilidade, ensaio no limite sem recusa legítima sustentada | Falhou na bancada sob saturação · operação. Sem limites aprovados, admitir zero participantes externos |
| #25 com simulação completa, zero perda planejada, RPO de desastre aprovado e RTO medido de ponta a ponta dentro do limite acordado | Pendente · custódia e operação. Os 15 minutos locais são objetivo parcial, sem RPO garantido em desastre |
| #26 com consentimento revogável registrado para todos, nenhum bloqueio de tarefa essencial, canal privado e escala de suporte testados, prazo de retenção e descarte definido para cada dado | Pendente · produto, privacidade e suporte |

**Exercício interno de mesa com evidência automatizada.** Após restauração, login inicial funciona, cadastro posterior desaparece e a comparação com a referência sobrevivente falha. Decisão simulada de manter o serviço isolado. Não houve exercício com operadores, aviso real ou medição do tempo total.

**Interrupção e saída.** Ao primeiro conflito de identidade, perda da referência, suspeita de exposição, falha de integridade ou excesso dos limites aprovados, operação suspende admissões e escritas e isola o serviço. Segurança registra horário, alcance e revisão. Privacidade coordena comunicação e suporte aos afetados. Custódia conserva originais e segue [recuperação offline](operacao.md) com escritas paradas durante cópia e comparação dos dois bancos. A inicialização não impõe essa verificação. Sem âncora confiável, manter bloqueio. Reconciliar revogações, exclusões e mensagens antes de reabrir. Exigir nova sessão autenticada se houver dúvida de continuidade. Ao término da janela ou retirada do consentimento, encerrar acesso correspondente e conferir descarte conforme retenção acordada.

**Decisão humana pendente.** Registrar responsáveis nominais de operação, segurança e privacidade, SHA, população e janela, limites e contatos, recibos, riscos aceitos com dono e vencimento, ensaio de interrupção, assinaturas e data UTC. Exigir nova decisão após incidente, troca de revisão ou vencimento do aceite. Critério ausente mantém NO-GO.
