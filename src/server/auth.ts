import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { isDemo, readStore } from "./store";
import { DomainError, type Role } from "./types";

const local = globalThis as typeof globalThis & { careDemoSecret?: Buffer };
const cookieName = "care_demo_session";

export function staffMfaRequired() {
  return process.env.STAFF_MFA_REQUIRED !== "false";
}

function sign(value: string) {
  return createHmac("sha256", (local.careDemoSecret ??= randomBytes(32)))
    .update(value)
    .digest("base64url");
}
export async function supabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key =
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || isDemo())
    throw new DomainError(
      503,
      "AUTH_UNAVAILABLE",
      "Live staff sign-in is unavailable.",
    );
  const jar = await cookies();
  return createServerClient(url, key, {
    cookies: {
      getAll: () => jar.getAll(),
      setAll: (values) => {
        // Route handlers persist refreshed cookies. A read-only Server Component can verify an existing session.
        try {
          for (const { name, value, options } of values)
            jar.set(name, value, {
              ...options,
              httpOnly: true,
              secure: process.env.NODE_ENV === "production",
              sameSite: "lax",
            });
        } catch {}
      },
    },
  });
}
export async function startDemoSession(role: Role = "platform_admin") {
  if (!isDemo())
    throw new DomainError(403, "DEMO_DISABLED", "Demo sign-in is disabled.");
  const identities = {
    platform_admin: "demo-platform",
    hospital_admin: "demo-admin",
    unit_staff: "demo-staff",
  };
  if (!Object.hasOwn(identities, role))
    throw new DomainError(400, "INVALID_ROLE", "Unknown demo role.");
  const payload = identities[role] + "." + String(Date.now() + 8 * 3600000);
  (await cookies()).set(cookieName, payload + "." + sign(payload), {
    httpOnly: true,
    sameSite: "strict",
    secure: Boolean(process.env.VERCEL),
    path: "/",
    maxAge: 28800,
  });
}
export async function userId(): Promise<string> {
  if (isDemo()) {
    const token = (await cookies()).get(cookieName)?.value ?? "";
    const [id, until, sig = ""] = token.split(".");
    const expected = Buffer.from(sign(id + "." + until));
    const actual = Buffer.from(sig);
    if (
      actual.length === expected.length &&
      Number(until) > Date.now() &&
      timingSafeEqual(actual, expected)
    )
      return id;
    throw new DomainError(
      401,
      "SIGN_IN_REQUIRED",
      "Sign in to the staff portal.",
    );
  }
  const auth = (await supabaseClient()).auth;
  const { data, error } = await auth.getUser();
  if (error || !data.user)
    throw new DomainError(
      401,
      "SIGN_IN_REQUIRED",
      "Sign in to the staff portal.",
    );
  if (!staffMfaRequired()) return data.user.id;
  const member = (await readStore(["memberships"])).memberships.find(
    (m) => m.userId === data.user.id && m.active,
  );
  if (member) {
    const assurance = await auth.mfa.getAuthenticatorAssuranceLevel();
    if (assurance.error || assurance.data.currentLevel !== "aal2")
      throw new DomainError(
        403,
        "MFA_REQUIRED",
        "Confirm a second factor to access the staff portal.",
      );
  }
  return data.user.id;
}
export async function signIn(email: string, password: string) {
  const client = await supabaseClient();
  const result = await client.auth.signInWithPassword({ email, password });
  if (result.error)
    throw new DomainError(
      401,
      "SIGN_IN_FAILED",
      "The sign-in details could not be verified.",
    );
  return { signedIn: true };
}
export async function signOut() {
  if (isDemo()) {
    (await cookies()).delete(cookieName);
    return;
  }
  await (await supabaseClient()).auth.signOut({ scope: "local" });
}
