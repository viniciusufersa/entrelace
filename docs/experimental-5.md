# Entrelace 1.0.0-experimental.5

Entrega local na branch `consolidacao-tecnica`. Base visual `4122fd4`, revisão técnica reproduzida `afb6406dbfdc1be83886f8e16a60d7b07ffba4eb`. A revisão seguinte acrescenta este relatório. Permanecem os formatos de mensagens, dependências criptográficas, arte, componentes e experiências da experimental.4.

## Contratos e limites

| Ameaça | Mudança e validação | Limite |
|---|---|---|
| O servidor fecha a conexão antes da resposta de exclusão ou revogação | O cliente adia a recarga e espera a confirmação remota e a transação local. Com resposta atrasada, a contagem de registros passou a zero em ambos os fluxos. Ao abortar a transação de revogação, permaneceram dois registros e apareceu o alerta. | Sem confirmação, o cliente preserva o cofre. Não há atomicidade entre servidor e navegador, destruição física de cópias ou garantia se o processo morrer antes da limpeza. |
| Alteração de interlocutor ou do sentido do consentimento | O cliente compara participante, direção, bloqueio e impressão local. A sincronização MLS ignora canais sem consentimento, exceto encerramento. Testes de consentimento e canal cobrem as recusas. | Uma primeira associação falsa ainda exige conferência independente. O servidor pode omitir mensagens. |
| Substituição de identidade ou restauração | O monitor rejeita mudança de raiz com a mesma sessão aberta após referência anterior. Teste com troca de identidade, sessão reaberta e sequência crescente. | A referência deve sobreviver fora do domínio restaurado. Restaurar tudo em conjunto continua indistinguível no controle negativo. O monitor local não constitui testemunha independente. |
| Cliente antigo assinado ou manifesto incompatível | O iniciador confere versão e hashes dos lockfiles declarados. Aceita uma revisão completa opcional, rejeita divergência e declaração de árvore modificada nesse modo. Ensaio com chave efêmera e revisão limpa. | Exige obter impressão e revisão por canal confiável. O emissor declara a origem. A página web comum segue confiando na distribuição do JavaScript. |
| Correlação e abuso | O relay recusa Cookie e Authorization. A limpeza de cotas respeita o período de reposição. Um relógio simulado confirmou o limite diário após duas horas ociosas. | Contadores em memória por processo. Sem garantia contra abuso distribuído ou correlação temporal. |

## Evidência científica

Resultados brutos e extratos do TLC em `research/evidencias/experimental-5`. As medições de carga e observação antecederam o ajuste de expiração de cotas. Não medem seu efeito.

- **Interoperabilidade.** Bouncy Castle 1.87 e TypeScript trocaram mensagens MLS de controle 0x0001 nas épocas 1 e 2. O primeiro ensaio Java expirou. O prazo do executor passou de 30 para 120 segundos. A biblioteca não reconheceu 0xf00d e 0xf017. No v3, vetor congelado e envelope novo passaram nos dois sentidos, com recusa de caixa errada. Isso cobre o envelope, sem validar uma segunda máquina de estados v3.
- **Convergência.** O MLS atual autentica com Ed25519 e usa canal ordenado associado a contas. O v3 usa chaves por relação, assinaturas Ed25519 e ML-DSA-65 e caixas independentes com preenchimento de 8 ou 16 KiB. A entrega de commits por época requer concordância de ordem e credenciais que preservem a separação das relações. O controle clássico não valida essas condições. Mantivemos perfis separados, sem conversão ou fallback automático. Referências [RFC 9420](https://www.rfc-editor.org/rfc/rfc9420.html) e [proposta de suítes pós-quânticas](https://datatracker.ietf.org/doc/draft-ietf-mls-pq-ciphersuites/).
- **FS e PCS.** O acervo em `docs/evidencias.md` registra sigilo de mensagens já consumidas em MLS sob descarte efetivo. Na recuperação passiva MLS e v3 importa qual parte renova. Renovar apenas do outro lado foi insuficiente. O HPKE legado não oferece essas propriedades e o v3 não tem sigilo futuro por mensagem antes da renovação. A proteção de histórico local é separada. Nenhum ensaio novo de exposição de segredos foi executado. Sem prova de recuperação ativa ou com dispositivo sob controle persistente.
- **Modelos.** TLC 2.19, N=4, fila esgotada sem violação. Outbox percorreu 1.551 estados distintos para persistência antes da publicação, pendência única, geração e não reutilização. Continuity percorreu 7.010 para consistência, identidade e progresso limitado sob testemunha ideal. ProVerif histórico preservado, sem nova execução. O modelo v1 trata correspondência simples. O v3 pressupõe primitivas ideais e registra falha de autenticação sem conferência. Nenhum modelo prova o TypeScript completo ou resistência quântica.
- **Observador.** Cinco tamanhos de texto deram cinco tamanhos no legado e um no v3. Nenhuma linha de caixa v3 nomeou uma conta. A contagem de cinco mensagens continuou visível. Sem alegação de anonimato.
- **Carga local.** Node 24.14.1, Ryzen 7 5700G, 1.000 caixas, 10.000 objetos, 515 gravações diretas/s. Em 300 iterações, p95 de 6,34 ms para put e 5,35 ms para take. Sem extrapolação para rede pública.

## Validação e reprodução

Passaram 50 testes Node selecionados, lint, compilação TypeScript e build. A busca por padrões locais percorreu 204 arquivos e a checagem de links percorreu 23 documentos sem apontamentos. Cobertura percentual não medida. A execução excluiu exposure.test.ts. Os conjuntos de navegador e Node foram executados incrementalmente, com repetição dirigida após alterações.

O teste paralelo encontrou colisão de porta. Com portas por trabalhador ainda ocorreu um timeout de 60 segundos durante a falha simulada. O cliente agrupa pedidos de sincronização. O cenário passou no conjunto de 31 testes de navegador e nas duas repetições focadas, que tiveram orçamento total de 150 segundos por cenário MLS. O conjunto focado passou 8/8 e o iniciador passou 3/3 após o ajuste de proveniência. A causa de todos os atrasos não foi isolada.

No checkout Git, use Node 24, instalação pelos dois lockfiles conforme `docs/reproducao.md`, Chrome e Java 25. Comandos PowerShell para repetir os controles selecionados, com diretório novo para cada saída.

~~~powershell
npm.cmd run lint
npm.cmd run build
node --test --test-concurrency=2 (Get-ChildItem tests -Filter '*.test.ts' | Where-Object Name -ne 'exposure.test.ts' | ForEach-Object FullName)
node node_modules/@playwright/test/cli.js test --workers=1 --output ../browser-5
npm.cmd run secrets
node tests/links.mjs
npm.cmd run reproduce -- afb6406dbfdc1be83886f8e16a60d7b07ffba4eb
./research/interop/check.ps1 ../bc5
node research/interop/relation.ts ../bc5
node research/observer.ts ../observador5.json
node research/load.ts ../carga5.json
~~~

Para TLC, copie os arquivos .tla e .cfg de research/formal para uma pasta temporária e execute ali `java -cp <tla2tools.jar> tlc2.TLC -workers 1 Outbox` e o mesmo comando para Continuity. O build limpo reproduziu oito arquivos idênticos após nova tentativa de instalação. As duas consultas npm audit retornaram zero vulnerabilidades conhecidas.

**Parecer.** Código apto para divulgação experimental identificada e avaliação independente delimitada. Requer custódia real de chaves e testemunhas externas para sustentar alegações operacionais mais fortes. Sem recomendação de implantação pública ou comunicação sensível.
