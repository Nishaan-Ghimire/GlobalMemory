import { z } from "zod";

import { ValidationError } from "@/server/errors";
import { readLimitedJson } from "./limits";

const fields = {
  name: z.string(),
  description: z.string().nullable().optional(),
};
const createSchema = z.object(fields).strict();
const updateSchema = createSchema.partial().refine(
  (value) => value.name !== undefined || value.description !== undefined,
  { message: "Provide a name or description to update" },
);

export async function readProjectInput(request: Request, mode: "create" | "update") {
  const body = await readLimitedJson(request);
  const result = (mode === "create" ? createSchema : updateSchema).safeParse(body);
  if (!result.success) {
    throw new ValidationError("Invalid project input", result.error.issues.map((issue) => issue.path.join(".") || issue.message));
  }
  return result.data;
}
