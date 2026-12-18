// Prisma resolves relative SQLite URLs from the schema directory.
// Create an absent database without truncating an existing experiment history.
import { closeSync, mkdirSync, openSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { config } from "dotenv";

config({ quiet: true });
const url = process.env.DATABASE_URL;
if (url?.startsWith("file:")) {
  const target = url.slice(5).split("?")[0];
  if (target && target !== ":memory:") {
    const file = resolve("prisma", target);
    mkdirSync(dirname(file), { recursive: true });
    closeSync(openSync(file, "a", 0o600));
  }
}
