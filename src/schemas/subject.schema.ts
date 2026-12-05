import * as z from "zod";

const objectIdSchema = z.string().regex(/^[a-fA-F0-9]{24}$/);

export const createSubjectSchema = z
	.object({
		name: z.string().trim().min(1).max(100),
		code: z.string().trim().min(1).max(30),
		teacher: z.array(objectIdSchema).default([]),
		isActive: z.boolean().optional(),
	})
	.superRefine((value, ctx) => {
		if (new Set(value.teacher).size !== value.teacher.length) {
			ctx.addIssue({
				code: "custom",
				message: "Teachers must not contain duplicates",
				path: ["teacher"],
			});
		}
	});

export const updateSubjectSchema = z
	.object({
		name: z.string().trim().min(1).max(100).optional(),
		code: z.string().trim().min(1).max(30).optional(),
		teacher: z.array(objectIdSchema).optional(),
		isActive: z.boolean().optional(),
	})
	.refine((value) => Object.keys(value).length > 0, {
		message: "At least one field must be provided",
	})
	.superRefine((value, ctx) => {
		if (value.teacher && new Set(value.teacher).size !== value.teacher.length) {
			ctx.addIssue({
				code: "custom",
				message: "Teachers must not contain duplicates",
				path: ["teacher"],
			});
		}
	});
