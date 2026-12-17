import type { Metadata } from "next";
import "./globals.css";
import { WalletProvider } from "@/lib/wallet";
import { Header } from "./ui";

export const metadata: Metadata = {
  title: "NairaLink: get paid in dollars, see it in Naira",
  description:
    "USDC invoices and payment links for Nigerian freelancers, settled on Stellar.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>
          <Header />
          <main className="wrap">{children}</main>
          <footer className="wrap foot">
            Runs on Stellar testnet. Naira values are indicative (CoinGecko) and are not a
            conversion offer.
          </footer>
        </WalletProvider>
      </body>
    </html>
  );
}
