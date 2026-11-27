import { publicCommand } from "@/server/core";
import { allowed, clientIdentity, emailAddress, endpoint, HttpError, invalid, isLocalDemo, jsonInput, rateLimit, requireOrigin, str } from "@/server/http";
import { deliveryConfigured } from "@/server/jobs";

export const runtime = "nodejs";
type Params = { params: Promise<{ action: string }> };

export function POST(request: Request, context: Params) {
  return endpoint(request, async () => {
    requireOrigin(request);
    const { action } = await context.params;
    const identity = clientIdentity(request);
    await rateLimit("form", identity);
    const data = await jsonInput(request, 4096);
    if (action === "alerts" || action === "requests") {
      const alert = action === "alerts";
      allowed(data, alert ? ["email","locale","area","type","consent"] : ["email","locale","unitId","kind"]);
      const email = emailAddress(data.email);
      if (!["bn","en"].includes(String(data.locale))) invalid("Select English or Bangla.");
      if (alert) {
        if (data.consent !== true) invalid("Consent is required to receive alerts.");
        str(data.area, "area", 128); str(data.type, "unit type", 40);
      } else {
        str(data.unitId, "unitId", 100);
        if (!["family","referral"].includes(String(data.kind))) invalid("Invalid request type.");
      }
      await rateLimit(action, identity + "|" + email);
      await rateLimit("recipient", email);
      if (!isLocalDemo() && !deliveryConfigured()) throw new HttpError(503, "DELIVERY_DISABLED", "Email verification is not configured. Contact the admissions desk.");
      return publicCommand("verify.start", { kind: alert ? "alert" : "request", intent: { ...data, email } });
    }
    if (action === "reports") {
      allowed(data, ["unitId","category","message"]);
      str(data.unitId, "unitId", 100);
      if (!["number","price","availability"].includes(String(data.category))) invalid("Choose a report category.");
      if (data.message !== undefined) str(data.message,"message",250);
      const categories = { number: "wrong_number", price: "wrong_price", availability: "availability" };
      return publicCommand("report", { ...data, category: categories[data.category as keyof typeof categories], message: data.message ?? "" });
    }
    if (["verify","unsubscribe","cancel"].includes(action)) {
      allowed(data, ["token"]);
      const token = str(data.token, "token", 256);
      await rateLimit("verify", identity);
      return publicCommand(action === "verify" ? "verify.finish" : action === "cancel" ? "request.cancel" : "unsubscribe", { token });
    }
    throw new HttpError(404, "NOT_FOUND", "Unknown form.");
  });
}
