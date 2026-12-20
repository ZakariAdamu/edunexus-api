import type { Request, Response, NextFunction } from "express";
import { jwtVerify } from "jose";
import type { AuthUserPayload } from "../types/auth.ts";
import { sendError } from "../lib/response.ts";

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET!);

export const authenticate = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		// 1. Extract token from httpOnly cookie or Bearer header
		const cookieToken = req.cookies?.accessToken;
		const authHeader = req.headers.authorization;
		const bearerToken = authHeader?.startsWith("Bearer ")
			? authHeader.slice(7)
			: undefined;

		const token = cookieToken || bearerToken;

		if (!token) {
			return sendError(res, 401, "Authentication required. Please log in.");
		}

		// 2. Verify JWT signature and expiration
		const { payload } = await jwtVerify(token, JWT_SECRET);

		req.user = {
			userId: String(payload.userId || payload.sub || payload.id),
			role: payload.role as AuthUserPayload["role"],
		};

		next();
	} catch {
		// Normalize jose JWT errors into a 401 Unauthorized response
		return sendError(res, 401, "Invalid or expired access token.");
	}
};
