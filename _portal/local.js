import EmbeddedPostgres from "embedded-postgres";
import { init, secret, migrate } from "./db.js";
import { existsSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
export async function local(port, folder) {
  const password = secret();
  const root = resolve(folder);
  mkdirSync(root, { recursive: true, mode: 0o700 });
  const db = new EmbeddedPostgres({
    databaseDir: root + "/pg",
    user: "postgres",
    password,
    port,
    authMethod: "scram-sha-256",
    postgresFlags: ["-h", "127.0.0.1", "-k", root],
    persistent: false,
    onLog: () => {},
  });
  if (existsSync(root + "/pg/PG_VERSION"))
    throw Error("Demo folder already in use. Use a new empty directory.");
  await db.initialise();
  await db.start();
  const pool = init(
    "postgres://postgres:" + password + "@127.0.0.1:" + port + "/postgres",
  );
  try {
    await migrate("nalini@example.test");
  } catch (e) {
    await db.stop();
    throw e;
  }
  return async () => {
    await pool.end();
    await db.stop();
  };
}
