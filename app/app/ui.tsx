"use client";

import Link from "next/link";
import { useWallet } from "@/lib/wallet";
import { formatNgn, formatToken, type NgnRates } from "@/lib/rates";
import { fromUnits, shortAddr, tokenSymbol, type Invoice } from "@/lib/stellar";

export function Header() {
  const { address, connect, connecting, error } = useWallet();
  return (
    <header className="wrap head">
      <Link href="/" className="brand">
        <span className="mark">₦</span>NairaLink
      </Link>
      <nav>
        <Link href="/dashboard/">My invoices</Link>
        {address ? (
          <span className="pill" title={address}>
            {shortAddr(address)}
          </span>
        ) : (
          <button className="btn small" onClick={connect} disabled={connecting}>
            {connecting ? "Connecting…" : "Connect wallet"}
          </button>
        )}
      </nav>
      {error && <p className="err head-err">{error}</p>}
    </header>
  );
}

export function StatusBadge({ status }: { status: string }) {
  return <span className={`badge ${status.toLowerCase()}`}>{status}</span>;
}

export function Amount({ invoice, rates }: { invoice: Invoice; rates: NgnRates | null }) {
  const sym = tokenSymbol(invoice.token);
  const n = fromUnits(invoice.amount);
  const rate = sym !== "?" ? rates?.[sym] : undefined;
  return (
    <div className="amount">
      <div className="big">{formatToken(n, sym)}</div>
      <div className="ngn">
        {rate ? <>≈ {formatNgn(n * rate)}</> : rates ? "Naira rate unavailable" : "…"}
      </div>
    </div>
  );
}

export function NotConfigured() {
  return (
    <div className="card">
      <h2>Contract not deployed yet</h2>
      <p className="muted">
        This build has no contract ID. Deploy the contract (see the README) and put its ID in{" "}
        <code>app/lib/deployment.json</code>.
      </p>
    </div>
  );
}
