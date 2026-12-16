import { local } from "./local.js";
import { run } from "./server.js";
import { secret } from "./db.js";
import { seed } from "./seed.js";
import { tmpdir } from "node:os";
import { mkdtempSync } from "node:fs";
import { join } from "node:path";
process.env.ORIGIN = "http://127.0.0.1:4173";
process.env.LINK_SECRET = secret();
const stop = await local(55887, mkdtempSync(join(tmpdir(), "nerds-")));
await seed();
const server = run(true);
for (const sig of ["SIGINT", "SIGTERM"])
  process.once(sig, async () => {
    server.close();
    await stop();
    process.exit();
  });
