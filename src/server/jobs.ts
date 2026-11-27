import { workOutbox } from "./core";
import { deliverStaffInvitation } from "./admin";
import { isLocalDemo } from "./http";
import type { Outbox } from "./types";

export function deliveryConfigured() {
  return !!(process.env.RESEND_API_KEY && process.env.MAIL_FROM && process.env.APP_ORIGIN?.startsWith("https://"));
}

async function deliver(job: Outbox) {
  if (job.kind === "staff_invite") {
    await deliverStaffInvitation(job);
    return;
  }
  if (job.kind === "partner") throw new Error("Partner polling handles these deliveries.");
  if (isLocalDemo()) return;
  if (!deliveryConfigured()) throw new Error("Provider unavailable.");
  const { contact, locale, url, unitName, ready, validUntil } = job.payload;
  if (typeof contact !== "string" || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(contact)) throw new Error("Invalid destination.");
  const link = typeof url === "string" && url.startsWith("/") && !url.startsWith("//") ? new URL(url,process.env.APP_ORIGIN).href : "";
  const bn = locale === "bn";
  let subject: string, text: string;
  if (job.kind === "verification") {
    if (!link) throw new Error("Missing verification link.");
    subject = bn ? "আপনার ইমেইল নিশ্চিত করুন" : "Confirm your email";
    text = (bn ? "ঢাকা বেড নেটওয়ার্কে আপনার আবেদন নিশ্চিত করুন।" : "Confirm your submission to the Dhaka bed network.") + "\n\n" + link;
  } else if (job.kind === "alert") {
    if (!link || !Number.isFinite(Date.parse(String(validUntil))) || Date.parse(String(validUntil)) <= Date.now()) throw new Error("Alert expired.");
    subject = bn ? "বেডের তথ্য আপডেট হয়েছে" : "A matching bed update";
    text = String(unitName) + " · " + String(ready) + (bn ? "টি বেড প্রস্তুত বলে জানানো হয়েছে। ভর্তি নিশ্চিত করতে হাসপাতালে ফোন করুন।" : " reported ready. Call the admissions desk to confirm.") + "\n\n" + (bn ? "সতর্কবার্তা বন্ধ করুন " : "Unsubscribe ") + link;
  } else {
    subject = bn ? "বেডের তথ্য যাচাইয়ের সময়" : "Time to reverify your unit";
    text = bn ? "অনুগ্রহ করে পোর্টালে ইউনিটের বর্তমান অবস্থা যাচাই করুন।" : "Please verify your current unit status in the staff portal.";
  }
  const res = await fetch("https://api.resend.com/emails", {
    method:"POST", headers: { "Authorization": "Bearer " + process.env.RESEND_API_KEY, "Content-Type":"application/json", "Idempotency-Key":job.id },
    body:JSON.stringify({ from:process.env.MAIL_FROM, to:[contact], subject, text }),
    cache:"no-store", redirect:"error", signal:AbortSignal.timeout(4500),
  });
  if (!res.ok) throw new Error("Delivery deferred.");
}

export async function processJobs() {
  return workOutbox(deliver, 12);
}
