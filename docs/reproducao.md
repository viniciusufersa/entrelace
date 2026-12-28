# Reprodução

Tudo aqui parte de uma cópia limpa do repositório e usa dados sintéticos. Comandos em PowerShell. Em Linux e macOS, troque `npm.cmd` por `npm`.

## Ambiente

| Item | Versão usada |
|---|---|
| Node.js | 24.14.1 |
| npm | 11.11 |
| Navegador | Google Chrome atual |
| Só para interoperabilidade | JDK 25 |
| Só para ProVerif | Docker |
| Só para TLC | Java e [TLC 1.7.4](https://github.com/tlaplus/tlaplus/releases/tag/v1.7.4) |

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run lab:install
```

## Verificação completa

```powershell
npm.cmd run check
npm.cmd run secrets
npm.cmd audit
npm.cmd audit --prefix apps/lab/mls
node tests/links.mjs
```

`check` executa lint, tipos, build, testes Node e testes no Chrome. As portas entre 4287 e 4359 precisam estar livres.

## Build reproduzível

```powershell
npm.cmd run build
npm.cmd run reproduce
```

O segundo comando reconstrói o commit atual em pasta temporária, a partir dos lockfiles, e compara os hashes com `dist`. Exige Git e nenhuma alteração pendente que afete o build. Até aqui foi repetido apenas em um computador.

## Medições

| Série | Comando | Saída |
|---|---|---|
| Estabelecimento HPKE | `npm.cmd run bench` | Pasta nova em `research/results` |
| Conversas HPKE e MLS | `npm.cmd run sessions` | Pasta nova em `research/results` |
| Envelopes v1 e v3 | `node research/relation.ts saida.json` | Arquivo indicado |
| Visão do operador | `node research/observer.ts saida.json` | Arquivo indicado |
| Carga local | `node research/load.ts saida.json` | Arquivo indicado |
| No navegador | Crypto Lab, **Medições** | JSON e CSV pelos botões |

Feche outros programas, não troque de aba durante a medição e repita em dias diferentes. Compare com [medições](medicoes.md). Espere valores diferentes em outro computador e a mesma ordem de grandeza nos tamanhos.

## Exposição de estado

```powershell
node --test tests/exposure.test.ts
```

## Interoperabilidade com Java

Baixa quatro arquivos do Bouncy Castle 1.87 e confere os hashes antes de usar.

```powershell
$bc = Join-Path $env:TEMP 'entrelace-bc187'
./research/interop/check.ps1 $bc
node research/interop/relation.ts $bc
```

## Modelos ProVerif

```powershell
$sha = '4871f53c32ab4a04669a060c4886ba5d9080496963fb980a9a62d2c429ceabc4'
$tar = Join-Path $env:TEMP "proverif-$sha.tar.gz"
Invoke-WebRequest "https://opam.ocaml.org/cache/sha256/48/$sha" -OutFile $tar
if ((Get-FileHash $tar).Hash -ne $sha) { throw "Hash divergente" }
$formal = (Resolve-Path research/formal).Path
docker run --rm --mount "type=bind,source=$tar,target=/pv.tar.gz,readonly" --mount "type=bind,source=$formal,target=/formal,readonly" debian:bookworm-slim@sha256:8fc23199a66929a35c183c2592c022cd5a99f07fd512fc0e1b9cee4b7329fe2c sh -ec 'apt-get update -qq && apt-get install -y --no-install-recommends ocaml-nox gcc libc6-dev >/tmp/install; cd /tmp; tar xzf /pv.tar.gz; cd proverif2.05; ./build -nointeract >/tmp/build; ./proverif /formal/envelope.pv; sh /formal/relation.sh ./proverif /formal/relation.pv'
```

Compare com [proverif-v1.txt](../research/evidencias/proverif-v1.txt) e [proverif-v3.txt](../research/evidencias/proverif-v3.txt). Os cenários `assinaturas-expostas`, `kem-exposto-depois` e `sem-comparacao` precisam mostrar falhas.

## Modelos TLA+

Com o caminho do JAR oficial em `TLA_JAR`, dentro de `research/formal`:

```powershell
Get-FileHash $env:TLA_JAR -Algorithm SHA256
java -cp $env:TLA_JAR tlc2.TLC -workers 1 -seed 42 Outbox
java -cp $env:TLA_JAR tlc2.TLC -workers 1 -seed 42 Continuity
```

Hash esperado: `936a262061c914694dfd669a543be24573c45d5aa0ff20a8b96b23d01e050e88`.

## Cliente assinado

Roteiro em [distribuição](distribuicao.md#uso), com uma chave gerada por você.

## De onde vem cada evidência

| Arquivo em `research` | Como gerar outro |
|---|---|
| `results/*/report.json`, `samples.csv` | `npm.cmd run bench`, ou Crypto Lab em **Primitivas e HPKE** para a série do Chrome |
| `results/*/session-*` | `npm.cmd run sessions` |
| `evidencias/envelopes-v1-v3.json` | `node research/relation.ts` |
| `evidencias/observador.json` | `node research/observer.ts` |
| `evidencias/carga-local.json` | `node research/load.ts` |
| `evidencias/sessoes-chrome-*.json` | Crypto Lab, **Conversas e MLS**, botão JSON |
| `evidencias/registro-identidades.json` | Crypto Lab, **Transparência de identidades** |
| `evidencias/troca-mls-*.json` | `npm.cmd run e2e`, que grava `exchange.json` em `test-results` |
| `evidencias/retencao-mls.json` | As contagens são conferidas por `tests/sessions.test.ts` |
| `evidencias/interop-java-*.jsonl` | Ensaios Java acima |
| `evidencias/proverif-*.txt` | Modelos ProVerif acima |
| `formal/Outbox.txt`, `formal/Continuity.txt` | Modelos TLA+ acima |

## O que não dá para repetir daqui

- As séries marcadas 0.3, 0.4 e 0.5 vieram de versões anteriores a este repositório. Os comandos geram o equivalente na versão atual.
- A atualização de dados da 0.7 foi ensaiada antes da publicação, com clientes reais daquela versão, e passou. O ensaio dependia do código da 0.7, que não faz parte deste repositório.

## O que relatar

Sistema, processador, versões de Node e navegador, commit, comando, saída completa e falhas. Resultados que contrariam este repositório interessam tanto quanto os que confirmam.
