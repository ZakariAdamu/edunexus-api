import type { Request, Response } from "express";
import mongoose from "mongoose";
import { isHttpError } from "../lib/http-error.ts";

export const errorHandler = (err: unknown, req: Request, res: Response) => {
	// 1. Handle HttpError instances cleanly
	if (isHttpError(err)) {
		return res.status(err.statusCode).json({
			status: "error",
			message: err.message,
			...(err.details !== undefined && { details: err.details }),
		});
	}

	// 2. Mongoose invalid ObjectId
	if (err instanceof mongoose.Error.CastError) {
		return res.status(400).json({
			status: "error",
			message: `Invalid ${err.path}: ${err.value}`,
		});
	}

	// 3. Mongoose validation error
	if (err instanceof mongoose.Error.ValidationError) {
		const details = Object.values(err.errors).map((e) => e.message);
		return res.status(400).json({
			status: "error",
			message: "Database validation failed.",
			details,
		});
	}

	// 4. MongoDB duplicate key error
	if (typeof err === "object" && err !== null && (err as any).code === 11000) {
		const field = Object.keys((err as any).keyPattern || {})[0] || "field";
		return res.status(409).json({
			status: "error",
			message: `An account with that ${field} already exists.`,
		});
	}

	// 5. Fallback 500 JSON error (prevents HTML error pages)
	console.error("Unhandled Error:", err);
	const fallbackMessage =
		err instanceof Error ? err.message : "Internal server error.";

	return res.status(500).json({
		status: "error",
		message:
			process.env.NODE_ENV === "production"
				? "Internal server error."
				: fallbackMessage,
	});
};
