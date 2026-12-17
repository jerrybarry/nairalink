import {
  Address,
  BASE_FEE,
  Contract,
  Networks,
  TransactionBuilder,
  nativeToScVal,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import {
  getAddress,
  isConnected,
  requestAccess,
  signTransaction,
} from "@stellar/freighter-api";
import deployment from "./deployment.json";

export const RPC_URL = "https://soroban-testnet.stellar.org";
export const NETWORK_PASSPHRASE = Networks.TESTNET;
export const CONTRACT_ID: string = deployment.contractId;
export const TOKENS: Record<TokenSymbol, string> = deployment.tokens as Record<
  TokenSymbol,
  string
>;
export const DECIMALS = 7;

export type TokenSymbol = "USDC" | "XLM";
export type Status = "Open" | "Paid" | "Cancelled";

export interface Invoice {
  id: number;
  freelancer: string;
  token: string;
  amount: bigint;
  description: string;
  expiresAt: number;
  savingsTo: string | null;
  savingsBps: number;
  status: Status;
  createdAt: number;
  payer: string | null;
  paidAt: number;
}

const server = new rpc.Server(RPC_URL);

export function isConfigured(): boolean {
  return CONTRACT_ID.length > 0;
}

export function tokenSymbol(tokenId: string): TokenSymbol | "?" {
  const hit = (Object.keys(TOKENS) as TokenSymbol[]).find(
    (k) => TOKENS[k] === tokenId,
  );
  return hit ?? "?";
}

/** "12.5" -> 125000000n (7 decimals). Throws on bad input. */
export function toUnits(value: string): bigint {
  const clean = value.trim();
  if (!/^\d+(\.\d{1,7})?$/.test(clean)) throw new Error("Enter a valid amount");
  const [whole, frac = ""] = clean.split(".");
  return BigInt(whole) * 10n ** 7n + BigInt(frac.padEnd(DECIMALS, "0"));
}

export function fromUnits(units: bigint): number {
  return Number(units) / 10 ** DECIMALS;
}

export function shortAddr(a: string): string {
  return a.length > 12 ? `${a.slice(0, 5)}…${a.slice(-4)}` : a;
}

export function explorerTx(hash: string): string {
  return `https://stellar.expert/explorer/testnet/tx/${hash}`;
}

export function explorerContract(): string {
  return `https://stellar.expert/explorer/testnet/contract/${CONTRACT_ID}`;
}

// ---------- wallet ----------

export async function connectWallet(): Promise<string> {
  const conn = await isConnected();
  if (!conn.isConnected) {
    throw new Error(
      "No Stellar wallet found. Install the Freighter (Varial) browser extension and switch it to Testnet.",
    );
  }
  const res = await requestAccess();
  if (res.error) throw new Error(res.error.message || "Wallet access was refused");
  return res.address;
}

export async function currentAddress(): Promise<string | null> {
  try {
    const conn = await isConnected();
    if (!conn.isConnected) return null;
    const res = await getAddress();
    return res.address || null;
  } catch {
    return null;
  }
}

// ---------- contract calls ----------

function addr(a: string): xdr.ScVal {
  return new Address(a).toScVal();
}

function optAddr(a: string | null): xdr.ScVal {
  return a ? addr(a) : xdr.ScVal.scvVoid();
}

/** Read-only call: simulate and decode the return value. */
async function read<T>(method: string, args: xdr.ScVal[]): Promise<T> {
  const source = await server.getAccount(deployment.readAccount);
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(new Contract(CONTRACT_ID).call(method, ...args))
    .setTimeout(30)
    .build();
  const sim = await server.simulateTransaction(tx);
  if (rpc.Api.isSimulationError(sim)) throw new Error(friendlyError(sim.error));
  if (!sim.result) throw new Error("No result from the network");
  return scValToNative(sim.result.retval) as T;
}

/** Signed call: simulate, sign in the wallet, submit, wait for the result. */
async function write(
  method: string,
  args: xdr.ScVal[],
  signer: string,
): Promise<{ hash: string; value: unknown }> {
  const source = await server.getAccount(signer);
  const tx = new TransactionBuilder(source, {
    fee: BASE_FEE,
    networkPassphrase: NETWORK_PASSPHRASE,
  })
    .addOperation(new Contract(CONTRACT_ID).call(method, ...args))
    .setTimeout(120)
    .build();

  let prepared;
  try {
    prepared = await server.prepareTransaction(tx);
  } catch (e) {
    throw new Error(friendlyError(String(e)));
  }

  const signed = await signTransaction(prepared.toXDR(), {
    networkPassphrase: NETWORK_PASSPHRASE,
    address: signer,
  });
  if (signed.error) throw new Error(signed.error.message || "Signing was cancelled");

  const sent = await server.sendTransaction(
    TransactionBuilder.fromXDR(signed.signedTxXdr, NETWORK_PASSPHRASE),
  );
  if (sent.status === "ERROR") throw new Error("The network rejected the transaction");

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1500));
    const got = await server.getTransaction(sent.hash);
    if (got.status === rpc.Api.GetTransactionStatus.SUCCESS) {
      return {
        hash: sent.hash,
        value: got.returnValue ? scValToNative(got.returnValue) : undefined,
      };
    }
    if (got.status === rpc.Api.GetTransactionStatus.FAILED) {
      throw new Error("The transaction failed on-chain");
    }
  }
  throw new Error("Timed out waiting for confirmation. Check the explorer.");
}

const CONTRACT_ERRORS: Record<number, string> = {
  1: "Amount must be more than zero",
  2: "Savings share must be between 0.01% and 50%, to a different address",
  3: "Description is too long (280 characters max)",
  4: "Invoice not found",
  5: "This invoice is no longer open",
  6: "This invoice has expired",
  7: "You can't pay your own invoice",
};

function friendlyError(raw: string): string {
  const m = raw.match(/Error\(Contract, #(\d+)\)/);
  if (m && CONTRACT_ERRORS[Number(m[1])]) return CONTRACT_ERRORS[Number(m[1])];
  if (/balance|insufficient|resulting balance/i.test(raw))
    return "Not enough balance in this wallet to pay";
  if (/trustline/i.test(raw)) return "This wallet has no trustline for that token";
  return raw.length > 200 ? raw.slice(0, 200) + "…" : raw;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
function decodeInvoice(raw: any): Invoice {
  return {
    id: Number(raw.id),
    freelancer: raw.freelancer,
    token: raw.token,
    amount: BigInt(raw.amount),
    description: raw.description,
    expiresAt: Number(raw.expires_at),
    savingsTo: raw.savings_to ?? null,
    savingsBps: Number(raw.savings_bps),
    status: (Array.isArray(raw.status) ? raw.status[0] : raw.status) as Status,
    createdAt: Number(raw.created_at),
    payer: raw.payer ?? null,
    paidAt: Number(raw.paid_at),
  };
}

export async function getInvoice(id: number): Promise<Invoice> {
  const raw = await read("get_invoice", [nativeToScVal(BigInt(id), { type: "u64" })]);
  return decodeInvoice(raw);
}

export async function listInvoices(freelancer: string): Promise<Invoice[]> {
  const raw = await read<unknown[]>("list_invoices", [
    addr(freelancer),
    nativeToScVal(50, { type: "u32" }),
  ]);
  return raw.map(decodeInvoice);
}

export async function createInvoice(p: {
  freelancer: string;
  token: string;
  amount: bigint;
  description: string;
  expiresAt: number;
  savingsTo: string | null;
  savingsBps: number;
}): Promise<{ id: number; hash: string }> {
  const res = await write(
    "create_invoice",
    [
      addr(p.freelancer),
      addr(p.token),
      nativeToScVal(p.amount, { type: "i128" }),
      nativeToScVal(p.description, { type: "string" }),
      nativeToScVal(BigInt(p.expiresAt), { type: "u64" }),
      optAddr(p.savingsTo),
      nativeToScVal(p.savingsTo ? p.savingsBps : 0, { type: "u32" }),
    ],
    p.freelancer,
  );
  return { id: Number(res.value), hash: res.hash };
}

export async function payInvoice(id: number, payer: string): Promise<string> {
  const res = await write(
    "pay",
    [nativeToScVal(BigInt(id), { type: "u64" }), addr(payer)],
    payer,
  );
  return res.hash;
}

export async function cancelInvoice(id: number, freelancer: string): Promise<string> {
  const res = await write(
    "cancel",
    [nativeToScVal(BigInt(id), { type: "u64" })],
    freelancer,
  );
  return res.hash;
}
