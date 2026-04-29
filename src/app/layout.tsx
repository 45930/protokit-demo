import type { Metadata } from "next";
import "./globals.css";
import Link from "next/link";

export const metadata: Metadata = {
  title: "ZK-Gated Deployment Demo",
  description: "Deployment authorization gated by recursive proofs on a sovereign appchain.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="border-b border-neutral-800 px-6 py-3 flex items-center gap-6 text-sm">
          <Link href="/" className="font-semibold">zk-gated-demo</Link>
          <nav className="flex gap-4 text-neutral-400">
            <Link href="/" className="hover:text-white">Operator</Link>
            <Link href="/admin" className="hover:text-white">Admin</Link>
            <Link href="/verify" className="hover:text-white">Verify</Link>
            <Link href="/how-it-works" className="hover:text-white">How it works</Link>
          </nav>
          <div className="ml-auto text-neutral-500 text-xs">recursive ZkProgram · sovereign appchain mode · no Mina settlement</div>
        </header>
        <main className="px-6 py-6 max-w-5xl mx-auto">{children}</main>
      </body>
    </html>
  );
}
