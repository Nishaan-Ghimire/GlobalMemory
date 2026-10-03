import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, vi } from "vitest";

import { loadEnv } from "@/lib/env";
import { db } from "@/lib/db";

describe("env loading", () => {
  it("fills absent .env.local keys from .env", async () => {
    const directory = mkdtempSync(join(tmpdir(), "memory-hub-env-"));
    const original = process.env.MEMORY_HUB_ENV_FALLBACK;
    const cwd = vi.spyOn(process, "cwd").mockReturnValue(directory);
    try {
      delete process.env.MEMORY_HUB_ENV_FALLBACK;
      writeFileSync(join(directory, ".env.local"), "# Local overrides\n");
      writeFileSync(join(directory, ".env"), 'MEMORY_HUB_ENV_FALLBACK="fallback"\n');
      vi.resetModules();
      const fresh = await import("@/lib/env");
      fresh.loadEnv();
      expect(process.env.MEMORY_HUB_ENV_FALLBACK).toBe("fallback");
    } finally {
      cwd.mockRestore();
      if (original === undefined) delete process.env.MEMORY_HUB_ENV_FALLBACK;
      else process.env.MEMORY_HUB_ENV_FALLBACK = original;
      // Only removes the temporary directory created by this test.
      rmSync(directory, { recursive: true, force: true });
    }
  });
  it("populates DIRECT_DATABASE_URL from .env before Prisma constructs", () => {
    loadEnv();

    expect(process.env.DIRECT_DATABASE_URL).toBeTruthy();
    expect(process.env.DATABASE_URL).toBeTruthy();
    expect(process.env.BETTER_AUTH_SECRET).toBeTruthy();

    // The client must be constructible, which is what failed before.
    expect(db).toBeTruthy();
  });

  it("does not let .env override a real environment variable", async () => {
    expect(existsSync(".env")).toBe(true);

    const original = process.env.DATABASE_URL;
    process.env.DATABASE_URL = "postgresql://sentinel:keep@host:5432/db";

    try {
      // `loadEnv` is idempotent via a module-level flag, so a fresh import is
      // needed to exercise the precedence rule against a value that `.env`
      // also defines.
      vi.resetModules();
      const { loadEnv: freshLoadEnv } = await import("@/lib/env");
      freshLoadEnv();

      expect(process.env.DATABASE_URL).toBe("postgresql://sentinel:keep@host:5432/db");
    } finally {
      if (original === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = original;
      vi.resetModules();
    }
  });
});
