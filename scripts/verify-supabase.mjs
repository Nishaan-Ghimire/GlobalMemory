import { createClient } from "@supabase/supabase-js";
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
if (!url || !key) {
  process.stderr.write("Missing public Supabase configuration. Load .env.local first.\n");
  process.exitCode = 1;
} else {
  try {
    const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const table = await db.from("workspace").select("id").limit(1);
    if (table.status === 0) throw new Error("network");
    if (table.error?.code === "PGRST205" || table.error?.code === "42P01") {
      process.stderr.write("Supabase is reachable, but the app schema is missing. Apply supabase/migrations/20261004070000_supabase_native.sql in SQL Editor.\n");
      process.exitCode = 1;
    } else if (table.error?.code !== "42501") {
      process.stderr.write("Could not verify anonymous table denial. Check project configuration and grants.\n");
      process.exitCode = 1;
    } else {
      const result = await db.rpc("assistant_tool", { p_secret: "invalid", p_tool: "get_memory", p_input: {} });
      if (result.error?.code !== "PT401") {
        process.stderr.write("Capability RPC missing or not rejecting invalid tokens. Apply/review the migration.\n");
        process.exitCode = 1;
      } else process.stdout.write("Supabase is reachable; anonymous table access and invalid assistant credentials are denied. Test signup/confirmation/signin next.\n");
    }
  } catch {
    process.stderr.write("Unable to reach Supabase. Check the public URL/key and network access.\n");
    process.exitCode = 1;
  }
}
