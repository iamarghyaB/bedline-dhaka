import type { Metadata } from "next";
import Verification from "./verification";

export const metadata: Metadata = { title: "Email confirmation", robots: { index: false, follow: false }, referrer: "no-referrer" };
export const dynamic = "force-dynamic";

export default async function VerifyPage({ searchParams }: { searchParams: Promise<Record<string,string|string[]|undefined>> }) {
  const query = await searchParams;
  const mode = query.action === "unsubscribe" ? "unsubscribe" : query.action === "cancel" ? "cancel" : "verify";
  return <Verification token={typeof query.token === "string" && query.token.length <= 256 ? query.token : ""} mode={mode} />;
}
