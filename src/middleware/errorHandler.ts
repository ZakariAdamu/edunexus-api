import type { Request, Response } from "express";
import mongoose from "mongoose";
import { isHttpError } from "../lib/http-error.ts";
import { sendError } from "../lib/response.ts";

export const errorHandler = (err: Error, req: Request, res: Response) => {
	// 1. Custom application errors with explicit status codes
	if (isHttpError(err)) {
		return sendError(res, err.statusCode, err.message, err.details);
	}

	// 2. Mongoose invalid ObjectId (e.g., malformed /:id param)
	if (err instanceof mongoose.Error.CastError) {
		return sendError(res, 400, `Invalid ${err.path}: ${err.value}`);
	}

	// 3. Mongoose schema validation error
	if (err instanceof mongoose.Error.ValidationError) {
		const errors = Object.values(err.errors).map((e) => e.message);
		return sendError(res, 400, "Database validation failed.", { errors });
	}

	// 4. MongoDB duplicate key error (e.g., unique email conflict)
	if ((err as any).code === 11000) {
		const field = Object.keys((err as any).keyPattern || {})[0] || "field";
		return sendError(res, 409, `An account with that ${field} already exists.`);
	}

	// 5. Fallback for standard Error instances thrown in services
	console.error("Unhandled Error:", err);

	return sendError(
		res,
		500,
		process.env.NODE_ENV === "production"
			? "Internal server error."
			: err.message || "Internal server error.",
	);
};
