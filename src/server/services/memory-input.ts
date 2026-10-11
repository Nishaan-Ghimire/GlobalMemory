import { z } from "zod";
import { ValidationError } from "@/server/errors";

export const memoryTypes = ["preference", "fact", "decision", "constraint", "progress"] as const;
export const memoryStatuses = ["proposed", "confirmed", "archived"] as const;
const fields = {
  projectId: z.string().min(1).nullable().optional(),
  type: z.enum(memoryTypes),
  content: z.string().trim().min(1).max(20000),
  tags: z.array(z.string().trim().min(1).max(80)).max(30).transform((tags) => [...new Set(tags)]).optional(),
  status: z.enum(memoryStatuses).optional(),
};
export const createMemorySchema = z.object({
  ...fields,
  sourceClient: z.string().trim().min(1).max(160).default("assistant"),
  sourceReference: z.string().trim().max(2000).nullable().optional(),
}).strict();
export const versionSchema = z.object({ expectedVersion: z.number().int().positive() }).strict();
export const updateMemorySchema = z.object({ ...fields }).partial().extend({
  expectedVersion: z.number().int().positive(),
}).strict().refine((input) => Object.keys(input).some((key) => key !== "expectedVersion"), "Provide a field to update");
export const memoryFilterSchema = z.object({
  type: z.enum(memoryTypes).optional(),
  status: z.enum(memoryStatuses).optional(),
  projectId: z.string().min(1).nullable().optional(),
  tag: z.string().trim().min(1).max(80).optional(),
  q: z.string().trim().max(200).optional(),
}).strict();
export type CreateMemoryInput = z.input<typeof createMemorySchema>;
export type UpdateMemoryInput = z.input<typeof updateMemorySchema>;
export type MemoryFilters = z.input<typeof memoryFilterSchema>;

export function validateMemoryInput<T extends z.ZodTypeAny>(schema: T, input: unknown): z.output<T> {
  const result = schema.safeParse(input);
  if (!result.success) throw new ValidationError("Invalid memory input", result.error.issues.map((issue) => `${issue.path.join(".")}: ${issue.message}`));
  return result.data;
}
