import type { Request, Response, NextFunction } from "express";
import type { ZodSchema} from "zod";
import { ZodError } from "zod";

// This middleware validates req.body against any Zod schema, strips unknown properties, and returns clean 400 Bad Request field-level error messages before your controller ever runs.

export const validate =
	(schema: ZodSchema) => (req: Request, res: Response, next: NextFunction) => {
		try {
			// Parse and replace req.body with sanitized/trimmed values from Zod
			req.body = schema.parse(req.body);
			next();
		} catch (error) {
			if (error instanceof ZodError) {
				return res.status(400).json({
					message: "Validation failed.",
					errors: error.issues.map((issue) => ({
						field: issue.path.join("."),
						message: issue.message,
					})),
				});
			}
			next(error);
		}
	};
