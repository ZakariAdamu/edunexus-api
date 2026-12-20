import type { Request, Response, NextFunction } from "express";
import { User } from "../models/user.ts";
import type { Permission } from "../types/auth.ts";
import { UserRole } from "../types/auth.ts";
import { sendError } from "../lib/response.ts";

// Role-based guard: e.g. authorize(UserRole.ADMIN)
export const authorize =
	(...allowedRoles: UserRole[]) =>
	(req: Request, res: Response, next: NextFunction) => {
		if (!req.user) {
			return sendError(res, 401, "Authentication required.");
		}

		if (!allowedRoles.includes(req.user.role)) {
			return sendError(
				res,
				403,
				"Forbidden: You do not have the required role.",
			);
		}

		next();
	};

// Permission-based guard: e.g. requirePermission(Permission.MANAGE_PERMISSIONS)
export const requirePermission =
	(...requiredPermissions: Permission[]) =>
	async (req: Request, res: Response, next: NextFunction) => {
		try {
			if (!req.user) {
				return sendError(res, 401, "Authentication required.");
			}

			// Admins bypass granular permission checks automatically
			if (req.user.role === UserRole.ADMIN) {
				return next();
			}

			// Fetch live permissions & status from MongoDB so revoked permissions take effect immediately
			const user = await User.findById(req.user.userId)
				.select("permissions status")
				.lean();

			if (!user || user.status !== "ACTIVE") {
				return sendError(res, 403, "Account is inactive or not found.");
			}

			const hasAllPermissions = requiredPermissions.every((perm) =>
				user.permissions?.includes(perm),
			);

			if (!hasAllPermissions) {
				return sendError(
					res,
					403,
					"Forbidden: Missing required permissions for this action.",
				);
			}

			next();
		} catch (error) {
			next(error);
		}
	};
