# Dependências e licenças

O código próprio usa licença [MIT](../LICENSE). A fonte Manrope usa OFL-1.1. O build inclui `licenses.txt` e `font-license.txt` com os avisos.

## Aplicação

| Pacote | Versão | Licença | Uso |
|---|---|---|---|
| @hpke/core, @hpke/common | 1.10.1, 1.13.0 | MIT | HPKE |
| @hpke/hybridkem-x-wing | 0.7.1 | MIT | X-Wing |
| @hpke/ml-kem, mlkem | 0.3.1, 2.7.2 | MIT | ML-KEM-768 no laboratório |
| @noble/post-quantum | 0.8.1 | MIT | ML-DSA-65 no envelope v3 e interoperabilidade em teste |
| @noble/curves, @noble/hashes | 2.5.2, 2.5.1 | MIT | Dependências do pacote acima |
| ws | 8.23.4 | MIT | Aviso de novas mensagens |
| zod | 4.6.7 | MIT | Validação nas fronteiras |
| @fontsource-variable/manrope | 6.0.0 | OFL-1.1 | Tipografia |

## Árvore MLS

`apps/lab/mls` tem lockfile próprio: ts-mls 2.0.1, @hpke/hybridkem-x-wing 0.7.1, @noble/curves e @noble/hashes 2.5.1 e @noble/post-quantum 0.8.0, todos MIT. O ts-mls pede uma versão de Noble diferente da raiz. A separação evita rebaixar a raiz ou ignorar a validação de pares.

## Desenvolvimento e pesquisa

Biome (MIT ou Apache-2.0), esbuild (MIT), TypeScript e Playwright (Apache-2.0) não entram no build. Bouncy Castle 1.87 (MIT), ProVerif 2.05 e TLC 2.19 são obtidos à parte, com hash conferido, só para os ensaios de pesquisa.

As versões exatas de tudo, inclusive pacotes por plataforma, estão em [package-lock.json](../package-lock.json) e no [lockfile MLS](../apps/lab/mls/package-lock.json). `node research/sbom.mjs <pasta>` gera o inventário CycloneDX das duas árvores. Confira com `npm audit` e `npm audit signatures`.
