"use client";

import { createContext, useContext, type ReactNode, type FormEvent } from "react";
import { ArrowUpRight, Inbox } from "lucide-react";
import Link from "next/link";

export type Locale = "en" | "bn";
export const Language = createContext<Locale>("en");
export function useText() {
  const locale = useContext(Language);
  return (en: string, bn: string) => locale === "bn" ? bn : en;
}

export function formatTime(value: string | null | undefined, locale: Locale) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Intl.DateTimeFormat(locale === "bn" ? "bn-BD" : "en-GB",
    { timeZone: "Asia/Dhaka", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }
  ).format(new Date(value));
}

export function navigateHome(locale: Locale) {
  return locale === "bn" ? "/bn" : "/";
}

export function PublicBoardLink() {
  const locale = useContext(Language);
  const t = useText();
  return <Link className="pt-link" href={navigateHome(locale)}>
    {t("Public board", "পাবলিক বোর্ড")} <ArrowUpRight size={15} />
  </Link>;
}

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export async function api<T>(path: string, body?: Record<string, unknown>): Promise<T> {
  const res = await fetch(path, {
    method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store",
    ...(body ? { headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(20000),
  });
  const result = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(res.status, result.error?.message ?? result.message ?? "The request could not be completed.", result.error?.code);
  }
  return result;
}

export type Command = (action: string, data: Record<string, unknown>) => Promise<Record<string, unknown> | null>;

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="pt-field"><span>{label}</span>{children}</label>;
}
export function Panel({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return <section className="pt-panel"><h2>{title}</h2>{note && <p className="pt-note">{note}</p>}{children}</section>;
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="pt-empty"><Inbox size={22} strokeWidth={1.5}/><span>{children}</span></div>;
}
export function Row({ children, controls }: { children: ReactNode; controls?: ReactNode }) {
  return <div className="pt-row"><div>{children}</div>{controls && <div className="pt-controls">{controls}</div>}</div>;
}
export function Form({ children, onSave }: { children: ReactNode; onSave: (data: FormData) => void | Promise<unknown> }) {
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void onSave(new FormData(event.currentTarget));
  }
  return <form className="pt-form" onSubmit={submit}>{children}</form>;
}
