import { init, migrate } from "./db.js";
const pool = init(process.env.DATABASE_URL);
if (!process.env.ADMIN_EMAIL) throw Error("ADMIN_EMAIL required");
await migrate(process.env.ADMIN_EMAIL);
await pool.end();
