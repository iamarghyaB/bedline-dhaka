import { signIn, signOut, staffMfaRequired, startDemoSession, supabaseClient } from "@/server/auth";
import { allowed, clientIdentity, emailAddress, endpoint, HttpError, invalid, isLocalDemo, jsonInput, rateLimit, requireOrigin, sensitiveHeaders, str } from "@/server/http";
import type { Role } from "@/server/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ operation: string[] }> };

async function staffSignInResult() {
  if (!staffMfaRequired()) return { ok:true };
  // Sign-in and password setup may refresh the route's session cookies.
  const { auth } = await supabaseClient();
  const { data: assurance, error } = await auth.mfa.getAuthenticatorAssuranceLevel();
  if (error || !assurance) throw new HttpError(401,"AUTH_FAILED","Sign in again.");
  if (assurance.currentLevel === "aal2") return { ok:true };
  const { data: factors, error: factorError } = await auth.mfa.listFactors();
  if (factorError) throw new HttpError(503,"AUTH_UNAVAILABLE","Unable to read account factors.");
  const factor = factors.totp.find((f) => f.status === "verified");
  return { ok:true, mfaRequired:true, ...(factor ? {factorId:factor.id} : {enroll:true}) };
}

export function POST(request: Request, context: Context) {
  return endpoint(request, async () => {
    requireOrigin(request);
    await rateLimit("auth",clientIdentity(request));
    const op = (await context.params).operation.join("/");
    const data = await jsonInput(request,4096);
    if (op === "demo") {
      allowed(data,["role"]);
      if (!isLocalDemo()) throw new HttpError(403,"DEMO_DISABLED","Demo access is disabled here.");
      const role = String(data.role || "hospital_admin").toLowerCase();
      if (!["platform_admin","hospital_admin","unit_staff"].includes(role)) invalid("Unknown demo role.");
      await startDemoSession(role as Role);
      return { ok:true };
    }
    if (op === "logout") {
      allowed(data,[]); await signOut();
      return { ok:true };
    }
    if (isLocalDemo()) throw new HttpError(503,"AUTH_DISABLED","Use a local demo role in this workspace.");
    const supabase = await supabaseClient();
    if (op === "sign-in") {
      allowed(data,["email","password"]);
      const email = emailAddress(data.email);
      if (typeof data.password !== "string" || !data.password || data.password.length > 256) invalid("Invalid password.");
      await rateLimit("account",email);
      await signIn(email,data.password);
      return staffSignInResult();
    }
    if (op === "recover") {
      allowed(data,["email"]);
      const email = emailAddress(data.email);
      await rateLimit("account",email);
      await supabase.auth.resetPasswordForEmail(email,{ redirectTo:new URL("/api/auth/confirm",process.env.APP_ORIGIN || request.url).href });
      return { ok:true };
    }
    const { data: identity, error: identityError } = await supabase.auth.getUser();
    if (identityError || !identity.user) throw new HttpError(401,"UNAUTHORIZED","Sign in first.");
    await rateLimit("account",identity.user.id);
    if (op === "password") {
      allowed(data,["password"]);
      if (typeof data.password !== "string" || data.password.length < 12 || data.password.length > 256) invalid("Use a password of 12 to 256 characters.");
      const { error } = await supabase.auth.updateUser({password:data.password});
      if (error) throw new HttpError(400,"PASSWORD_REJECTED","Password update was rejected.");
      return staffSignInResult();
    }
    if (op === "mfa/enroll") {
      allowed(data,[]);
      const { data: result,error } = await supabase.auth.mfa.enroll({factorType:"totp"});
      if (error || !result) throw new HttpError(400,"MFA_ENROLL_FAILED","Unable to enroll this factor.");
      return { ok:true,factorId:result.id,qrCode:result.totp.qr_code,secret:result.totp.secret };
    }
    if (op === "mfa/verify") {
      allowed(data,["factorId","code"]);
      const factorId = str(data.factorId,"factorId",128);
      if (typeof data.code !== "string" || !/^\d{6}$/.test(data.code)) invalid("Enter the six-digit code.");
      const result = await supabase.auth.mfa.challengeAndVerify({factorId,code:data.code});
      if (result.error) throw new HttpError(401,"MFA_REJECTED","This code could not be verified.");
      return { ok:true };
    }
    throw new HttpError(404,"NOT_FOUND","Unknown account operation.");
  });
}

export async function GET(request: Request, context: Context) {
  const url = new URL(request.url);
  const appOrigin = process.env.APP_ORIGIN || url.origin;
  if ((await context.params).operation.join("/") !== "confirm") return endpoint(request,async () => { throw new HttpError(404,"NOT_FOUND","Unknown account operation."); });
  let success = false;
  try {
    await rateLimit("auth",clientIdentity(request));
    const token = url.searchParams.get("token_hash"), type = url.searchParams.get("type");
    if (!isLocalDemo() && token && token.length <= 256 && (type === "invite" || type === "recovery")) {
      const client = await supabaseClient();
      const result = await client.auth.verifyOtp({ token_hash: token,type });
      success = !result.error;
    }
  } catch { /* Redirect to the general account error without leaking a token. */ }
  return new Response(null,{status:303,headers:{...sensitiveHeaders,Location:new URL(success ? "/portal?setup=1" : "/portal?authError=1",appOrigin).href}});
}
