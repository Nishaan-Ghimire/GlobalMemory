import { getMcpConfig } from "@/server/mcp/config";
import { getSupabaseConfig } from "@/utils/supabase/config";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Configuration/liveness only; no credentials, database contents or write probes. */
export function GET() {
  try {
    getMcpConfig();
    getSupabaseConfig();
    return Response.json({ status: "ok", service: "global-memory" }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return Response.json({ status: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
