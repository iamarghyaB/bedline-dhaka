import { bearer, endpoint, HttpError, matchingSecret, rateLimit } from "@/server/http";
import { processJobs } from "@/server/jobs";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export function GET(request: Request) {
  return endpoint(request, async () => {
    if (!matchingSecret(bearer(request), process.env.CRON_SECRET)) throw new HttpError(401,"UNAUTHORIZED","Invalid job credential.");
    await rateLimit("jobs","scheduled");
    return processJobs();
  });
}
