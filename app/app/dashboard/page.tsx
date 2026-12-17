"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useWallet } from "@/lib/wallet";
import { formatNgn, useNgnRates } from "@/lib/rates";
import {
  cancelInvoice,
  fromUnits,
  isConfigured,
  listInvoices,
  tokenSymbol,
  type Invoice,
} from "@/lib/stellar";
import { NotConfigured, StatusBadge } from "../ui";
import { ShareBox } from "../share";

export default function Dashboard() {
  const { address, connect, connecting } = useWallet();
  const rates = useNgnRates();
  const [items, setItems] = useState<Invoice[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [busyId, setBusyId] = useState<number | null>(null);

  const load = useCallback(() => {
    if (!address) return;
    listInvoices(address)
      .then(setItems)
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, [address]);
  useEffect(load, [load]);

  if (!isConfigured()) return <NotConfigured />;

  if (!address) {
    return (
      <div className="card">
        <h2>My invoices</h2>
        <p className="muted">Connect your wallet to see the invoices you created.</p>
        <button className="btn" onClick={connect} disabled={connecting}>
          Connect wallet
        </button>
      </div>
    );
  }

  const paid = (items ?? []).filter((i) => i.status === "Paid");
  const totalNgn = paid.reduce((sum, i) => {
    const sym = tokenSymbol(i.token);
    const r = sym !== "?" ? rates?.[sym] : undefined;
    return r ? sum + fromUnits(i.amount) * r : sum;
  }, 0);

  async function cancel(id: number) {
    if (!address) return;
    setBusyId(id);
    setError(null);
    try {
      await cancelInvoice(id, address);
      load();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="card">
      <div className="pay-top">
        <h2>My invoices</h2>
        <Link className="btn small" href="/">
          New invoice
        </Link>
      </div>
      {items && (
        <div className="stats">
          <div>
            <b>{items.length}</b>
            <span>created</span>
          </div>
          <div>
            <b>{paid.length}</b>
            <span>paid</span>
          </div>
          <div>
            <b>{totalNgn > 0 ? formatNgn(totalNgn) : "—"}</b>
            <span>received, in Naira today</span>
          </div>
        </div>
      )}
      {error && <p className="err">{error}</p>}
      {!items && !error && <p className="muted">Loading…</p>}
      {items && items.length === 0 && (
        <p className="muted">No invoices yet. Create your first payment link.</p>
      )}
      <ul className="list">
        {items?.map((i) => {
          const sym = tokenSymbol(i.token);
          return (
            <li key={i.id}>
              <div className="li-main" onClick={() => setOpen(open === i.id ? null : i.id)}>
                <span className="muted">#{i.id}</span>
                <span className="grow">{i.description || "Invoice"}</span>
                <span>
                  {fromUnits(i.amount).toLocaleString()} {sym}
                </span>
                <StatusBadge status={i.status} />
              </div>
              {open === i.id && (
                <div className="li-more">
                  {i.status === "Open" ? (
                    <>
                      <ShareBox id={i.id} note={i.description} />
                      <button
                        className="btn small ghost"
                        onClick={() => cancel(i.id)}
                        disabled={busyId === i.id}
                      >
                        {busyId === i.id ? "Cancelling…" : "Cancel invoice"}
                      </button>
                    </>
                  ) : (
                    <Link href={`/pay/?id=${i.id}`}>Open invoice page</Link>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
