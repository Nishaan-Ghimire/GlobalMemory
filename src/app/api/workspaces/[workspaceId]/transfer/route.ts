import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/http/require-api-user";
import { errorResponse } from "@/server/http/responses";
import { MAX_TRANSFER_BYTES, readLimitedJson } from "@/server/http/limits";
import { validateMemoryInput } from "@/server/services/memory-input";
import { applyImport, exportMemories, previewImport } from "@/server/services/transfer";
type Context = { params: Promise<{ workspaceId: string }> };
const schema = z.object({ action: z.enum(["preview", "apply"]), document: z.unknown(), projectId: z.string().min(1).nullable().optional(), policy: z.enum(["skip_duplicates", "keep_both"]), previewToken: z.string().max(200).optional() }).strict();
export async function GET(request: Request, context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try {
    const scope = new URL(request.url).searchParams.get("projectId");
    const document = await exportMemories({ userId: guard.user.id, ...await context.params, ...(scope ? { projectId: scope === "general" ? null : scope } : {}) });
    return NextResponse.json(document, { headers: { "Content-Disposition": 'attachment; filename="global-memory-v1.json"', "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
export async function POST(request: Request, context: Context) {
  const guard = await requireApiUser(); if ("response" in guard) return guard.response;
  try {
    const { action, previewToken, ...input } = validateMemoryInput(schema, await readLimitedJson(request, MAX_TRANSFER_BYTES));
    const scope = { userId: guard.user.id, ...await context.params, ...input, document: input.document };
    const result = action === "preview" ? await previewImport(scope) : await applyImport({ ...scope, previewToken: previewToken ?? "" });
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return errorResponse(error); }
}
