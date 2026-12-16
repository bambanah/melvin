import { z } from "zod";

export const baseListQueryInput = z.object({
	limit: z.number().min(1).max(100).optional(),
	cursor: z.string().optional()
});
