# Medições

Resultados descritivos de um computador: Windows 10.0.26300 x64, Ryzen 7 5700G, 16 threads lógicas, Node 24.14.1 e Chrome 159. Não estimam outras máquinas, celulares ou redes. Para refazer, veja [reprodução](reproducao.md#medições).

Séries feitas em Node e em navegador são populações diferentes. Não as misture.

## Estabelecimento HPKE

Hipótese registrada antes da coleta: com a mesma AEAD e a mesma mensagem, X-Wing aumenta a mediana de estabelecimento frente a X25519 e acrescenta 32 bytes de encapsulamento frente a ML-KEM-768.

**Método.** HPKE Base, HKDF-SHA-256, AES-256-GCM, mensagem de 64 bytes. Três mecanismos em ordem rotativa, 15 aquecimentos e 100 medições de cada. Cada iteração gera um par novo, cria os contextos, cifra, abre e compara os bytes. Um segundo receptor recebe a mensagem com um bit trocado e precisa recusar, fora do intervalo medido. `performance.now` mede tempo de parede. Quantis por posto superior, sem retirar valores extremos.

| Mecanismo | Contextos P50, série 1 | Contextos P50, série 2 | P25–P75, série 2 | P95, série 2 |
|---|---:|---:|---:|---:|
| X25519 | 1,583 ms | 1,484 ms | 1,403–1,631 | 1,817 |
| ML-KEM-768 | 2,124 ms | 1,984 ms | 1,835–2,184 | 2,603 |
| X-Wing | 7,316 ms | 6,097 ms | 5,830–6,383 | 7,700 |

A série 2 intercala chamadas adicionais do KEM isolado. Os valores menores não demonstram otimização. Os tempos incluem derivação, promessas e agendamento, e por isso não medem o KEM puro.

| Mecanismo | Chave pública | Encapsulamento | Carga com tag | Soma no canal | Excesso sobre o texto |
|---|---:|---:|---:|---:|---:|
| X25519 | 32 B | 32 B | 80 B | 112 B | 48 B |
| ML-KEM-768 | 1.184 B | 1.088 B | 80 B | 1.168 B | 1.104 B |
| X-Wing | 1.216 B | 1.120 B | 80 B | 1.200 B | 1.136 B |

A soma exclui JSON, Base64, assinatura, cabeçalhos e a distribuição da chave pública.

**Leitura.** Na série 1 a mediana de X-Wing foi cerca de 4,6 vezes a de X25519. Na série 2, cerca de 4,1 vezes. Os dois resultados são compatíveis com a hipótese. O tamanho decorre do formato. O tempo inclui diferenças de implementação e não permite atribuir o fator à matemática dos mecanismos.

**Navegador.** No Chrome, 30 amostras após 5 aquecimentos deram medianas de 0,4, 1,0 e 2,5 ms. O relógio avançou em passos de cerca de 0,1 ms, e 18, 20 e 22 das 30 cifras individuais foram registradas como zero. Os zeros foram mantidos. A medição em lotes de oito existe por isso.

Dados: [série 1](../research/results/2026-12-26T19-45-45-163Z/samples.csv) · [série 2](../research/results/2026-12-26T21-52-44-270Z/samples.csv) · [Chrome](../research/results/2026-12-26T22-00-03-259Z/samples.csv). Cada pasta traz um `report.json` com o ambiente.

## Envelopes v1 e v3

120 amostras por célula, 15 aquecimentos, ordem alternada, sem rede, disco ou interface. [Dados](../research/evidencias/envelopes-v1-v3.json).

| Perfil | Texto | Bytes no transporte | Selar P50 · P95 | Abrir P50 · P95 |
|---|---:|---:|---:|---:|
| HPKE v1 | 32 B | 1.866 | 3,63 · 4,29 ms | 3,90 · 4,48 ms |
| Relação v3 | 32 B | 12.466 | 4,77 · 6,18 ms | 5,16 · 5,76 ms |
| HPKE v1 | 1.024 B | 3.190 | 3,53 · 3,95 ms | 3,79 · 4,36 ms |
| Relação v3 | 1.024 B | 12.466 | 4,52 · 5,78 ms | 4,93 · 5,62 ms |
| HPKE v1 | 4.096 B | 7.286 | 3,64 · 4,35 ms | 4,06 · 4,76 ms |
| Relação v3 | 4.096 B | 12.466 | 4,61 · 5,73 ms | 4,98 · 5,88 ms |

O v3 usa tamanho fixo por classe. Por isso o custo em bytes quase não depende do texto.

## Conversas completas

Node, seis medidas por cenário após um aquecimento, ordem rotativa. Mediana dos bytes totais por conversa. [Dados](../research/results/2026-12-26T22-11-19-504Z/).

| Conversa | HPKE v1 | MLS Ed25519 | MLS ML-DSA-65 |
|---|---:|---:|---:|
| 4 × 64 B | 7.640 | 12.712 | 55.320 |
| 24 × 64 B | 45.840 | 19.774 | 124.818 |
| 24 × 1.024 B | 76.560 | 39.862 | 147.850 |

| 24 × 64 B, medianas | HPKE v1 | MLS Ed25519 | MLS ML-DSA-65 |
|---|---:|---:|---:|
| Preparação | 7,78 ms | 45,41 ms | 58,57 ms |
| Primeira mensagem | 17,11 ms | 4,29 ms | 5,85 ms |
| Mensagens seguintes, média por conversa | 16,09 ms | 3,60 ms | 5,13 ms |
| Renovação | não existe | 39,08 ms | 46,89 ms |
| Estabelecimento transmitido | 0 B | 7.160 B | 28.988 B |
| Commit | não existe | 4.118 B | 12.432 B |

O MLS com Ed25519 compensa em conversas longas e perde nas curtas. HPKE conta JSON com Base64 e MLS conta formato binário, então a comparação é entre perfis completos, não entre algoritmos. Ficam fora rede, cofre e armazenamento durável.

No mensageiro, com JSON, distribuição autenticada de chaves e quatro mensagens de 64 B, uma conversa MLS somou de 22.368 a 22.404 B em [quatro](../research/evidencias/troca-mls-0.4-primeira.json) [execuções](../research/evidencias/troca-mls-0.4.json) [isoladas](../research/evidencias/troca-mls-0.4-integrada.json) [da interface](../research/evidencias/troca-mls-0.5.json). São observações individuais e não sustentam percentis. As séries do navegador estão em [0.3](../research/evidencias/sessoes-chrome-0.3.json) e [0.4](../research/evidencias/sessoes-chrome-0.4.json).

## Registro de identidades

Chrome, um aquecimento e cinco amostras por tamanho. [Dados](../research/evidencias/registro-identidades.json).

| Versões, anterior → atual | Gerar | Verificar | Inclusão | Consistência |
|---|---:|---:|---:|---:|
| 1 → 4 | 0,1 ms | 0,2 ms | 95 B | 95 B |
| 7 → 16 | 0,4 ms | 0,2 ms | 189 B | 236 B |
| 15 → 32 | 0,7 ms | 0,2 ms | 236 B | 283 B |

A árvore é reconstruída a cada consulta, e o tempo de geração cresce com o histórico.

## Carga local

1.000 caixas com 10 mil pacotes e 300 pedidos de um cliente em loopback. Gravar levou 2,9 ms e ler 2,5 ms na mediana, com P95 de 4,3 e 3,8 ms. [Dados](../research/evidencias/carga-local.json). Não simula concorrência nem rede.

## O que estes números não permitem

- Concluir que um algoritmo é mais seguro ou superior a outro.
- Estimar celulares, redes reais, consumo de energia ou muitos usuários.
- Afirmar significância. Não houve controle de temperatura, frequência, coleta de lixo ou processos concorrentes.
