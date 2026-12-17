"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@/lib/wallet";
import { formatNgn, useNgnRates } from "@/lib/rates";
import {
  TOKENS,
  createInvoice,
  explorerTx,
  isConfigured,
  toUnits,
  type TokenSymbol,
} from "@/lib/stellar";
import { NotConfigured } from "./ui";
import { ShareBox } from "./share";

export default function Home() {
  return (
    <>
      <section className="hero">
        <h1>
          Get paid in dollars.
          <br />
          <span className="accent">See it in Naira.</span>
        </h1>
        <p className="lede">
          Send your client a payment link. They pay in USDC on Stellar, the money lands in your
          wallet in seconds, and you can see what it is worth in Naira. No bank wire, no
          domiciliary account, no middleman holding your money.
        </p>
        <ul className="points">
          <li>
            <b>Direct.</b> The contract moves funds straight from client to you. It never holds
            them.
          </li>
          <li>
            <b>Save first.</b> Send a share of every payment to a dollar savings wallet before
            you spend.
          </li>
          <li>
            <b>Share anywhere.</b> One link, ready for WhatsApp or email.
          </li>
        </ul>
      </section>
      {isConfigured() ? <CreateForm /> : <NotConfigured />}
    </>
  );
}

function CreateForm() {
  const { address, connect } = useWallet();
  const rates = useNgnRates();
  const [token, setToken] = useState<TokenSymbol>("USDC");
  const [amount, setAmount] = useState("");
  const [description, setDescription] = useState("");
  const [days, setDays] = useState("14");
  const [saveOn, setSaveOn] = useState(false);
  const [savingsTo, setSavingsTo] = useState("");
  const [savingsPct, setSavingsPct] = useState("20");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<{ id: number; hash: string } | null>(null);

  const available = (Object.keys(TOKENS) as TokenSymbol[]).filter((t) => TOKENS[t]);

  const ngnPreview = useMemo(() => {
    const n = Number(amount);
    const r = rates?.[token];
    return n > 0 && r ? formatNgn(n * r) : null;
  }, [amount, rates, token]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    let who = address;
    if (!who) {
      who = await connect();
      if (!who) return;
    }
    try {
      const units = toUnits(amount);
      const pct = Number(savingsPct);
      if (saveOn && !(pct > 0 && pct <= 50)) throw new Error("Savings share must be 1–50%");
      if (saveOn && !/^G[A-Z2-7]{55}$/.test(savingsTo.trim()))
        throw new Error("Enter a valid Stellar address (starts with G) for savings");
      const d = Number(days);
      setBusy(true);
      const res = await createInvoice({
        freelancer: who,
        token: TOKENS[token],
        amount: units,
        description: description.trim(),
        expiresAt: d > 0 ? Math.floor(Date.now() / 1000) + d * 86400 : 0,
        savingsTo: saveOn ? savingsTo.trim() : null,
        savingsBps: saveOn ? Math.round(pct * 100) : 0,
      });
      setCreated(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <div className="card">
        <h2>Invoice #{created.id} is live</h2>
        <p className="muted">Send this link to your client. It works on any device.</p>
        <ShareBox id={created.id} note={description} />
        <p className="small">
          <a href={explorerTx(created.hash)} target="_blank" rel="noreferrer">
            View the transaction on Stellar Expert ↗
          </a>{" "}
          · <Link href="/dashboard/">See all my invoices</Link>
        </p>
        <button className="btn ghost" onClick={() => setCreated(null)}>
          Create another
        </button>
      </div>
    );
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h2>New invoice</h2>
      <label>
        What is it for?
        <input
          required
          maxLength={280}
          placeholder="Logo design for Ada's Kitchen, 3 concepts"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </label>
      <div className="row">
        <label className="grow">
          Amount
          <input
            required
            inputMode="decimal"
            placeholder="250"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
          <span className="hint">{ngnPreview ? `≈ ${ngnPreview} today` : "\u00a0"}</span>
        </label>
        <label>
          Paid in
          <select value={token} onChange={(e) => setToken(e.target.value as TokenSymbol)}>
            {available.map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <label>
          Due in (days)
          <input
            inputMode="numeric"
            value={days}
            onChange={(e) => setDays(e.target.value)}
            title="0 means the link never expires"
          />
        </label>
      </div>
      <label className="check">
        <input type="checkbox" checked={saveOn} onChange={(e) => setSaveOn(e.target.checked)} />
        Save part of this payment in dollars automatically
      </label>
      {saveOn && (
        <div className="row">
          <label className="grow">
            Savings wallet address
            <input
              placeholder="G…"
              value={savingsTo}
              onChange={(e) => setSavingsTo(e.target.value)}
            />
          </label>
          <label>
            Share (%)
            <input
              inputMode="numeric"
              value={savingsPct}
              onChange={(e) => setSavingsPct(e.target.value)}
            />
          </label>
        </div>
      )}
      {error && <p className="err">{error}</p>}
      <button className="btn" disabled={busy}>
        {busy ? "Confirm in your wallet…" : address ? "Create payment link" : "Connect wallet & create"}
      </button>
    </form>
  );
}
