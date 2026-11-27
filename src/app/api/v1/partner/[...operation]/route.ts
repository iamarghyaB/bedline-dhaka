import { partnerCommand } from "@/server/core";
import { allowed, bearer, clientIdentity, endpoint, HttpError, invalid, jsonInput, rateLimit, str, type Input } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Context = { params: Promise<{ operation: string[] }> };
const operations: Record<string, { method: string; op: string; fields: string[] }> = {
  units: { method: "GET", op: "units", fields: [] },
  availability: { method: "PUT", op: "availability", fields: ["externalUnitId","eventId","version","observedAt","ready","closed"] },
  "availability/confirm": { method: "POST", op: "confirm", fields: ["externalUnitId","eventId","version","observedAt"] },
  forecasts: { method: "PUT", op: "forecast", fields: ["externalUnitId","eventId","id","version","observedAt","startsAt","endsAt","estimate","status"] },
  deliveries: { method: "GET", op: "poll", fields: [] },
  "deliveries/ack": { method: "POST", op: "ack", fields: ["deliveryId","status","reference","expiresAt","sourceVersion"] },
};

function validateEvent(op: string, data: Input) {
  if (["availability","confirm","forecast"].includes(op)) {
    for (const field of ["externalUnitId","eventId"]) str(data[field],field,128);
    if (!Number.isSafeInteger(data.version) || Number(data.version) < 1) invalid("version must be a positive integer.");
    if (op === "availability") {
      if (!Number.isSafeInteger(data.ready) || Number(data.ready) < 0) invalid("ready must be a nonnegative integer.");
      if (data.closed !== undefined && typeof data.closed !== "boolean") invalid("closed must be boolean.");
    }
    if (op === "forecast") {
      str(data.id,"id",128);
      if (!["planned","cancelled","fulfilled"].includes(String(data.status))) invalid("Invalid forecast status.");
      if (!Number.isSafeInteger(data.estimate) || Number(data.estimate) < 0) invalid("Invalid estimated release count.");
    }
    for (const field of op === "forecast" ? ["observedAt","startsAt","endsAt"] : ["observedAt"]) {
      if (typeof data[field] !== "string" || !/^\d{4}-\d\d-\d\dT.+(?:Z|[+-]\d\d:\d\d)$/.test(data[field]) || !Number.isFinite(Date.parse(data[field]))) invalid(field + " must include a timezone.");
    }
  }
  if (op === "ack") {
    str(data.deliveryId, "deliveryId");
    if (!["accepted","declined"].includes(String(data.status))) invalid("Invalid acknowledgment.");
    // A release acknowledgment needs only the delivery ID and status. The domain
    // validates reservation-specific fields against the actual queued delivery.
    if (data.status === "accepted" && ["reference","sourceVersion","expiresAt"].some(k=>k in data)) {
      str(data.reference,"reference");
      if (!Number.isSafeInteger(data.sourceVersion) || typeof data.expiresAt !== "string" || !Number.isFinite(Date.parse(data.expiresAt))) invalid("The reservation needs its expiry and baseline version.");
    }
  }
}

function handle(request: Request, context: Context) {
  return endpoint(request, async () => {
    const path = (await context.params).operation.join("/");
    if (!Object.hasOwn(operations,path)) throw new HttpError(404,"NOT_FOUND","Unknown partner operation.");
    const { method, op, fields } = operations[path];
    if (request.method !== method) throw new HttpError(405,"METHOD_NOT_ALLOWED","Unsupported method.");
    if (new URL(request.url).search) invalid("This endpoint does not accept query parameters.");
    await rateLimit("partnerIngress",clientIdentity(request));
    const key = bearer(request);
    await rateLimit("partner",key);
    const data = request.method === "GET" ? {} : await jsonInput(request,8192);
    allowed(data,fields);
    validateEvent(op,data);
    return partnerCommand(key,op,data);
  });
}
export { handle as GET, handle as POST, handle as PUT };
