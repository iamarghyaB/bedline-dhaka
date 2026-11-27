import type { Metadata } from "next";
import { Portal } from "../../components/portal/Portal";
import { isDemo } from "../../server/store";
import "./portal.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Hospital workspace | Bedline",
  robots: { index: false, follow: false, nocache: true },
};

export default async function PortalPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  return <Portal demo={isDemo()} initialLocale={params.lang === "bn" ? "bn" : "en"}
    setup={params.setup === "1"} authError={params.authError === "1"} />;
}
