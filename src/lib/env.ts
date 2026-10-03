import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { safeErrorLog } from "@/server/safe-log";

/**
 * Loads `.env` into `process.env` before Prisma reads its schema.
 *
 * Next.js loads `.env` for the app runtime, but Prisma resolves
 * `env("DIRECT_DATABASE_URL")` when the client is constructed, and the value
 * is not always present in the process environment at that point — notably
 * when the dev server was started before `.env` existed, and under test
 * runners that do not go through Next's env loading.
 *
 * Hand-rolled rather than via `next/config` or `dotenv` so it has no
 * dependency and works identically in the app and in Vitest.
 *
 * Existing environment variables always win, so a real deployment's
 * environment is never overridden by a checked-out `.env`.
 */

let loaded = false;

function parseEnvFile(contents: string): Record<string, string> {
  const result: Record<string, string> = {};

  // Strip a UTF-8 BOM, which would otherwise become part of the first key.
  const lines = contents.replace(/^﻿/, "").split(/\r?\n/);

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) continue;

    const separator = trimmed.indexOf("=");
    if (separator === -1) continue;

    const key = trimmed.slice(0, separator).trim();
    if (!key) continue;

    let value = trimmed.slice(separator + 1).trim();

    // Strip matching surrounding quotes; unquoted values end at an inline comment.
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length > 1) ||
      (value.startsWith("'") && value.endsWith("'") && value.length > 1)
    ) {
      value = value.slice(1, -1);
    } else {
      const comment = value.indexOf(" #");
      if (comment !== -1) value = value.slice(0, comment).trim();
    }

    result[key] = value;
  }

  return result;
}

export function loadEnv(): void {
  if (loaded) return;
  loaded = true;

  for (const filename of [".env.local", ".env"]) {
    const path = resolve(process.cwd(), filename);
    if (!existsSync(path)) continue;

    try {
      const parsed = parseEnvFile(readFileSync(path, "utf8"));

      for (const [key, value] of Object.entries(parsed)) {
        // A real environment variable takes precedence over the file.
        if (process.env[key] === undefined) {
          process.env[key] = value;
        }
      }

      // Continue to .env for keys absent from .env.local. Existing values win.
    } catch (error) {
      safeErrorLog("environment_failure", error);
    }
  }
}
