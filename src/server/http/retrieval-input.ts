import { ValidationError } from "@/server/errors";

function number(params: URLSearchParams, key: string) {
  const value = params.get(key);
  if (value === null) return undefined;
  if (!/^\d+$/.test(value)) throw new ValidationError(`Invalid ${key}`, [key]);
  return Number(value);
}
export function readRetrievalOptions(params: URLSearchParams) {
  return {
    query: params.get("query") ?? "",
    ...(params.get("projectId") ? { projectId: params.get("projectId")! } : {}),
    ...(params.has("types") ? { types: params.get("types")!.split(",").map((type) => type.trim()).filter(Boolean) as ("preference" | "fact" | "decision" | "constraint" | "progress")[] } : {}),
    ...(params.has("tags") ? { tags: params.get("tags")!.split(",").map((tag) => tag.trim()).filter(Boolean) } : {}),
  };
}
export function readRetrievalLimit(params: URLSearchParams) { return number(params, "limit"); }
export function readContextLimit(params: URLSearchParams) { return number(params, "maxCharacters"); }
