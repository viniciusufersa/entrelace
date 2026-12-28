#!/bin/sh
# Uso: relation.sh <proverif> <relation.pv>. Executa o modelo e seus controles.
set -eu
compare='in(compared, =pb);'
run() {
  sed -e "s/^  COMPARA$/  $3/" -e "s/VARIANTE )/$2 )/" "$model" > "/tmp/$1.pv"
  echo "== $1"
  timeout 240 "$tool" "/tmp/$1.pv" | grep '^RESULT' || echo "sem resultado"
}
tool=$1
model=$2
run base "" "$compare"
run ed25519-exposta "| out(net, (ea, eb))" "$compare"
run mldsa-exposta "| out(net, (qa, qb))" "$compare"
run assinaturas-expostas "| out(net, (ea, eb, qa, qb))" "$compare"
run kem-exposto-depois "| (phase 1; out(net, (ka, kb)))" "$compare"
run sem-comparacao "" ""
