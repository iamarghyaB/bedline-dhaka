import { portal, staffCommand } from "@/server/core";
import { userId } from "@/server/auth";
import { revalidateTag } from "next/cache";
import { allowed, clientIdentity, endpoint, invalid, jsonInput, rateLimit, requireOrigin, str, type Input } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const fields: Record<string, string[]> = {
  manual: ["unitId","expectedVersion","ready","closed","confirm"],
  override: ["unitId","action","minutes","reason"],
  "source.configure": ["unitId","source","externalUnitId","apiMinutes","manualMinutes","canReserve","reason","reminderEmail"],
  forecast: ["unitId","id","version","startsAt","endsAt","estimate","status"],
  "key.create": ["unitId","scopes"], "key.revoke": ["keyId"],
  "request.update": ["id","status"],
  "staff.save": ["userId","role","unitIds","active","hospitalId"],
  "staff.invite": ["email","role","unitIds","hospitalId"],
  "directory.update": ["unitId","phone","directionsUrl","operational","installed","dailyTariff","deposit","inclusions","extras","emergency","hospitalName","hospitalNameBn","branch","branchBn","area","areaBn","canReserve","ownership"],
  "claim.submit": ["hospitalName","contactEmail","facilityId"],
  "claim.review": ["id","decision","unitId"],
  "directory.verify": ["unitId","type","source","attested"],
  "report.review": ["id"], "job.retry": ["id"],
  "import.preview": ["source","rows"], "import.publish": ["id"],
  "seo.save": ["id","unitId","locale","slug","title","description","image","published","indexable"],
};

export function GET(request: Request) {
  return endpoint(request, async () => {
    await rateLimit("availability", clientIdentity(request));
    const actor = await userId();
    await rateLimit("staff", actor);
    return portal(actor);
  });
}

export function POST(request: Request) {
  return endpoint(request, async () => {
    requireOrigin(request);
    await rateLimit("availability", clientIdentity(request));
    const actor = await userId();
    await rateLimit("staff", actor);
    const { action, data: nested, ...rest } = await jsonInput(request, 64_000);
    const op = str(action, "action", 40);
    if (!Object.hasOwn(fields, op)) invalid("Unknown operation.");
    if (nested !== undefined && (!nested || typeof nested !== "object" || Array.isArray(nested) || Object.keys(rest).length)) invalid("Invalid operation fields.");
    const data = (nested ?? rest) as Input;
    allowed(data, fields[op]);
    const result = await staffCommand(actor, op, data);
    if (["import.publish","directory.verify","directory.update","seo.save"].includes(op)) revalidateTag("hospital-directory",{expire:0});
    return result;
  });
}
