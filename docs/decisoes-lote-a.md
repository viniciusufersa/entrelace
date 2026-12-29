# Evidências e decisões do Lote A

Base `28601d108462bec9fa519757ac21ff38eb0f745c`. Os números remetem às issues do repositório. A versão publicada permanece inalterada. Os ensaios usam identidades e bancos sintéticos.

## Convergência e limites

Mantemos os perfis separados. O MLS experimental opera por conta e exige ordenação de commits e vínculo de credenciais. A relação v3 usa caixas e chaves próprias por relação, com autenticação Ed25519 e ML-DSA-65. Transportar commits MLS nessas caixas exigiria definir entrega, recuperação, vinculação e autenticação por relação. A composição ainda não possui especificação e revisão independente suficientes. Não há negociação automática, conversão de estado ou novo perfil nesta alteração.

| Perfil | Identidade e transporte | Evolução e limite |
|---|---|---|
| HPKE v1 | Conta e assinatura clássica | Chave estática; sem FS ou PCS |
| MLS experimental | Conta, assinatura clássica em `0xf00d`; `0xf017` apenas no laboratório | Evolução por geração e época. A retenção limitada e o descarte condicionam FS. Renovação da parte exposta pode recuperar sigilo contra observador passivo |
| Relação v3 | Chaves e caixas por relação, duas assinaturas obrigatórias | A chave de abertura copiada permite ler envelopes destinados a ela até a renovação. Sem ratchet por mensagem |

O ensaio de ordem, repetição e sessão está em [sessions.test.ts](../tests/sessions.test.ts). O controle de correlação do armazenamento está em [observador.json](../research/evidencias/lote-a/observador.json). Os resultados históricos de exposição permanecem em [evidências](evidencias.md) e [exposure.test.ts](../tests/exposure.test.ts). A memória, backups, histórico aberto e um dispositivo persistentemente comprometido ficam fora da garantia de descarte. Renovar apenas o outro participante pode manter o adversário sincronizado. Nenhuma recuperação contra adversário ativo foi demonstrada.

O MLS segue a [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420). Os códigos privados não constituem suítes padronizadas. A [arquitetura MLS](https://www.rfc-editor.org/rfc/rfc9750) separa o serviço de autenticação da entrega. A assinatura ML-DSA segue o [FIPS 204](https://csrc.nist.gov/pubs/fips/204/final); isso não prova a segurança da composição v3.

## Evidências por issue

| Issue | Resultado e limite |
|---|---|
| #2 | Decisão de manter perfis separados. Ordem e rejeição de outra sessão testadas em memória. Convergência nova depende de especificação e revisão independente |
| #3 | Matriz de retenção acima e ensaios históricos. Histórico local e cópias anteriores continuam acessíveis |
| #4 | Recuperação passiva condicionada à renovação da parte exposta. Controle negativo histórico preservado. Atacante ativo permanece fora da garantia |
| #5 | [relay.test.ts](../tests/relay.test.ts) recusa assinaturas individuais inválidas, troca de caixa e versão. A autenticação híbrida não foi provada para MLS |
| #6 | [Interop MLS](../research/evidencias/lote-a/interop-mls.jsonl) com Bouncy Castle 1.87 apenas em `0x0001`; [v3](../research/evidencias/lote-a/interop-v3.jsonl) nos dois sentidos. Suítes MLS privadas sem segundo cliente compatível |
| #7 | [Witness.tla](../research/formal/Witness.tla) verifica comparação abstrata limitada. Modelos anteriores e controles negativos permanecem em [evidências](evidencias.md). Sem prova do código ou resistência quântica computacional |
| #8 | [Continuidade](../packages/consent.ts) exige cadeia contígua após a impressão fixada; recusa bifurcação, ciclo e ordem inválida. [Teste](../tests/consent-chain.test.ts) cobre prefixo legítimo |
| #9 | [Comparador](../research/witness.ts) detecta raízes diferentes no mesmo tamanho. Tamanhos diferentes são inconclusivos. Arquivos e impressões precisam chegar por canais independentes. Não há testemunhas externas operadas |
| #10 | [Verificador](../research/verify-client.mjs) confere inventário, proveniência assinada e revisão opcional. A chave fixada e o verificador precisam ser confiáveis |
| #11 | A proveniência é vinculada ao manifesto e aos lockfiles. Chave permanente, revogação e emissor independente continuam pendentes |
| #12 | [Teste do cofre](../tests/vault-key.test.ts) cobre chave não exportável, frase, sal e dados autenticados. Dispositivo aberto ou frase fraca continuam em risco |
| #13 | [Inventário](../research/supply-chain.ts) exige origem HTTPS do registro e SHA-512 nos dois lockfiles. CI verifica assinaturas e avisos. Não audita o código dos pacotes |
| #14 | [Observador](../research/observer.ts) mede colunas e tamanhos em banco sintético. v3 ainda expõe quantidade de mensagens por caixa |
| #15 | [Ensaio temporal](../research/traffic.ts) compara entrega imediata e em intervalos com sementes distintas para treino e avaliação. O observador escolhe o envio anterior mais próximo. A precisão depende da carga e do modelo |
| #16 | [Ensaio de transporte](../research/transport.ts) compara acesso direto e intermediário HTTP local, incluindo falha do intermediário. TLS e redes externas seguem sem medição |
| #17 | Testes de consentimento, assinatura e comparação cobrem substituições delimitadas. Um servidor pode omitir dados ou apresentar visões isoladas |
| #18 | A comparação exige referências fixadas. Restaurar conjuntamente o estado e todas as referências pode passar despercebido |
| #19 | [Limites](../apps/server/limits.ts) limitam cada mapa a 20 mil entradas e recusam novas entradas quando cheio. Saturação pode negar serviço legítimo. Limites são locais ao processo |

## Verificação e reprodução

Use Node 24.14.1, os dois lockfiles e Java para interoperabilidade e TLC. Os comandos abaixo não publicam versões nem usam dados reais.

```powershell
npm ci --ignore-scripts
npm run lab:install
npm run lint
npm run build
npm test
npm run e2e
npm audit --audit-level=moderate
npm audit --prefix apps/lab/mls --audit-level=moderate
npm audit signatures
npm audit signatures --prefix apps/lab/mls
node research/supply-chain.ts
node research/observer.ts
node research/traffic.ts
node research/transport.ts
./research/interop/check.ps1 <pasta-dos-jars>
node research/interop/relation.ts <pasta-dos-jars>
```

Para TLC 2.19, execute `java -cp <tla2tools.jar> tlc2.TLC -workers 1 -config research/formal/Witness.cfg research/formal/Witness.tla`. A validade das referências é uma entrada idealizada. As propriedades verificadas são concordância, conflito, resultado inconclusivo e rejeição de entrada inválida. O [resultado](../research/evidencias/lote-a/witness-tlc.txt) cobre três tamanhos e duas raízes abstratas. O modelo não prova autenticidade de testemunhas, progresso ou resistência a rollback completo.

As referências de desenho incluem [RFC 9162](https://www.rfc-editor.org/rfc/rfc9162), [SLSA provenance](https://slsa.dev/spec/v1.0/provenance) e [TUF](https://theupdateframework.io/). O comparador não implementa integralmente esses protocolos. A proveniência é assinada pelo emissor local e não estabelece, por si só, um construtor confiável.

## Integração

As mudanças preservam o formato dos envelopes, a versão e a leitura dos históricos. A comparação de referências é uma ferramenta local, sem operadores externos. A revisão independente continua necessária para a composição, as hipóteses de descarte e os serviços de transparência. Os resultados históricos permanecem disponíveis em [medições](medicoes.md) e [evidências](evidencias.md).

## Resultados desta execução

Lint, build, 60 testes Node e 33 testes de navegador passaram. A auditoria de dependências não informou vulnerabilidades nos dois projetos. As assinaturas de registro foram verificadas para 23 pacotes instalados na raiz e 11 no laboratório. O inventário dos lockfiles contém 77 e 11 entradas, respectivamente.

O TLC 2.19 explorou 288 estados distintos no modelo de comparação, sem contraexemplo às invariantes declaradas. A troca MLS com Java passou em duas épocas na suíte `0x0001`. O v3 passou nos dois sentidos para um vetor congelado e um envelope novo. Esses ensaios não cobrem interoperabilidade das suítes MLS privadas.

Na carga local de 1.000 caixas e 10.000 pacotes, com um cliente em loopback, a mediana foi 3,37 ms para gravação e 2,88 ms para leitura. O P95 foi 4,71 e 4,08 ms. A medição histórica registrou 2,94 e 2,54 ms de mediana. São execuções distintas, sem controle de carga da máquina, e a diferença não demonstra regressão causal. [Dados atuais](../research/evidencias/lote-a/carga.json).

O ensaio de metadados encontrou cinco tamanhos distintos no v1 e um no v3 para cinco textos. O banco ainda permite contar mensagens por caixa. No [modelo temporal](../research/evidencias/lote-a/trafego.json), com intervalo médio de 1.000 ms, a precisão foi 98,7% na entrega imediata e 78,7% na entrega agendada a cada segundo. A mediana de atraso passou de 47 a 547 ms. A taxa de falso positivo divide associações erradas pelos três pares incorretos possíveis por recepção. O modelo assume um quadro por mensagem e não representa tráfego real.

| Topologia | Quem observa | Limite |
|---|---|---|
| Direta | Servidor vê endereço de origem e conteúdo recebido | TLS protege o trânsito, quando configurado fora deste ensaio |
| Intermediário com terminação | Intermediário vê origem e conteúdo; servidor vê o endereço do intermediário | Introduz confiança e ponto de falha. Cabeçalhos encaminhados podem revelar a origem |
| Rede de anonimato | Entradas e saídas observam partes distintas do percurso | Exige operador e avaliação próprios. Correlação global permanece possível |

Na [medição local](../research/evidencias/lote-a/transporte.json), o intermediário HTTP elevou a mediana de 1,01 para 1,74 ms em 100 pedidos por topologia. Após desligá-lo, a rota direta continuou respondendo. Os tempos variam por execução. A aprovação dos testes não comprova segurança criptográfica integral. As issues que exigem revisão, testemunhas ou operação independente permanecem abertas.

## Saturação e recuperação

Na manutenção posterior à integração dos lotes, cotas de entrada por endereço passaram a ter mapa próprio, com até 20 mil entradas adicionais. Sob pressão, a limpeza reaproveita cotas integralmente recompostas, com frequência máxima de uma vez por segundo nas tentativas de admissão. Cotas parciais, bloqueios vigentes e desafios usados ainda não expirados permanecem registrados. O custo de memória aumenta com o mapa adicional. Um conjunto de entradas ativas pode continuar esgotando qualquer um dos mapas. A #19 permanece aberta e o limite segue restrito à bancada experimental. Os resultados históricos abaixo descrevem a revisão anterior.

O [ensaio de resiliência](../tests/limits-resilience.test.ts) alimenta os mapas locais em um processo isolado, com avanço controlado do relógio. Durante a alimentação, novas entradas são recusadas mesmo após a passagem do prazo original. Entradas mantidas continuam sujeitas às cotas. Uma autenticação correta com entrada prévia no mapa de falhas pode prosseguir e liberar a entrada. Uma autenticação correta sem entrada prévia recebe 429 quando o mapa está cheio. Uma sessão já aberta continua atendida enquanto sua origem possui entrada e cota disponível. Uma nova origem pode ser recusada pelo mapa geral.

Após cessar a alimentação e executar a limpeza depois da expiração, o acesso volta a ser admitido. A cota diária não é reiniciada pela limpeza antecipadamente. O [teste de trabalho](../tests/limits.test.ts) cobre repetição e expiração de desafios. A saturação integral do mapa de desafios não foi gerada neste ensaio.

Permanece possível negar serviço a novas entradas mantendo as existentes ativas. Expulsar entradas antes do prazo reiniciaria cotas ou permitiria repetição de desafios. Limites por processo e a limpeza periódica não garantem disponibilidade sob ataque sustentado. A mitigação operacional depende de controle de admissão e capacidade compartilhados. A issue #19 permanece aberta.

## Aviso do CI

Os SHAs atuais de `actions/checkout` e `actions/setup-node` declaram Node 20. O CI executou com Node 24 por transição do executor e emitiu aviso sem falhar. A versão 24.14.1 instalada para o projeto é uma configuração distinta do runtime das Actions.

Na manutenção das Actions, atualizar ambos os SHAs para revisões oficiais que declarem `node24`, conferir as alterações e repetir o CI, preservando a fixação por SHA. As revisões permanecem inalteradas nesta verificação. Consulte o [aviso do GitHub](https://github.blog/changelog/2025-09-19-deprecation-of-node-20-on-github-actions-runners/) e os manifestos das revisões de [checkout](https://github.com/actions/checkout/blob/11d5960a326750d5838078e36cf38b85af677262/action.yml) e [setup-node](https://github.com/actions/setup-node/blob/49933ea5288caeca8642d1e84afbd3f7d6820020/action.yml).
