# Crypto Lab interativo

O laboratório usa o mesmo cliente e sistema visual do Entrelace. O mensageiro e seus formatos permanecem inalterados. A expansão implementada cobre o contrato de pesquisa, o observatório, o explorador formal e o ensaio de exposição v3. Os demais módulos permanecem na [especificação](crypto-lab-especificacao.md).

## Como usar

Após instalar as duas árvores pelos lockfiles, execute os comandos na raiz.

~~~powershell
npm.cmd ci --ignore-scripts
npm.cmd run lab:install
npm.cmd run build
npm.cmd start
~~~

Abra http://127.0.0.1:4173 e selecione Crypto Lab. O Observatório compara as amostras históricas por tempo de estabelecimento ou tamanho. Selecione uma série para consultar os quantis e exportar o resultado. O explorador permite consultar modelos, configurações, consultas ProVerif e navegar no traço real do TLC. No Adversário, escolha exposição temporária ou persistente e execute o cenário v3. O resultado mostra controles, eventos e duração da execução. É possível cancelar o worker.

## Contrato e proveniência

O esquema em [research-contract.ts](../apps/lab/research-contract.ts) valida versão, tipo de evidência, origem, hash, eventos, métricas, controles e limites. O JSON exportado contém somente esses campos. Os hashes do acervo usam texto UTF-8 com finais de linha LF. O build incorpora arquivos versionados e seus hashes, sem consultar serviços durante o uso. O hash identifica conteúdo, sem autenticar a origem por si só.

O ensaio de exposição executa operações reais com participantes descartáveis em um worker. No cenário persistente, o ensaio fornece uma cópia da chave renovada ao adversário. A detecção de repetição usa um conjunto local de identificadores. A abertura criptográfica isolada aceita o envelope repetido. As chaves e os envelopes não são retornados na exportação. O prazo de 30 segundos encerra o worker. Não há limite rígido de memória imposto pelo navegador.

O Observatório usa [300 amostras históricas](../research/evidencias/lote-c/samples.csv) do Lote C. Quantis usam a posição inteira superior na série ordenada. O ambiente da coleta consta no [dossiê](validacao-independente.md). A duração do ensaio atual varia por execução. O explorador lê [resumos TLC](../research/evidencias/lote-c/tlc.txt) e [consultas ProVerif](../research/evidencias/proverif-v3.txt). Os modelos são abstrações. A saída ProVerif preservada não contém traços completos.

## Contraexemplo e reprodução

O [traço TLC](../research/evidencias/outbox-exemplo.txt) foi gerado com o modelo [OutboxExample](../research/formal/OutboxExample.tla), que declara deliberadamente o invariante NoPublish. O traço chega à publicação após persistência. A violação é esperada nesse controle e não representa uma falha encontrada no aplicativo.

Com Java e o JAR TLC 2.19 verificado pelo SHA-256 indicado em [reprodução](reproducao.md), gere um arquivo novo e compare seu conteúdo com o traço arquivado. O programa recusa JAR divergente e destino existente.

~~~powershell
node research/formal/example.mjs $env:TLA_JAR ../outbox-reproduzido.txt
node research/interactive.mjs ../ensaio-reproduzido.json
node --test tests/research.test.ts
npm.cmd run e2e -- tests/research.spec.ts --workers=1
~~~

O segundo comando executa os cenários temporário e persistente e grava resultados sanitizados em um destino novo. O [ensaio versionado](../research/evidencias/ensaio-interativo.json) contém os resultados locais. Compare controles e condições. Tempos não são determinísticos. A reprodução do traço depende da mesma versão e semente do TLC. Para repetir as verificações completas dos modelos, consulte [reprodução](reproducao.md).

Os testes de navegador exercitam seleção de séries, exportação, navegação do traço, resultados negativos e execução sintética. As evidências formais se referem aos modelos e às configurações arquivadas. O ensaio v3 não demonstra segurança de uma sessão real contra comprometimento persistente ou adversário ativo.
