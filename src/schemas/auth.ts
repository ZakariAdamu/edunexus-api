import { z } from "zod";

export const bootstrapSchema = z.object({
	firstName: z
		.string({ message: "First name is required." })
		.trim()
		.min(1, "First name cannot be empty."),
	lastName: z
		.string({ message: "Last name is required." })
		.trim()
		.min(1, "Last name cannot be empty."),
	email: z
		.email("Please provide a valid email address.")
		.trim()
		.toLowerCase()
		.refine((v) => v !== "", { message: "Email is required." }),
	password: z
		.string({ message: "Password is required." })
		.min(8, "Password must be at least 8 characters long.")
		.max(128, "Password must not exceed 128 characters."),
	bootstrapSecret: z
		.string({ message: "Bootstrap secret is required." })
		.min(1, "Bootstrap secret cannot be empty."),
});

export const loginSchema = z.object({
	email: z
		.email()
		.transform((v) => v.toLowerCase().trim())
		.refine((v) => v !== "", { message: "Email is required." }),
	password: z
		.string()
		.refine((v) => v !== "", { message: "Password is required." }),
});

export const acceptInviteSchema = z.object({
	token: z
		.string()
		.refine((v) => v !== "", { message: "Invitation token cannot be empty." }),
	password: z
		.string()
		.refine((v) => v.length >= 8, {
			message: "Password must be at least 8 characters long.",
		})
		.refine((v) => v.length <= 128, {
			message: "Password must not exceed 128 characters.",
		}),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;
