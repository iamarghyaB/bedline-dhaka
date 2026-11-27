import { listUnits } from "@/server/core";
import { localizeUnits } from "@/server/directory";
import { clientIdentity, endpoint, invalid, rateLimit } from "@/server/http";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export function GET(request: Request) {
  return endpoint(request, async () => {
    await rateLimit("availability", clientIdentity(request));
    const query = new URL(request.url).searchParams;
    if ([...query.keys()].some((name) => !["ids","limit","after","lang"].includes(name) || query.getAll(name).length !== 1)) invalid("Invalid query.");
    const lang = query.get("lang");
    if (lang !== null && lang !== "en" && lang !== "bn") invalid("Unsupported language.");
    const ids = query.has("ids") ? query.get("ids")!.split(",") : undefined;
    if (ids && (ids.length > 50 || ids.some((id) => !/^[\w.-]{1,100}$/.test(id)))) invalid("Supply up to 50 unit IDs.");
    const limit = Number(query.get("limit") ?? 200);
    const after = query.get("after") ?? undefined;
    if (!Number.isInteger(limit) || limit < 1 || limit > 200 || (after !== undefined && !/^[\w.-]{1,128}$/.test(after))) invalid("Invalid page cursor or limit.");
    if (ids && (after || query.has("limit"))) invalid("Select IDs or a page.");
    const units = await listUnits(ids, ids ? undefined : {limit,after});
    return { units: lang ? await localizeUnits(units,lang) : units, serverTime: new Date().toISOString(), nextCursor:!ids && units.length === limit ? units.at(-1)?.id : null };
  });
}
