import { randomUUID } from "node:crypto";
import { mkdir, open, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma, PrismaClient } from "@prisma/client";
import { demoSeed, emptyState } from "./seed";
import { DomainError, type State } from "./types";

type Collection = keyof State;
const tables: Record<Collection, string> = {
  units: "ServiceUnit",
  memberships: "Membership",
  audit: "AuditEntry",
  keys: "PartnerKey",
  events: "IncomingEvent",
  forecasts: "Forecast",
  requests: "BedRequest",
  holds: "CapacityHold",
  subscriptions: "Subscription",
  verifications: "Verification",
  outbox: "Outbox",
  reports: "Report",
  claims: "Claim",
  imports: "DirectoryImport",
  seo: "SeoEntry",
  redirects: "Redirect",
};
const all = Object.keys(tables) as Collection[];
type Row = { id: string };
type Db = Pick<Prisma.TransactionClient, "$queryRaw" | "$executeRaw">;
export function isDemo() {
  if (
    process.env.VERCEL ||
    process.env.VERCEL_ENV === "production" ||
    process.env.APP_MODE === "live"
  )
    return false;
  return (
    process.env.APP_MODE === "demo" ||
    (!process.env.VERCEL && process.env.NODE_ENV !== "production")
  );
}
const runtime = globalThis as typeof globalThis & { carePrisma?: PrismaClient };
function client() {
  if (!process.env.DATABASE_URL)
    throw new DomainError(
      503,
      "DATABASE_UNAVAILABLE",
      "The live database has not been configured.",
    );
  return (runtime.carePrisma ??= new PrismaClient());
}
const localFile = () =>
  process.env.DEMO_STORE_PATH ||
  path.join(process.cwd(), ".data", "network-demo-v1.json");
async function fromFile(): Promise<State | null> {
  try {
    return {
      ...emptyState(),
      ...JSON.parse(await readFile(localFile(), "utf8")),
    };
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw e;
  }
}
async function lockedFile<T>(
  fn: (state: State) => Promise<T> | T,
  initialize = false,
): Promise<T> {
  const file = localFile();
  await mkdir(path.dirname(file), { recursive: true });
  const lock = file + ".lock";
  const until = Date.now() + 10000;
  while (true) {
    try {
      const handle = await open(lock, "wx", 0o600);
      await handle.close();
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (Date.now() > until)
        throw new DomainError(
          503,
          "STORE_BUSY",
          "The demo store is busy. Please retry.",
        );
      await new Promise((resolve) =>
        setTimeout(resolve, 15 + Math.random() * 25),
      );
    }
  }
  try {
    const existing = await fromFile();
    const state = existing ?? demoSeed();
    const result = await fn(state);
    if (!initialize || !existing) {
      const temporary = file + "." + randomUUID() + ".tmp";
      await writeFile(temporary, JSON.stringify(state), { mode: 0o600 });
      await rename(temporary, file);
    }
    return result;
  } finally {
    await rm(lock, { force: true });
  }
}
type Page = { after?: string; limit: number };
function tableFor(collection: Collection) {
  return Prisma.raw('care."' + tables[collection] + '"');
}

async function load(db: Db, collections: Collection[], ids?: string[]): Promise<State> {
  const state = emptyState();
  if (!collections.length) return state;

  // The reads are independent. Return them in one database round trip even
  // when the serverless connection pool has only one connection.
  const selections = collections.map((key) => {
    let condition = Prisma.empty;
    if (ids && ["forecasts", "holds", "events", "requests", "units", "keys"].includes(key)) {
      const identity =
        key === "units" ? Prisma.raw("id") : Prisma.raw("unit_id");
      condition = Prisma.sql`WHERE ${identity} IN (${Prisma.join(ids)})`;
    }
    return Prisma.sql`SELECT ${key}::text AS collection, data FROM ${tableFor(key)} ${condition}`;
  });
  const rows = await db.$queryRaw<{ collection: Collection; data: Row }[]>(
    Prisma.join(selections, " UNION ALL "),
  );
  for (const { collection, data } of rows) {
    (state[collection] as Row[]).push(data);
  }
  return state;
}
export async function readStore(
  collections: Collection[] = all,
): Promise<State> {
  if (isDemo()) return (await fromFile()) ?? lockedFile((s) => s, true);
  return load(client(), collections);
}
export async function publicStore(ids?: string[], page?: Page): Promise<State> {
  if (ids && !ids.length) return emptyState();
  if (isDemo()) return readStore();
  return client().$transaction(
    async (db) => {
      const rows = await db.$queryRaw<{ data: State["units"][number] }[]>`
        SELECT data FROM ${tableFor("units")}
        WHERE data->>'approved'='true' AND data->>'demo'='false'
          ${ids ? Prisma.sql`AND id IN (${Prisma.join(ids)})` : Prisma.empty}
          ${page?.after ? Prisma.sql`AND id > ${page.after}` : Prisma.empty}
        ORDER BY id LIMIT ${page?.limit ?? 200}
      `;
      const units = rows.map(({ data }) => data);
      if (!units.length) return emptyState();
      const state = await load(db, ["holds", "forecasts"], units.map((unit) => unit.id));
      state.units = units;
      return state;
    },
    { isolationLevel: "RepeatableRead" },
  );
}
async function save(
  db: Db,
  before: State,
  after: State,
  collections: Collection[],
) {
  for (const key of collections) {
    const table = tableFor(key);
    const previous = new Map<string, string>(
      (before[key] as Row[]).map((row) => [row.id, JSON.stringify(row)]),
    );
    for (const row of after[key] as Row[]) {
      const data = JSON.stringify(row);
      const unchanged = previous.get(row.id) === data;
      previous.delete(row.id);
      if (unchanged) continue;
      if (key === "units") {
        const unit = row as State["units"][number];
        if (unit.demo)
          throw new DomainError(
            400,
            "DEMO_FORBIDDEN",
            "Synthetic units cannot be saved in the live database.",
          );
        const hospital = JSON.stringify({
          id: unit.hospitalId,
          name: unit.hospitalName,
        });
        const branch = JSON.stringify({
          id: unit.branchId,
          hospitalId: unit.hospitalId,
          name: unit.branch,
        });
        await db.$executeRaw`INSERT INTO care."Hospital"(id,data) VALUES (${unit.hospitalId},${hospital}::jsonb) ON CONFLICT(id) DO NOTHING`;
        await db.$executeRaw`INSERT INTO care."Branch"(id,data) VALUES (${unit.branchId},${branch}::jsonb) ON CONFLICT(id) DO NOTHING`;
      }
      await db.$executeRaw(
        Prisma.sql`INSERT INTO ${table}(id,data) VALUES(${row.id},${data}::jsonb) ON CONFLICT(id) DO UPDATE SET data=excluded.data`,
      );
    }
    for (const id of previous.keys())
      await db.$executeRaw(Prisma.sql`DELETE FROM ${table} WHERE id=${id}`);
  }
}
export async function transact<T>(
  fn: (state: State) => Promise<T> | T,
  options: { unitId?: string; collections?: Collection[] } = {},
): Promise<T> {
  if (isDemo()) return lockedFile(fn);
  const collections = options.collections ?? all;
  return client().$transaction(
    async (db) => {
      // Global operations (membership revocation, mode/key changes, worker leases) exclude unit writers.
      // Independent unit writes take a shared gate plus their own row lock.
      if (options.unitId) {
        await db.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock_shared(2049751)`;
        await db.$queryRaw`SELECT id FROM care."ServiceUnit" WHERE id=${options.unitId} FOR UPDATE`;
      } else
        await db.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(2049751)`;
      const original = await load(
        db,
        collections,
        options.unitId ? [options.unitId] : undefined,
      );
      const working = structuredClone(original);
      const result = await fn(working);
      await save(db, original, working, collections);
      return result;
    },
    { maxWait: 5000, timeout: 15000 },
  );
}
