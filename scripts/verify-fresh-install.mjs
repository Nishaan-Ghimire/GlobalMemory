import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, readFile, writeFile, rm } from "node:fs/promises";
import { resolve, relative, isAbsolute } from "node:path";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";
const require = createRequire(import.meta.url);
const root = process.cwd();
const suffix = randomUUID().replaceAll("-", "");
const databaseName = "memory_hub_fresh_" + suffix;
const directory = resolve(root, ".fresh-install-" + suffix);
const rel = relative(root, directory);
assert.ok(!rel.startsWith("..") && !isAbsolute(rel));
const db = new PrismaClient();
const url = new URL(process.env.DIRECT_DATABASE_URL);
url.pathname = "/" + databaseName;
const port = process.env.FRESH_INSTALL_PORT ?? "3116";
const origin = "http://localhost:" + port;
const env = { ...process.env, DATABASE_URL: url.toString(), DIRECT_DATABASE_URL: url.toString(), BETTER_AUTH_URL: origin, BETTER_AUTH_TRUSTED_ORIGINS: origin };
let databaseCreated = false, directoryCreated = false, server;
async function run(script, args) {
  await new Promise((resolveRun, reject) => {
    const child = spawn(process.execPath, [script, ...args], { env, stdio: "inherit" });
    child.once("error", reject); child.once("exit", (code) => code === 0 ? resolveRun() : reject(new Error("Fresh-install check command failed")));
  });
}
try {
  assert.ok(/^memory_hub_fresh_[a-f0-9]{32}$/.test(databaseName));
  await db.$executeRawUnsafe(`CREATE DATABASE "${databaseName}" TEMPLATE template0`); databaseCreated = true;
  await run(require.resolve("prisma/build/index.js"), ["migrate", "deploy"]);
  await mkdir(directory); directoryCreated = true;
  const schema = (await readFile("prisma/schema.prisma", "utf8")).replace('provider = "prisma-client-js"', 'provider = "prisma-client-js"\n  output = "./client"');
  await writeFile(resolve(directory, "schema.prisma"), schema);
  await run(require.resolve("prisma/build/index.js"), ["generate", "--schema", resolve(directory, "schema.prisma")]);
  // Generate in a unique fixture directory to avoid replacing DLLs used by dev apps.
  server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "start", "--port", port], { env, stdio: "ignore" });
  let startupError;
  server.once("error", (error) => { startupError = error; });
  let ready = false;
  for (let attempt = 0; attempt < 60; attempt++) {
    if (startupError || server.exitCode !== null) throw new Error("Fresh-install server failed to start");
    try { if ((await fetch(origin + "/sign-in")).ok) { ready = true; break; } } catch { /* wait for startup */ }
    await new Promise((resolveWait) => setTimeout(resolveWait, 500));
  }
  assert.ok(ready, "Fresh-install server did not become ready");
  await run(resolve(root, "scripts/verify-phase5.mjs"), [origin]);
  console.log("PASS: empty PostgreSQL database, all checked-in migrations, isolated Prisma client generation, production startup, signup/workspace/project/memory onboarding, two-client workflow, and Phase 5 HTTP checks. Docker startup itself was not tested.");
} finally {
  if (server && server.exitCode === null) {
    const stopped = new Promise((resolveStop) => server.once("exit", resolveStop));
    server.kill(); await stopped;
  }
  // Only a unique database and directory created successfully by this run are
  // removed. Existing app databases, tables, data, and files are never reset.
  if (databaseCreated) await db.$executeRawUnsafe(`DROP DATABASE "${databaseName}" WITH (FORCE)`);
  await db.$disconnect();
  if (directoryCreated) await rm(directory, { recursive: true });
}
