import * as z from "zod";

// ====================== CLASS MANAGEMENT SCHEMAS ======================

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/);

export const createClassSchema = z
	.object({
		name: z.string().trim().min(1).max(100),
		academicYear: objectIdSchema,
		classTeacher: objectIdSchema.optional(),
		subjects: z.array(objectIdSchema).default([]),
		students: z.array(objectIdSchema).default([]),
		capacity: z.number().int().positive().optional(),
	})
	.superRefine((value, ctx) => {
		if (new Set(value.students).size !== value.students.length) {
			ctx.addIssue({
				code: "custom",
				message: "Students must not contain duplicates",
				path: ["students"],
			});
		}
	});
