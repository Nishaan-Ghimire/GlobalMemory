import { handleMcpRequest } from "@/server/mcp/handler";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// Leave time for the application deadline/cleanup before Vercel terminates work.
export const maxDuration = 30;
export const POST = handleMcpRequest;
export const GET = handleMcpRequest;
export const DELETE = handleMcpRequest;
export const OPTIONS = handleMcpRequest;
