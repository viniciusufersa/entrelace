# Crypto Lab · especificação de expansão

Base de manutenção `bc6f6022e55eba6f9734c40c380930e4aa61d4f6`. A versão publicada continua 1.0.0-experimental.5. Esta especificação orienta implementação futura mediante aprovação. Os oito módulos ainda não foram implementados integralmente.

## Objetivo e fronteiras

Construir uma bancada interativa para investigar perguntas verificáveis sobre comunicações privadas. A contribuição acadêmica pretendida é a comparação reproduzível de condições e custos. Não há alegação de novidade criptográfica, anonimato ou revisão por pares. Resultados negativos fazem parte do acervo.

O [mensageiro](arquitetura.md) mantém v1, relações v3 e MLS experimental. O [laboratório](evidencias.md) já mede HPKE, sessões, tráfego e registros. Os [modelos](reproducao.md) cobrem propriedades delimitadas. A interface existente em apps/web e os desenhos compartilhados permanecem como referência visual. Experimentos usam identidades e mensagens sintéticas e nunca alteram contas, cofres, chaves ou configuração do mensageiro. O adversário tem somente as observações e exposições declaradas no cenário.

## Arquitetura compartilhada proposta

1. Um catálogo versionado descreve identificador, revisão, pergunta, hipótese, referência, tipo de execução, parâmetros permitidos, limites e controles. Cada módulo registra um executor com entrada validada e saída tipada. Reutilizar TypeScript e os esquemas Zod existentes.
2. Um executor isolado por execução recebe parâmetros e semente apenas para simulação. Operações criptográficas reais usam o gerador seguro da biblioteca, sem semente determinística de produção. Usar worker com prazo e cancelamento, limite de memória e tamanho de entrada. Worker não é fronteira de segurança contra código hostil. Ferramentas formais e bibliotecas nativas ficam em processo local separado e optativo, com versões e hashes fixados.
3. O contrato de resultado contém versão do esquema, revisão do código e dependências, ambiente, cenário, parâmetros públicos, tipo de evidência, eventos ordenados, métricas com unidades, controles, avisos e estado final. Estados possíveis incluem concluído, falhou, cancelado e não executado. Segredos e material de chave ficam no executor e nunca entram em eventos ou exportações.
4. Separar eventos reais de simulação e de verificação formal no contrato e na interface. Um evento formal referencia modelo, configuração, consulta e saída real. Uma animação didática recebe rótulo conceitual e não alimenta métricas.
5. O observatório lê os mesmos resultados por adaptadores dos experimentos existentes. Exportar JSON versionado e CSV de amostras públicas, com proveniência e condições. Importações validam esquema e tamanho. Inicialmente usar arquivos locais escolhidos pela pessoa e memória da sessão, sem novo serviço. Não gravar dados privados no navegador.
6. A interface usa o sistema visual aprovado. Um fluxo de cenário, linha temporal e inspetor mostram apenas campos públicos e mudanças de estado redigidas. Comparações alinhadas por unidade e condições exibem amostra, mediana, intervalo interquartil e p95. Cancelamento e erros ficam visíveis e acessíveis por teclado.

### Método comum de aceitação

Fixar revisão, versões, licença, plataforma, carga, aquecimento, quantidade de amostras e limites. Executar controle positivo e negativo em cada cenário. Preservar saída original sanitizada, hash e comando. Reportar latência em ms, memória em bytes, volume em bytes e vazão em operações/s. Informar dispersão e falhas, sem substituir ausência de medida por zero. Repetir a série em outra máquina antes de alegar reprodução externa. Tempo de execução local não demonstra segurança criptográfica.

## 1 · Adversary Lab

**Pergunta.** Quais mensagens ficam acessíveis antes, durante e depois de uma exposição? Útil para explicar os limites de descarte e renovação. A base inclui tests/exposure.test.ts, participant, sessions e relações v3. Reutilizar esses ensaios com participantes descartáveis.

**Execução.** Selecionar perfil, instante e material exposto, duração, adversário passivo ou ativo e retenção. O executor de teste captura apenas estados sintéticos em memória, tenta recuperar mensagens realmente cifradas e retorna sucesso por identificador, sem revelar chaves. Exibir linha temporal de exposição, renovação e descarte. Testar envelope adulterado, repetição, troca de identidade, servidor que omite e cópia antiga em armazenamento isolado.

**Controles.** Uma chave de mensagem válida abre a mensagem correspondente. Contexto ou assinatura alterados são recusados. Uma cópia completa revertida com a referência pode passar na comparação. Exposição persistente continua comprometendo mensagens. Recuperação requer entrada secreta nova de participante honesto e fim do acesso adversário. Registrar mensagens acessíveis e recusadas por cenário. Recusa do cliente isoladamente não demonstra sigilo futuro. Não instrumentar sessões reais. Viabilidade local alta para ensaios existentes, com modelos de adversário adicionais sujeitos a revisão.

## 2 · Zero-Knowledge Identity

**Pergunta.** Um verificador pode confirmar um atributo sem receber o valor privado? A identidade atual usa vínculos e consentimento, sem provas de conhecimento zero. Separar prova de relação matemática, credencial assinada por emissor e divulgação seletiva. O modelo de dados de credenciais por si só não fornece prova de conhecimento zero.

**Candidatos.** [W3C VC Data Model 2.0](https://www.w3.org/TR/vc-data-model-2.0/) e [BBS Cryptosuites](https://www.w3.org/TR/2026/CRD-vc-di-bbs-20260910/) para divulgação seletiva, com status de candidata na referência consultada. [Circom e snarkjs](https://github.com/iden3/snarkjs) para circuitos Groth16 locais. Avaliar licença, manutenção, vetores e custo de geração antes de incorporar. Cerimônia de parâmetros confiável é hipótese relevante em Groth16.

**Ensaio.** Atributo sintético de idade e limite público, prova ligada a desafio e contexto previstos pelo esquema escolhido. Inspecionar separadamente testemunha privada e entradas públicas apenas no ambiente local descartável. Verificar prova válida, limite falso, prova alterada e desafio reutilizado. Medir bytes, tempo de prova e verificação. Para credenciais, verificar emissor, validade, status e correlação entre apresentações. Aceitar somente se negativos forem recusados e nenhum dado privado sair no resultado. Sem emissor ou parâmetros confiáveis, demonstração limitada. Integração de identidade real e revogação externa ficam pendentes.

## 3 · Post-Quantum Ratchet

**Pergunta.** Como a evolução de chaves altera a exposição e o custo por mensagem? Comparar o envelope v3, o MLS opcional e esquemas de referência. O perfil privado MLS não equivale automaticamente a um ratchet pós-quântico padronizado.

**Candidatos.** [Double Ratchet e extensões](https://signal.org/docs/specifications/doubleratchet/), [ML-KEM Braid](https://signal.org/docs/specifications/mlkembraid/), [FIPS 203](https://csrc.nist.gov/pubs/fips/203/final), [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html) e [HPKE](https://www.rfc-editor.org/rfc/rfc9180.html). Especificações Signal servem como referência de comparação. Avaliar implementação mantida e licença antes de qualquer integração. X-Wing segue [rascunho](https://datatracker.ietf.org/doc/draft-connolly-cfrg-xwing-kem/), com revisão da biblioteca fixada no projeto.

**Ensaio.** Medir estabelecimento, 100 mensagens, renovação, janela fora de ordem e memória do processo. Testar cópia passiva do estado, atualização honesta, perda e duplicação. Aceitar resultados por perfil e instante com janela explícita e recusas registradas. Não construir combinador próprio. Sem implementação compatível, exibir comparação documental e marcar execução indisponível. Pesquisa de integração permanece separada do mensageiro.

## 4 · Entrelace Mixnet

**Pergunta.** Como atraso e cobertura mudam correlação de tráfego? O [ensaio atual](decisoes-lote-a.md) contém observador sintético e agendamento simples. [Loopix](https://www.usenix.org/conference/usenixsecurity17/technical-sessions/presentation/piotrowska) fundamenta a comparação com mistura e cobertura.

**Ensaio.** Simular comunicação direta, retransmissão e mistura com três intermediários. Fixar topologia, distribuição de chegada, atraso, cobertura, lote e semente. Comparar observador de um nó e observador global. Separar rótulos verdadeiros do que o observador recebe. Medir precisão, falsos positivos, bytes por mensagem, latência e CPU em várias cargas. Controle positivo com correlação direta e negativo com observador sem acesso a eventos. Reportar custo de cobertura inclusive em ociosidade.

**Aceitação e limites.** Mesma carga e sementes em cada comparação, resultados negativos preservados e limites de fila explícitos. Nós no mesmo computador não representam operadores independentes. Simulação não demonstra anonimato ou resistência a observação global. Rede real, acordos de operadores e avaliação externa ficam fora da primeira execução.

## 5 · Private Information Retrieval

**Pergunta.** O servidor aprende o índice consultado? Comparar busca direta com PIR de dois servidores não coludentes. O servidor ainda observa volume e horário. [Function Secret Sharing](https://eprint.iacr.org/2018/707) descreve funções distribuídas, incluindo DPF. A [implementação C++ do Google](https://github.com/google/distributed_point_functions) é candidata de pesquisa, com custo de compilação e integração a avaliar.

**Ensaio.** Base sintética de 100, 1.000 e 10.000 registros iguais em tamanho. Gerar consultas pelo esquema existente, avaliar em dois processos e combinar respostas conforme a biblioteca. Conferir valor com busca direta, testar consulta inválida e base divergente. Medir bytes de consulta/resposta, armazenamento, CPU e tempo. Mostrar a visão separada de cada servidor e o caso de conluio. Não derivar protocolo próprio de uma demonstração de DPF. Viabilidade local condicionada à biblioteca e ferramenta C++; sem elas registrar bloqueio, sem simular uma prova de privacidade.

## 6 · Formal Verification Explorer

**Pergunta.** Quais estados e invariantes foram efetivamente examinados? Reutilizar Outbox, Continuity, Witness e resultados ProVerif. [TLA+ e TLC](https://github.com/tlaplus/tlaplus) exploram modelos finitos. [ProVerif](https://bblanche.gitlabpages.inria.fr/proverif/) analisa modelos simbólicos.

**Ensaio.** Importar saídas reais com hash do modelo, configuração, versão da ferramenta e consulta. Exibir estados e arestas apenas quando presentes no traço exportado. Para resultados agregados sem traço, mostrar contagens e hipóteses, com grafo conceitual identificado. Navegar um contraexemplo real preservado, comparando a consulta e o primeiro estado violador. Controle positivo com modelo finito aprovado e negativo com hipótese removida e contraexemplo real. Recusar resultado de outro hash. Comparar cobertura e limites entre modelos sem equiparar a implementação TypeScript ao modelo.

**Viabilidade.** Alta para leitura de acervo, condicionada a Java ou ProVerif para nova execução. Nenhuma prova simbólica certifica resistência computacional pós-quântica.

## 7 · Threshold Cryptography

**Pergunta.** Quantos participantes precisam colaborar e o que ocorre quando faltam? [Shamir](https://doi.org/10.1145/359168.359176) reconstrói um segredo a partir de partes. [FROST, RFC 9591](https://www.rfc-editor.org/rfc/rfc9591.html) descreve assinatura de limiar Schnorr em duas rodadas. São operações e hipóteses distintas.

**Candidatos e ensaio.** Avaliar [frost](https://github.com/ZcashFoundation/frost) em Rust com versões fixadas e vetores oficiais. Para compartilhamento selecionar biblioteca revisada antes da execução. Usar 2 de 3 participantes sintéticos. Verificar assinatura agregada com chave pública, recusar conjunto insuficiente, participante duplicado e contribuição inválida. Registrar indisponibilidade, conluio no limiar e custo por rodada. Nunca reutilizar nonces. Não reconstruir a chave privada em uma assinatura FROST. Não integrar custódia real ou afirmar segurança de participantes no mesmo processo.

## 8 · Entrelace Observatory

**Pergunta.** Quais resultados podem ser comparados e reproduzidos? Reutilizar os relatórios de bench, sessões, observador e verificações. Adaptadores validam unidades, versão, origem e controles. Resultados históricos incompletos recebem campos ausentes explícitos.

**Ensaio.** Importar duas séries reais com condições iguais e uma com condições diferentes. Conferir totais com amostras, recusar esquema inválido e impedir comparação direta de unidades incompatíveis. Filtrar por perfil e hipótese, exibir positivos e negativos e exportar JSON e CSV sanitizados. Guardar hash e comando de origem. Aceitar reimportação equivalente sem duplicação e indicar divergência de revisão. Sem armazenamento compartilhado ou serviço externo na primeira entrega.

## Ordem de implementação proposta

1. Contrato de resultados, limites e adaptadores do Observatory. Os demais módulos dependem de proveniência comum.
2. Formal Verification Explorer sobre arquivos existentes e Adversary Lab com testes sintéticos já disponíveis. Validar rótulos e controles antes de acrescentar cenários.
3. Post-Quantum Ratchet e Mixnet em simuladores isolados. Comparar hipóteses antes de incorporar ferramentas externas.
4. Avaliar viabilidade e dependências de Zero-Knowledge Identity, PIR e Threshold Cryptography separadamente. Aprovar bibliotecas, licenças e vetores antes de implementar cada executor.
5. Integrar visualizações por contrato e conferir acessibilidade, limites de recursos e exportação. A ordem permite interromper uma investigação sem afetar o mensageiro.

## Matriz de viabilidade

| Módulo | Estado | Execução local | Dependência ou risco |
|---|---|---|---|
| Adversary Lab | Testes existentes | Alta | Cobertura ativa parcial, exposição só sintética |
| Zero-Knowledge Identity | Investigação | Condicionada | Circuito, parâmetros, emissor e biblioteca |
| Post-Quantum Ratchet | Referências e perfis existentes | Condicionada | Implementação compatível e revisão de composição |
| Mixnet | Observador e agendamento simples | Simulação viável | Independência operacional ausente |
| PIR | Sem executor | Condicionada | C++ e hipótese de não conluio |
| Formal Explorer | Modelos e saídas existentes | Alta para consulta | Ferramentas locais para repetir verificações |
| Threshold | Investigação | Condicionada | Rust, vetores e gestão de nonces |
| Observatory | Relatórios existentes | Alta | Normalização sem inventar métricas |

## Contribuição científica e limites

Uma contribuição possível é um conjunto de experimentos com condições explícitas, código, dados sintéticos, resultados negativos e comparação de custos. Questões acadêmicas incluem o efeito da janela de retenção sobre exposição, o custo de cobertura sobre correlação e a relação entre limiar e disponibilidade. Registrar hipóteses antes da coleta, separar exploração de confirmação, publicar versões e informar ameaças à validade. Revisão por pares, reprodução independente e avaliação criptográfica especializada continuam necessárias para alegações mais fortes. Nenhum experimento autoriza operação pública ou uso sensível.
