# Distribuição verificável do cliente

Na experimental.5, o último argumento opcional de `node apps/client/main.ts <pasta> <impressão> [commit]` e de `node research/release.ts check <pasta> <impressão> [commit]` fixa também a revisão Git completa. Obtenha ambos os valores por canal independente. Com a revisão fixada, uma declaração de árvore modificada impede a inicialização. Sem ela, versões antigas assinadas pela mesma chave continuam admissíveis. A declaração de origem continua dependendo do emissor. Confira separadamente o build reproduzível.

## O problema

Num aplicativo web, o servidor que entrega o código pode entregar outro a qualquer momento. SRI não resolve, porque a página que traz os hashes vem da mesma origem.

## O que foi implementado

| Controle | Efeito | Evidência |
|---|---|---|
| Iniciador local `apps/client/main.ts` | Confere assinatura, chave fixada, manifesto e proveniência antes de abrir a porta. Serve os bytes conferidos em memória e repassa ao servidor apenas dados. | [client.spec.ts](../tests/client.spec.ts) |
| `SERVE_CLIENT=0` | O servidor deixa de entregar código | mesmo teste |
| Verificador `research/verify-client.mjs` | Sem dependências nem código do projeto. Baixa os arquivos de uma origem e compara com o manifesto assinado. | mesmo teste |
| Build reproduzível `npm run reproduce` | Reinstala pelos lockfiles em pasta limpa e compara os hashes com `dist` | [reprodução](reproducao.md#build-reproduzível) |
| Proveniência | Declaração in-toto com predicado SLSA 1 em envelope DSSE: commit, lockfiles, versão do Node | [release.ts](../research/release.ts) |
| Inventário CycloneDX | Duas árvores de dependências | Gerado por [sbom.mjs](../research/sbom.mjs) |
| Trusted Types, COEP, Origin-Agent-Cluster | Bloqueia HTML e scripts construídos em texto. Workers só pelos dois caminhos permitidos. | `should_refuse_when_script_is_injected_or_asset_changes` |
| Instalação | `ignore-scripts=true` no `.npmrc`, actions fixadas por SHA, `npm audit signatures` na CI | [.npmrc](../.npmrc) · [ci.yml](../.github/workflows/ci.yml) |

O Zod tentava compilar validadores com `Function`. A nova política revelou isso e a compilação foi desligada.

## Uso

```powershell
npm run build
node research/release.ts keygen C:\pasta-privada\entrelace.pem   # imprime a impressão da chave
node research/release.ts sign C:\versoes\atual C:\pasta-privada\entrelace.pem
$env:SERVE_CLIENT = "0"; npm start                                 # servidor de dados
node apps/client/main.ts C:\versoes\atual <impressão>            # cliente em 127.0.0.1:4174
node research/verify-client.mjs http://127.0.0.1:4174 C:\versoes\atual <impressão>
```

A impressão precisa chegar por um canal diferente do que entrega os arquivos.

## Alternativas avaliadas

| Alternativa | Situação |
|---|---|
| Iniciador local com chave fixada | Implementada. Independe de loja ou serviço. |
| Extensão que confere a página, como Code Verify | Não implementada. Exige publicação em loja e um terceiro que hospede os hashes. |
| Isolated Web Apps com pacotes assinados | Não implementada. Disponibilidade restrita no Chrome. |
| Sigstore com registro público | Não implementada. Exige identidade externa e publica metadados do emissor. |
| Aplicativo nativo assinado | Não implementada. Exige certificado de assinatura. |

## Limites

- Não existe versão oficial assinada. Os ensaios usaram chaves efêmeras, já descartadas, que demonstram o processo e **não** identificam um emissor. A chave permanente cabe a quem mantiver o projeto.
- A proveniência é declarada por quem assina, numa estação comum. Não há construtor isolado nem nível SLSA alegado.
- A reprodução ocorreu na mesma máquina e no mesmo sistema. Falta repetir em outro ambiente.
- O iniciador e o Node são a nova base de confiança. Quem alterar o iniciador no disco contorna a verificação.
- Não há defesa contra versão antiga assinada: o iniciador aceita a versão indicada. O número aparece no verificador.
- `npm audit` só cobre falhas já publicadas.
