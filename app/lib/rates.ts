"use client";

import { useEffect, useState } from "react";
import type { TokenSymbol } from "./stellar";

/** Naira per 1 unit of each token. Indicative only, from CoinGecko. */
export type NgnRates = Partial<Record<TokenSymbol, number>>;

const URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=usd-coin,stellar&vs_currencies=ngn";

let cache: { at: number; rates: NgnRates } | null = null;

export async function fetchNgnRates(): Promise<NgnRates> {
  if (cache && Date.now() - cache.at < 5 * 60_000) return cache.rates;
  const res = await fetch(URL);
  if (!res.ok) throw new Error("rate service unavailable");
  const data = await res.json();
  const rates: NgnRates = {
    USDC: data?.["usd-coin"]?.ngn,
    XLM: data?.stellar?.ngn,
  };
  cache = { at: Date.now(), rates };
  return rates;
}

export function useNgnRates(): NgnRates | null {
  const [rates, setRates] = useState<NgnRates | null>(null);
  useEffect(() => {
    fetchNgnRates().then(setRates).catch(() => setRates({}));
  }, []);
  return rates;
}

export function formatNgn(n: number): string {
  return new Intl.NumberFormat("en-NG", {
    style: "currency",
    currency: "NGN",
    maximumFractionDigits: 0,
  }).format(n);
}

export function formatToken(n: number, sym: string): string {
  return `${n.toLocaleString("en-US", { maximumFractionDigits: 2 })} ${sym}`;
}
