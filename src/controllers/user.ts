import type { Request, Response, NextFunction } from "express";
import {
	createInvitedUser,
	modifyUserPermissions,
	fetchAdminDashboardMetrics,
} from "../services/user.ts";
import { UserRole, Permission } from "../types/auth.ts";

// POST /invite — Only Admins can create users.
export const inviteUser = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const { email, role, permissions } = req.body;
		const actorUserId = req.user!.userId;

		if (!email || !role) {
			return res.status(400).json({ message: "Email and role are required." });
		}

		if (!Object.values(UserRole).includes(role)) {
			return res.status(400).json({ message: "Invalid user role specified." });
		}

		const result = await createInvitedUser({
			email,
			role,
			permissions,
			actorUserId,
		});

		return res.status(201).json({
			message: "User invited successfully.",
			data: result,
		});
	} catch (error) {
		next(error);
	}
};

// PATCH /:id/permissions — Admin only.
export const updateUserPermissions = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const { id } = req.params;
		const { permissions } = req.body;
		const actorUserId = req.user!.userId;

		if (!Array.isArray(permissions)) {
			return res.status(400).json({
				message: "Permissions must be an array of valid permissions.",
			});
		}

		const validPermissions = Object.values(Permission);
		const hasInvalidPermission = permissions.some(
			(perm) => !validPermissions.includes(perm),
		);

		if (hasInvalidPermission) {
			return res
				.status(400)
				.json({ message: "One or more provided permissions are invalid." });
		}

		const updatedUser = await modifyUserPermissions(
			id as string,
			permissions,
			actorUserId,
		);

		return res.status(200).json({
			message: "User permissions updated.",
			data: updatedUser,
		});
	} catch (error) {
		next(error);
	}
};

// GET /admin-dashboard-data — Requires ADMIN_DASHBOARD_ACCESS permission.
export const getAdminDashboardData = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const metrics = await fetchAdminDashboardMetrics();

		return res.status(200).json({
			data: metrics,
		});
	} catch (error) {
		next(error);
	}
};
