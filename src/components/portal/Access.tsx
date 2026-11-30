"use client";

import { useState } from "react";
import Image from "next/image";
import { ArrowRight, BriefcaseMedical, ChevronRight, KeyRound, ShieldCheck, UsersRound } from "lucide-react";
import { api, Field, Form, useText } from "./common";

type AuthResult = { mfaRequired?: boolean; factorId?: string; enroll?: boolean; qrCode?: string; secret?: string; };
type Props = { demo: boolean; setup: boolean; authError: boolean; onAccess: () => Promise<void> };

export function Access({ demo, setup, authError, onAccess }: Props) {
  const t = useText();
  const [mode, setMode] = useState<"login" | "setup" | "mfa">(setup ? "setup" : "login");
  const [factor, setFactor] = useState<AuthResult>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(authError ? t("The invitation has expired. Ask your administrator for a new invitation.", "আমন্ত্রণের মেয়াদ শেষ হয়েছে। নতুন আমন্ত্রণের জন্য প্রশাসকের সাথে যোগাযোগ করুন।") : "");

  async function authenticate(path: string, body: Record<string, unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      let result = await api<AuthResult>(path, body);
      if (result.mfaRequired) {
        if (!result.factorId || result.enroll) result = await api<AuthResult>("/api/auth/mfa/enroll", {});
        setFactor(result);
        setMode("mfa");
      } else {
        if (setup || authError) {
          const url = new URL(window.location.href);
          url.searchParams.delete("setup");
          url.searchParams.delete("authError");
          window.history.replaceState(null, "", url);
        }
        await onAccess();
      }
    } catch (e) { setError(e instanceof Error ? e.message : t("Sign-in failed.", "প্রবেশ করা যায়নি।")); }
    finally { setBusy(false); }
  }
  const roles = [
    { role: "HOSPITAL_ADMIN", icon: BriefcaseMedical, name: t("Hospital administrator", "হাসপাতালের প্রশাসক"), desc: t("Manage units, sources and staff", "ইউনিট, উৎস ও কর্মী পরিচালনা") },
    { role: "UNIT_STAFF", icon: UsersRound, name: t("Unit staff", "ইউনিট কর্মী"), desc: t("Verify beds and coordinate requests", "বেড যাচাই ও অনুরোধ সমন্বয়") },
    { role: "PLATFORM_ADMIN", icon: KeyRound, name: t("Platform administrator", "প্ল্যাটফর্ম প্রশাসক"), desc: t("Review facilities and publication", "প্রতিষ্ঠান ও প্রকাশনা পর্যালোচনা") },
  ];
  return <div className="pt-access">
    <div className="pt-access-intro">
      <span className="pt-graphic"><BriefcaseMedical strokeWidth={1.5} size={49}/></span>
      <p className="pt-kicker">{t("Hospital operations", "হাসপাতাল পরিচালনা")}</p>
      <h1>{t("Hospital workspace", "হাসপাতালের কর্মক্ষেত্র")}</h1>
      <p>{t("Keep your unit’s availability current and coordinate incoming referrals.", "ইউনিটের বেডের তথ্য হালনাগাদ রাখুন ও রেফারেল সমন্বয় করুন।")}</p>
    </div>
    <section className="pt-panel pt-access-card">
      {demo ?
        <><span className="pt-tag purple">{t("Synthetic demo", "কৃত্রিম ডেমো")}</span>
          <h2>{t("Choose a workspace", "কর্মক্ষেত্র নির্বাচন করুন")}</h2>
          <p className="pt-note">{t("Explore with fictional facilities and staff.", "কাল্পনিক হাসপাতাল ও কর্মীদের নিয়ে ডেমো দেখুন।")}</p>
          <div className="pt-roles">{roles.map(({role,icon:Icon,name,desc}) => <button key={role} type="button" disabled={busy}
            onClick={() => void authenticate("/api/auth/demo", {role})}>
            <span className="pt-role-icon"><Icon size={20}/></span><span><strong>{name}</strong><small>{desc}</small></span><ChevronRight size={16}/>
          </button>)}</div></> :
        <><div className="pt-auth-icon"><ShieldCheck size={23}/></div><h2>{mode === "mfa" ? t("Verify your identity", "পরিচয় যাচাই করুন") : mode === "setup" ? t("Set your password", "পাসওয়ার্ড নির্ধারণ করুন") : t("Staff sign in", "কর্মীদের প্রবেশ")}</h2>
          {mode === "mfa" ? <Form onSave={f => authenticate("/api/auth/mfa/verify", {factorId: factor.factorId,code: f.get("code")})}>
            {factor.qrCode && factor.qrCode.startsWith("data:image/") && <Image unoptimized className="pt-qr" src={factor.qrCode} width={150} height={150} alt={t("Authenticator setup QR code", "অথেন্টিকেটর সেটআপ QR কোড")}/>}
            {factor.secret && <code className="pt-code">{factor.secret}</code>}
            <Field label={t("Authenticator code", "অথেন্টিকেটর কোড")}><input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" required maxLength={6}/></Field>
            <button className="pt-primary" disabled={busy}>{t("Verify", "যাচাই করুন")}<ArrowRight size={16}/></button>
          </Form> : <Form onSave={f => authenticate(mode === "setup" ? "/api/auth/password" : "/api/auth/sign-in",
            mode === "setup" ? {password:f.get("password")} : {email:f.get("email"),password:f.get("password")})}>
            {mode === "login" && <Field label={t("Invited work email", "আমন্ত্রিত কাজের ইমেইল")}><input name="email" type="email" autoComplete="username" required/></Field>}
            <Field label={t("Password", "পাসওয়ার্ড")}><input name="password" type="password" autoComplete={mode === "setup" ? "new-password" : "current-password"} minLength={mode === "setup" ? 12 : 1} required/></Field>
            <button className="pt-primary" disabled={busy}>{mode === "setup" ? t("Continue", "এগিয়ে যান") : t("Sign in", "প্রবেশ করুন")}<ArrowRight size={16}/></button>
          </Form>}
        </>}
      {error && <p className="pt-error" role="alert">{error}</p>}
    </section>
  </div>;
}
