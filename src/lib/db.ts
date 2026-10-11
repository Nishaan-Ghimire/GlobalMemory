import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from "@/server/errors";

/** Never cache a server client globally: it carries one request's JWT/cookies. */
export async function getDb() {
  return createClient(await cookies());
}

export class DatabaseError extends Error {
  constructor(readonly code?: string) { super("Database request failed"); this.name = "DatabaseError"; }
}

export function checkError(error: { code?: string } | null) {
  if (!error) return;
  if (error.code === "PT409" || error.code === "40001") throw new ConflictError();
  if (error.code === "PT404" || error.code === "22P02") throw new NotFoundError("Resource");
  if (error.code === "PT403" || error.code === "42501") throw new ForbiddenError();
  if (error.code === "PT400" || error.code === "23514") throw new ValidationError("Invalid database input");
  throw new DatabaseError(error.code);
}

/** Keep snake_case confined to the database boundary. */
export function decode<T>(value: unknown): T {
  const convert = (input: unknown): unknown => {
    if (Array.isArray(input)) return input.map(convert);
    if (input && typeof input === "object") return Object.fromEntries(
      Object.entries(input).map(([key, item]) => {
        const field = key.replace(/_([a-z])/g, (_, letter: string) => letter.toUpperCase());
        if (["createdAt", "updatedAt", "revokedAt"].includes(field) && typeof item === "string") {
          const date = new Date(item);
          return [field, Number.isNaN(date.getTime()) ? item : date.toISOString()];
        }
        return [field, convert(item)];
      }),
    );
    return input;
  };
  return convert(value) as T;
}

export function dbResult<T>(result: { data: unknown; error: { code?: string } | null }): T {
  checkError(result.error);
  return decode<T>(result.data);
}
