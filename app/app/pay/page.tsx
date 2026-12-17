"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useWallet } from "@/lib/wallet";
import { useNgnRates } from "@/lib/rates";
import {
  explorerTx,
  fromUnits,
  getInvoice,
  isConfigured,
  payInvoice,
  shortAddr,
  tokenSymbol,
  type Invoice,
} from "@/lib/stellar";
import { Amount, NotConfigured, StatusBadge } from "../ui";

export default function PayPage() {
  if (!isConfigured()) return <NotConfigured />;
  return (
    <Suspense fallback={<div className="card">Loading invoice…</div>}>
      <Pay />
    </Suspense>
  );
}

function Pay() {
  const params = useSearchParams();
  const id = Number(params.get("id"));
  const { address, connect } = useWallet();
  const rates = useNgnRates();
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hash, setHash] = useState<string | null>(null);

  const load = useCallback(() => {
    if (!Number.isInteger(id) || id <= 0) {
      setLoadError("This link has no invoice number.");
      return;
    }
    getInvoice(id)
      .then(setInvoice)
      .catch((e) => setLoadError(e instanceof Error ? e.message : String(e)));
  }, [id]);

  useEffect(load, [load]);

  async function pay() {
    if (!invoice) return;
    setError(null);
    let who = address;
    if (!who) {
      who = await connect();
      if (!who) return;
    }
    setBusy(true);
    try {
      const h = await payInvoice(invoice.id, who);
      setHash(h);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="card">
        <h2>Can't open this invoice</h2>
        <p className="err">{loadError}</p>
      </div>
    );
  }
  if (!invoice) return <div className="card">Loading invoice #{id}…</div>;

  const sym = tokenSymbol(invoice.token);
  const expired =
    invoice.status === "Open" &&
    invoice.expiresAt > 0 &&
    Date.now() / 1000 > invoice.expiresAt;
  const savingsShare =
    invoice.savingsTo && invoice.savingsBps > 0
      ? (fromUnits(invoice.amount) * invoice.savingsBps) / 10_000
      : 0;

  return (
    <div className="card pay">
      <div className="pay-top">
        <span className="muted">Invoice #{invoice.id}</span>
        <StatusBadge status={expired ? "Expired" : invoice.status} />
      </div>
      <h2 className="desc">{invoice.description || "Invoice"}</h2>
      <Amount invoice={invoice} rates={rates} />
      <dl className="meta">
        <dt>To</dt>
        <dd title={invoice.freelancer}>{shortAddr(invoice.freelancer)}</dd>
        {invoice.expiresAt > 0 && (
          <>
            <dt>Due</dt>
            <dd>{new Date(invoice.expiresAt * 1000).toLocaleDateString()}</dd>
          </>
        )}
        {savingsShare > 0 && (
          <>
            <dt>Split</dt>
            <dd>
              {invoice.savingsBps / 100}% ({savingsShare.toFixed(2)} {sym}) goes to the
              freelancer's savings wallet
            </dd>
          </>
        )}
        {invoice.payer && (
          <>
            <dt>Paid by</dt>
            <dd title={invoice.payer}>
              {shortAddr(invoice.payer)} on {new Date(invoice.paidAt * 1000).toLocaleString()}
            </dd>
          </>
        )}
      </dl>

      {hash && (
        <p className="ok">
          Payment sent.{" "}
          <a href={explorerTx(hash)} target="_blank" rel="noreferrer">
            See it on Stellar Expert ↗
          </a>
        </p>
      )}
      {error && <p className="err">{error}</p>}

      {invoice.status === "Open" && !expired && (
        <>
          <button className="btn wide" onClick={pay} disabled={busy}>
            {busy
              ? "Confirm in your wallet…"
              : `Pay ${fromUnits(invoice.amount).toLocaleString()} ${sym}`}
          </button>
          <p className="small muted">
            Paying needs a Stellar wallet (Freighter/Varial) on Testnet with enough {sym}.
            {sym === "USDC" && (
              <>
                {" "}
                Get test USDC at{" "}
                <a href="https://faucet.circle.com" target="_blank" rel="noreferrer">
                  faucet.circle.com
                </a>
                .
              </>
            )}
          </p>
        </>
      )}
    </div>
  );
}
