"use client";

import { useEffect, useState } from "react";

export function payUrl(id: number): string {
  const base = process.env.NEXT_PUBLIC_BASE_PATH || "";
  if (typeof window === "undefined") return `${base}/pay/?id=${id}`;
  return `${window.location.origin}${base}/pay/?id=${id}`;
}

export function ShareBox({ id, note }: { id: number; note?: string }) {
  const [url, setUrl] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => setUrl(payUrl(id)), [id]);

  const text = `Hi! Here is my invoice${note ? ` for "${note}"` : ""}. You can pay it here: ${url}`;

  return (
    <div className="share">
      <input readOnly value={url} onFocus={(e) => e.target.select()} />
      <div className="row">
        <button
          type="button"
          className="btn small"
          onClick={async () => {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </button>
        <a
          className="btn small wa"
          href={`https://wa.me/?text=${encodeURIComponent(text)}`}
          target="_blank"
          rel="noreferrer"
        >
          Share on WhatsApp
        </a>
        <a
          className="btn small ghost"
          href={`mailto:?subject=${encodeURIComponent("Invoice #" + id)}&body=${encodeURIComponent(text)}`}
        >
          Email
        </a>
      </div>
    </div>
  );
}
