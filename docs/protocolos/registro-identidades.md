# Registro de identidades

Cada conta tem uma árvore de Merkle com os eventos da própria identidade: cadastro, recuperação e revogação. Quem consulta confere que a chave recebida está na árvore e que a árvore só cresceu desde a última consulta.

```text
cadastro / recuperação / revogação → transação SQLite → evento da conta
consulta autenticada               → última folha + raiz + caminhos
cliente                            → confere identidade, inclusão e prefixo → cofre
duas pessoas                       → comparam versão e raiz por outro canal
```

## Construção

Árvore e provas seguem a [RFC 9162, seção 2](https://www.rfc-editor.org/rfc/rfc9162#section-2). A folha é a tupla JSON compacta `[versão, tipo, impressão ou nulo]`. A impressão liga nome, chave X-Wing e chave Ed25519. Gatilhos do banco recusam alterar ou apagar eventos, salvo durante a exclusão da conta. Quem administra o banco pode contornar os gatilhos.

`POST /identity` exige sessão e nome exato. Não há índice público, histórico aberto ou prova de ausência.

## O que isso resolve

| Situação | Resultado |
|---|---|
| Registro encurtado, reescrito ou com inclusão inválida | O cliente recusa a operação |
| Duas pessoas recebem histórias diferentes e comparam as raízes | A divergência aparece |
| Duas pessoas recebem histórias diferentes e **não** comparam | **Nada aparece.** Cada história é válida isoladamente |
| Primeira consulta já adulterada | Não detectada sem comparação externa |

A conferência manual das impressões continua obrigatória.

## Monitor externo

[monitor.ts](../../research/monitor.ts) lê o banco em um processo separado, reconstitui as árvores, compara com uma referência anterior e grava outra. Guarde o hash por um canal que o operador não controle.

```powershell
$p = node research/monitor.ts init demo.sqlite ana bia ponto1.json
node research/monitor.ts check demo.sqlite ana bia ponto2.json ponto1.json $p
```

No [teste](../../tests/monitor.test.ts), restaurar um banco antigo com referência nova falhou, como esperado. A mesma cópia com a referência também revertida **passou**.

Processo separado não significa administração independente. Registro, testemunha e monitor rodam hoje sob a mesma pessoa. Gossip autenticado e testemunhas com custódia própria dependem de terceiros e não foram implantados. Ver a [arquitetura Key Transparency](https://datatracker.ietf.org/doc/draft-ietf-keytrans-architecture/).

## Evidências

[Implementação](../../packages/transparency.ts) · [testes](../../tests/transparency.test.ts) · [medições](../medicoes.md#registro-de-identidades) · simulação de visões divergentes no Crypto Lab, em **Simulador**.
