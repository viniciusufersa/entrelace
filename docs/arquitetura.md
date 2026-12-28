# Arquitetura

```text
           Navegador                                    Servidor local
┌──────────────────────────────┐            ┌──────────────────────────────┐
│ interface (apps/web)         │   POST     │ contas, relações, canal MLS  │
│   ├─ contas, consentimento   │ ─────────→ │   (com sessão)               │
│   ├─ MLS (apps/lab/mls)      │   WS sync  │                              │
│   └─ relações independentes  │ ←───────── │ caixas /relay                │
│ cofre cifrado (IndexedDB)    │            │   (sem conta, sem sessão)    │
└──────────────▲───────────────┘            └──────────────┬───────────────┘
               │ arquivos conferidos                   SQLite · pepper
┌──────────────┴───────────────┐
│ iniciador (apps/client)      │ ← versão assinada + impressão fixada
└──────────────────────────────┘
Crypto Lab → worker → chaves descartáveis → JSON / CSV
```

## Componentes

O worker do laboratório nunca recebe o cofre. `packages/crypto.ts` não importa rede, DOM ou persistência. O adaptador MLS em `apps/lab/mls` é compartilhado com o mensageiro e recebe apenas o estado do dispositivo atual.

| Parte | Responsabilidade |
|---|---|
| `packages/crypto.ts` | Envelope v1, impressões, assinaturas. Sem rede, DOM ou persistência |
| `packages/relay.ts` · `relation.ts` | Envelope v3 e ciclo das relações independentes |
| `packages/consent.ts` · `recovery.ts` | Consentimento assinado e continuidade após recuperação |
| `packages/transparency.ts` | Registro Merkle de identidades por conta |
| `packages/vault.ts` | Cofre local: PBKDF2-SHA-256 com 600 mil iterações e AES-256-GCM |
| `packages/schema.ts` | Contratos Zod nas fronteiras |
| `apps/server` | Autorização, fila, canal MLS, caixas, limites, denúncias. Escuta só em 127.0.0.1 |
| `apps/client` | Confere a versão assinada, serve o cliente e repassa dados |
| `apps/web` | Interface com `textContent`, sem HTML dinâmico. `ui` tem os controles, `drawing` os desenhos e `views` as telas. As duas primeiras não alcançam rede, chaves nem armazenamento, o que é conferido em `tests/boundaries.test.ts` |
| `apps/catalog` | Catálogo local dos componentes, fora do pacote distribuído |
| `apps/lab` | Medições e sessões sintéticas em worker, sem acesso ao cofre |
| `research` | Bancadas, modelos formais, interoperabilidade, assinatura de versões. `results` guarda séries, `evidencias` guarda saídas de ensaios |

## Dois tipos de conversa

**Por conta.** Identificador de acesso, senha, perfil pseudônimo, convite ou descoberta optativa, consentimento assinado. Perfil HPKE v1 ou MLS. O servidor conhece o par. Detalhes em [contas](protocolos/contas.md) e [sessões MLS](protocolos/sessoes-mls.md).

**Relação independente.** Chaves, caixa e pseudônimo próprios para cada contato. Perfil v3. O servidor guarda caixas sem conta. Detalhes em [relações](protocolos/relacoes-independentes.md) e [envelope v3](protocolos/envelope-v3.md).

A interface identifica o perfil em uso e nunca troca de um para outro sozinha.

## Estados e persistência

1. O cofre regrava o estado inteiro com IV novo. A revisão anterior é comparada na mesma transação, o que recusa gravações de abas desatualizadas.
2. Envio: grava a saída no cofre, transmite, confirma. Recepção: valida, grava, confirma ao servidor.
3. Sessões do servidor vivem em memória, só como digest do token, com 30 minutos sem pedidos e máximo de 8 horas. A página sincroniza sozinha, então quem mede a falta de uso é ela, com prazo ajustável e padrão de 30 minutos.
4. Prazos do servidor estão no [inventário de dados](protocolos/contas.md#inventário-de-dados) e em [caixas](protocolos/envelope-v3.md#caixas). SQLite, WAL e backups podem conter resíduos.
5. A atualização de dados da 0.7 foi [ensaiada antes da publicação](reproducao.md#o-que-não-dá-para-repetir-daqui).

## Envelope v1

Primitivas e composição HPKE Base são de hpke-js. O formato de transporte e a assinatura de aplicação são específicos deste demonstrador. Não existe certificação ou análise formal do conjunto. Clientes sem versão 1 falham sem fallback.

- Binários em Base64 padrão com padding. Texto em UTF-8. As tuplas abaixo são arrays JSON compactos, na ordem indicada. Impressão = SHA-256 de ["entrelace/1/device", nome, chave pública X-Wing, chave pública Ed25519].
- Cada mensagem cria contexto HPKE novo com X-Wing, HKDF-SHA-256, AES-256-GCM e info literal entrelace/1/hpke-xwing-sha256-aes256gcm. Uma única operação seal por contexto. Nonce e separação interna ficam com a implementação RFC 9180.
- AAD = [1, id UUIDv4, from, to, sender, recipient]. Os dois últimos são impressões em Base64. body contém ciphertext e tag. enc é o encapsulamento. sig é a assinatura Ed25519 sobre ["entrelace/1/sign", Base64(AAD), enc, body]. O servidor e o cliente verificam a assinatura. O receptor confere também destino e identidade antes da abertura. Não há sigilo do remetente ou negabilidade.
- A chave de mensagem muda em cada envio. A chave receptora fica estática. Não há pré-chaves, ratchet, forward secrecy ou segurança pós-compromisso. A troca futura de suíte exige versão explícita e revisão independente.

## Distribuição

O servidor pode entregar o cliente (modo de demonstração) ou apenas dados (`SERVE_CLIENT=0`). No segundo caso o [iniciador](distribuicao.md) confere a versão assinada antes de abrir a porta.

## Limites da arquitetura

- Um processo Node e um SQLite. Sem TLS, réplica ou alta disponibilidade.
- Uma sessão e um dispositivo por conta.
- As duas identidades, de acesso e de relação, dividem o mesmo cofre. Quem abre o cofre vê tudo.
- `node:sqlite` ainda emite aviso de módulo experimental no Node 24.
