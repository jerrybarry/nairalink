#!/usr/bin/env bash
# Builds the contract, deploys it to Stellar testnet, and runs one real
# invoice through it (create -> pay with a 20% savings split) so the
# transaction hashes can be checked on a block explorer.
# Writes app/lib/deployment.json and DEPLOYMENTS.md.
set -euo pipefail

NET=testnet
USDC_ASSET="USDC:GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5"

stellar contract build
WASM=$(ls target/wasm32v1-none/release/nairalink.wasm)

for k in deployer freelancer client savings; do
  stellar keys generate "$k" --network "$NET" --fund --overwrite >/dev/null 2>&1 \
    || stellar keys generate "$k" --network "$NET" --fund >/dev/null
done
DEPLOYER=$(stellar keys address deployer)
FREELANCER=$(stellar keys address freelancer)
CLIENT=$(stellar keys address client)
SAVINGS=$(stellar keys address savings)

last_hash() { grep -oE '[0-9a-f]{64}' "$1" | tail -1 || true; }

CONTRACT_ID=$(stellar contract deploy --wasm "$WASM" --source-account deployer --network "$NET" 2>deploy.log | tail -1)
DEPLOY_TX=$(last_hash deploy.log)
echo "Contract: $CONTRACT_ID"

XLM=$(stellar contract id asset --asset native --network "$NET")
USDC=$(stellar contract id asset --asset "$USDC_ASSET" --network "$NET")
# Make sure both asset contracts exist on testnet (no-op error if already deployed).
stellar contract asset deploy --asset native --source-account deployer --network "$NET" >/dev/null 2>&1 || true
stellar contract asset deploy --asset "$USDC_ASSET" --source-account deployer --network "$NET" >/dev/null 2>&1 || true

# Demo: freelancer invoices 100 XLM, 20% to savings; client pays.
INVOICE_ID=$(stellar contract invoke --id "$CONTRACT_ID" --source-account freelancer --network "$NET" -- \
  create_invoice --freelancer "$FREELANCER" --token "$XLM" --amount 1000000000 \
  --description "Demo: logo design, 3 concepts" --expires_at 0 \
  --savings_to "$SAVINGS" --savings_bps 2000 2>create.log | tail -1 | tr -d '"')
CREATE_TX=$(last_hash create.log)
echo "Invoice: $INVOICE_ID"

stellar contract invoke --id "$CONTRACT_ID" --source-account client --network "$NET" -- \
  pay --id "$INVOICE_ID" --payer "$CLIENT" 2>pay.log >pay.out
PAY_TX=$(last_hash pay.log)
STATUS=$(stellar contract invoke --id "$CONTRACT_ID" --source-account deployer --network "$NET" --send=no -- \
  get_invoice --id "$INVOICE_ID" 2>/dev/null | tail -1)

jq -n --arg c "$CONTRACT_ID" --arg r "$DEPLOYER" --arg x "$XLM" --arg u "$USDC" \
  --arg dt "$DEPLOY_TX" --arg ct "$CREATE_TX" --arg pt "$PAY_TX" --arg id "$INVOICE_ID" \
  --arg f "$FREELANCER" --arg cl "$CLIENT" --arg s "$SAVINGS" \
  '{network:"testnet", contractId:$c, readAccount:$r, tokens:{USDC:$u, XLM:$x},
    demo:{invoiceId:$id, freelancer:$f, client:$cl, savings:$s,
          deployTx:$dt, createTx:$ct, payTx:$pt}}' > app/lib/deployment.json

cat > DEPLOYMENTS.md <<MD
# Testnet deployment

Deployed by CI on $(date -u +"%Y-%m-%d %H:%M UTC").

| What | Value |
| --- | --- |
| Contract | [\`$CONTRACT_ID\`](https://stellar.expert/explorer/testnet/contract/$CONTRACT_ID) |
| Deploy tx | [\`$DEPLOY_TX\`](https://stellar.expert/explorer/testnet/tx/$DEPLOY_TX) |
| XLM asset contract | \`$XLM\` |
| USDC asset contract | \`$USDC\` |

## Live demo run

A freelancer created invoice #$INVOICE_ID for 100 XLM with 20% routed to a savings wallet, and a client paid it.

| Step | Transaction |
| --- | --- |
| create_invoice | [\`$CREATE_TX\`](https://stellar.expert/explorer/testnet/tx/$CREATE_TX) |
| pay | [\`$PAY_TX\`](https://stellar.expert/explorer/testnet/tx/$PAY_TX) |

Accounts: freelancer \`$FREELANCER\`, client \`$CLIENT\`, savings \`$SAVINGS\`.
On the pay transaction you can see two transfers: 80 XLM to the freelancer and 20 XLM to savings.

Invoice state after payment:

\`\`\`
$STATUS
\`\`\`
MD
cat DEPLOYMENTS.md
