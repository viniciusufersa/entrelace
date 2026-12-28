# Contribuir

Prepare o ambiente pelo [README](README.md#executar) e use sempre dados fictícios.

## Fluxo

1. Uma mudança por vez, com motivo, riscos e testes.
2. Antes de enviar: `npm run format`, `npm run check`, `npm run secrets` e `node tests/links.mjs`.
3. Mudou dependência: revise o lockfile, a licença e o `npm audit`.
4. Mudou a interface: confira em 1440 e 375 px, claro e escuro, com teclado.
5. Commits em português, curtos e diretos.

## Código

- TypeScript estrito, módulos ESM, Biome e validação Zod em toda fronteira.
- Testes com nome `should_resultado_when_condição`, banco temporário e portas próprias.
- `packages/crypto.ts` não importa rede, DOM ou persistência.
- O worker do laboratório nunca recebe o cofre.
- `/relay` nunca recebe sessão.
- Chaves privadas, frase do cofre e mensagens abertas não são registradas nem transmitidas.

## Criptografia

Não aceitamos algoritmo, combinador, ratchet ou fallback próprio. O cliente não troca de perfil sozinho.

Mudar um formato exige nova versão, especificação, vetores, análise de compatibilidade e revisão. Para o envelope v3 isso inclui o [vetor congelado](tests/relay-vector.json), o [ensaio Java](research/interop/relation.ts) e o [modelo formal](research/formal/relation.pv).

Falhas de segurança seguem outro caminho: [SECURITY.md](SECURITY.md).
