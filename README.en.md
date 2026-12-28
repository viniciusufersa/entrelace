# Entrelace

[Português](README.md)

An experimental messenger that works without a real name, phone number or email, with an open lab for measuring the cryptography it uses.

![Entrelace home page](docs/imagens/inicio.png)

> **A study project. Do not use it for sensitive communication.** The code, protocols and models have not been independently audited. It runs only on the local machine, with fictitious data.

The interface and detailed documentation are in Brazilian Portuguese.

## Why it exists

Messengers usually ask for a phone number and for trust in promises that are hard to check. Entrelace looks at three questions: how much identity can be left out, how much the server needs to know, and what it costs to protect messages with a classical and a post-quantum method at once. Each answer comes with the evidence behind it and with what has not been shown yet.

## What it does

- **Accounts without civil data.** The access identifier is generated. Pseudonym and username are optional.
- **Conversations by consent.** Single-use invitation, signed acceptance and fingerprint comparison.
- **Independent relationships.** Separate keys, address and pseudonym for each contact.
- **Encrypted local vault.** Keys and history stay in the browser, under a passphrase that never leaves it.
- **Inspector.** Shows what protected each message and what has not been demonstrated.
- **Demonstrations.** Architecture layers, a message journey with real encryption, and what the server sees under each profile.
- **Crypto Lab.** Measurements, concepts, step-by-step protocols, failure simulation and evidence, no account needed.

| Conversation | Crypto Lab |
|---|---|
| ![Encrypted conversation between two pseudonyms](docs/imagens/conversa.png) | ![Measured times for three mechanisms in the Crypto Lab](docs/imagens/laboratorio.png) |

## Run

Requires Node.js 24.14.1 and a current Google Chrome.

```sh
npm ci --ignore-scripts
npm run lab:install
npm run dev
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173), using that exact IP, and stop with Ctrl+C.

To see a conversation, open two Chrome profiles, create an account in each, issue an invitation in the first and use the code in the second. Changing the port changes the origin and hides the vault created under the previous one.

## Protection profiles

| | HPKE v1 | MLS | Relationship v3 |
|---|---|---|---|
| Use | Account conversation | Account conversation, optional | Independent relationship |
| Classical and post-quantum secrecy | Yes | Yes | Yes |
| Post-quantum signature | No | No | Yes, alongside the classical one |
| A read message stays protected if state leaks later | No | Yes, in a trial | Only after renewal |
| The server knows the pair | Yes | Yes | Not from stored data |

The conditions for each row are in the [evidence matrix](docs/evidencias.md). The operator still sees network address and timing in every profile.

## Results

On a Ryzen 7 5700G with Node 24.14.1, median of 100 samples:

| Mechanism | Context setup | Encapsulation |
|---|---:|---:|
| X25519 | 1.484 ms | 32 B |
| ML-KEM-768 | 1.984 ms | 1,088 B |
| X-Wing, both combined | 6.097 ms | 1,120 B |

These numbers describe one computer. See the [method and other series](docs/medicoes.md).

## Architecture

![Five Entrelace layers in perspective, with the Core layer highlighted](docs/imagens/camadas.png)

The browser encrypts, signs and keeps the keys. The server authorizes and delivers envelopes it cannot open. The lab runs in a separate worker with no access to the vault.

| Folder | Contents |
|---|---|
| `apps/web` | Interface |
| `apps/catalog` | Local component catalog, run with `npm run catalog` |
| `apps/server` | Accounts, queue and mailboxes |
| `apps/client` | Launcher that verifies the signed client |
| `apps/lab` | Measurements and MLS sessions |
| `packages` | Cryptography, formats and validation |
| `research` | Benchmarks, formal models, interoperability and data |
| `tests` | Node and browser tests, with vectors |

TypeScript, Node.js, SQLite, Web Crypto, [hpke-js](https://github.com/dajiaji/hpke-js), [noble](https://github.com/paulmillr/noble-post-quantum) and [ts-mls](https://github.com/LukaJCB/ts-mls). No interface framework.

## Test and reproduce

```sh
npm run check
npm run reproduce
```

The first runs lint, types, build and tests. The second rebuilds the commit in a clean folder and compares the files. Benchmarks, models and interoperability are in the [reproduction guide](docs/reproducao.md).

## Limits

- HPKE v1 and v3 do not protect earlier messages if the key leaks.
- Recovery against an active attacker has not been demonstrated.
- Accounts and MLS use classical signatures. Hybrid MLS has no second implementation.
- Identity references run under the same person who operates the server.
- Whoever serves the web client can serve different code. The [launcher](docs/distribuicao.md) reduces this for those who use it.
- No legal assessment, user testing or physical phone testing.

More in the [threat model](docs/seguranca.md) and the [research summary](docs/pesquisa.md#limitações).

## Documentation

- **Understand:** [research](docs/pesquisa.md), [architecture](docs/arquitetura.md), [threat model](docs/seguranca.md)
- **Protocols:** [accounts](docs/protocolos/contas.md), [MLS](docs/protocolos/sessoes-mls.md), [v3 envelope](docs/protocolos/envelope-v3.md), [relationships](docs/protocolos/relacoes-independentes.md), [identity log](docs/protocolos/registro-identidades.md)
- **Verify:** [evidence](docs/evidencias.md), [measurements](docs/medicoes.md), [reproduction](docs/reproducao.md), [audit guide](docs/auditoria.md)
- **Operate:** [local operation](docs/operacao.md), [distribution](docs/distribuicao.md), [legal obligations](docs/obrigacoes.md)
- **Decide:** [evaluated alternatives and next steps](docs/decisoes.md)
- **Participate:** [contributing](CONTRIBUTING.md), [security](SECURITY.md), [changelog](CHANGELOG.md), [licenses](docs/dependencias.md)

## License

[MIT](LICENSE). Manrope font under OFL-1.1. Provisional name and branding. Not affiliated with the projects mentioned.
