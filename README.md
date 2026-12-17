# NairaLink

**Get paid in dollars. See it in Naira.**

NairaLink gives freelancers in Nigeria a payment link for every job. The client opens the link, pays in USDC (or XLM) on Stellar, and the money lands in the freelancer's own wallet a few seconds later. The page shows what the invoice is worth in Naira today, so both sides know what is being paid.

Built for **Stellar Hacks: Full Orbit** (DoraHacks, December 2026). Everything in this repository was written during the hackathon.

- **Live app (testnet):** https://jerrybarry.github.io/nairalink/
- **Contract and demo transactions:** see [DEPLOYMENTS.md](DEPLOYMENTS.md)

## Who it is for

Nigeria has one of the largest freelance workforces in Africa: designers, developers, writers and VAs working for clients abroad. Getting paid is the hard part. International wires are slow and expensive, card platforms take a large cut, and dollars often arrive converted at a rate the freelancer did not choose. Many freelancers already settle in USDC informally over WhatsApp, by pasting wallet addresses back and forth, with no record of what each payment was for.

NairaLink turns that into a proper invoice:

1. The freelancer describes the job, sets an amount in USDC or XLM, and optionally a due date.
2. They get a link to share on WhatsApp or by email.
3. The client opens the link, connects a Stellar wallet and pays. The contract checks the amount, the due date and that the invoice is still open, then moves the funds.
4. Both sides can see the paid invoice, with the payer and time, on-chain.

## What makes it different

- **The contract never holds money.** `pay` transfers straight from the client to the freelancer in the same transaction. There is no escrow to drain and no balance to withdraw.
- **"Save first" split.** A freelancer can route a share of every payment (up to 50%) to a second wallet. Part of each payment is put aside in dollars before any of it is converted to Naira. The split is enforced by the contract, and the two parts always add up to the invoice amount exactly (rounding favours the freelancer).
- **Naira context.** Every amount is shown with its indicative Naira value, so a client abroad and a freelancer in Lagos read the same number.
- **One link, built for how people share.** Copy, WhatsApp and email share buttons.

## How it works

```
contracts/nairalink   Soroban smart contract (Rust)
app/                  Next.js web app (static export, Freighter/Varial wallet)
scripts/              Testnet deploy + demo script used by CI
.github/workflows     CI: tests, testnet deploy, GitHub Pages
```

### Contract

| Function | Who signs | What it does |
| --- | --- | --- |
| `create_invoice(freelancer, token, amount, description, expires_at, savings_to, savings_bps)` | freelancer | Stores an open invoice, returns its id |
| `pay(id, payer)` | payer | Checks it is open and not expired, transfers the amount (split if set), marks it paid |
| `cancel(id)` | freelancer | Cancels an open invoice |
| `get_invoice(id)` | anyone | Reads one invoice |
| `list_invoices(freelancer, limit)` | anyone | A freelancer's invoices, newest first |
| `invoice_count()` | anyone | Total invoices created |

`token` is any Stellar Asset Contract, so the same contract works for USDC, XLM, EURC or any other Stellar asset. Errors are typed (`InvalidAmount`, `InvalidSplit`, `NotOpen`, `Expired`, `SelfPayment`, ...) and the app turns them into plain messages. Invoice entries have their storage TTL extended to about 30 days on every write.

Tests (`contracts/nairalink/src/test.rs`) cover the happy path, the savings split and its rounding, double payment, expiry, cancellation, input validation, listing order and auth.

### Web app

A static Next.js app that talks to Stellar RPC directly from the browser. Reads are simulated against the contract, writes are signed in the user's Freighter (Varial) wallet. Naira rates come from CoinGecko and are labelled as indicative.

## How to run

### Contract tests

```bash
cargo test
```

### Deploy your own copy to testnet

Needs Rust with the `wasm32v1-none` target and the [Stellar CLI](https://developers.stellar.org/docs/tools/cli).

```bash
rustup target add wasm32v1-none
./scripts/deploy-testnet.sh
```

The script builds the contract, creates and funds testnet accounts with Friendbot, deploys, runs one real invoice through it, and writes the contract ID to `app/lib/deployment.json`.

### Web app

```bash
cd app
npm install
npm run dev        # http://localhost:3000
```

No environment variables or secrets are needed. To try a payment, install the Freighter (Varial) extension, switch it to **Testnet**, and fund the account with Friendbot. XLM works straight away; for USDC, get test USDC from [faucet.circle.com](https://faucet.circle.com) (the wallet needs a USDC trustline).

## Status and honest limits

- Runs on **testnet** only. No real money.
- Naira values are indicative only. NairaLink does not convert to Naira or move money to Nigerian bank accounts; that would be done with an anchor or exchange of the user's choice.
- One payment per invoice (no partial payments yet).
- Wallet support is Freighter/Varial only for now.

## License

MIT
