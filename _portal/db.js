import pg from "pg";
import { readFileSync } from "node:fs";
import { randomBytes, createHash } from "node:crypto";
export const secret = () => randomBytes(32).toString("hex");
export const hash = (x) => createHash("sha256").update(x).digest("hex");
pg.types.setTypeParser(1082, (x) => x);
let pool;
export function init(url) {
  if (!url) throw Error("DATABASE_URL required");
  pool = new pg.Pool({
    connectionString: url,
    max: 6,
    connectionTimeoutMillis: 15000,
  });
  return pool;
}
export async function tx(fn) {
  const client = await pool.connect();
  const q = async (sql, ...args) => (await client.query(sql, args)).rows;
  try {
    await q("begin");
    await q("set local search_path=network,pg_catalog");
    const result = await fn(q);
    await q("commit");
    return result;
  } catch (err) {
    await q("rollback");
    throw err;
  } finally {
    client.release();
  }
}
// Only the trusted server can set an authenticated identity or perform mutations.
export async function scoped(q, id, fn) {
  await q("select set_config('network.actor',$1,true)", id);
  await q("set local role nn_reader");
  const result = await fn();
  await q("reset role");
  return result;
}
export async function migrate(admin) {
  await tx(async (q) => {
    const [state] = await q(
      "select to_regclass('network.accounts') as installed",
    );
    if (!state.installed)
      await q(
        readFileSync(new URL("migrations/001.sql", import.meta.url), "utf8"),
      );
    if (
      !(
        await q(
          "select from information_schema.columns where table_schema='network' and table_name='bookings' and column_name='replaces'",
        )
      ).length
    )
      await q(
        readFileSync(new URL("migrations/002.sql", import.meta.url), "utf8"),
      );
    await q(
      readFileSync(new URL("migrations/003.sql", import.meta.url), "utf8"),
    );
    await q(
      "insert into accounts(name,email,role) values('Nalini',$1,'admin') on conflict do nothing",
      admin.toLowerCase(),
    );
  });
}
