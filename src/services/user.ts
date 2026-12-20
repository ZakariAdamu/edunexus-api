import crypto from "crypto";
import { User } from "../models/user.ts";
import { RefreshSession } from "../models/refreshSession.ts";
import type { UserRole, Permission } from "../types/auth.ts";
import { HttpError } from "../lib/http-error.ts";
import { logActivity } from "./activityLog.service.ts";
import mongoose from "mongoose";
import { ActivityAction } from "../models/activityLogs.ts";

interface InviteUserInput {
	email: string;
	role: UserRole;
	permissions?: Permission[];
	actorUserId: string;
}

const INVITE_TTL_MS = 48 * 60 * 60 * 1000; // 48 hours

export const createInvitedUser = async ({
	email,
	role,
	permissions = [],
	actorUserId,
}: InviteUserInput) => {
	const normalizedEmail = email.toLowerCase().trim();

	const existingUser = await User.exists({ email: normalizedEmail });
	if (existingUser) {
		throw new HttpError(409, "A user with this email already exists.");
	}

	// Generate raw token to send in the invite email, and hash it for DB storage
	const rawInviteToken = crypto.randomBytes(32).toString("hex");
	const inviteTokenHash = crypto
		.createHash("sha256")
		.update(rawInviteToken)
		.digest("hex");

	const user = await User.create({
		email: normalizedEmail,
		role,
		permissions,
		status: "PENDING_INVITE",
		inviteTokenHash,
		inviteExpiresAt: new Date(Date.now() + INVITE_TTL_MS),
	});

	// Log user invitation attributed to the Admin who sent it
	await logActivity({
		userId: new mongoose.Types.ObjectId(actorUserId),
		action: ActivityAction.CREATE_USER,
		description: `Invited user ${user.email} with role ${user.role}`,
		resourceType: "User",
		resourceId: user._id.toString(),
		metadata: {
			invitedEmail: user.email,
			assignedRole: user.role,
			assignedPermissions: user.permissions,
		},
	});

	return {
		user: {
			id: user._id.toString(),
			email: user.email,
			role: user.role,
			permissions: user.permissions,
			status: user.status,
		},
		inviteToken: rawInviteToken, // Pass this to your email service (do not store raw)
	};
};

export const modifyUserPermissions = async (
	targetUserId: string,
	permissions: Permission[],
	actorUserId: string,
) => {
	const user = await User.findByIdAndUpdate(
		targetUserId,
		{ $set: { permissions } },
		{ new: true, runValidators: true },
	);

	if (!user) {
		throw new HttpError(404, "Target user not found.");
	}

	// Log permission change attributed to the Admin/authorized Teacher
	await logActivity({
		userId: new mongoose.Types.ObjectId(actorUserId),
		action: ActivityAction.UPDATE_USER,
		description: `Updated permissions for user ${user.email}`,
		resourceType: "User",
		resourceId: user._id.toString(),
		metadata: {
			targetEmail: user.email,
			targetRole: user.role,
			updatedPermissions: user.permissions,
		},
	});

	return {
		id: user._id.toString(),
		email: user.email,
		role: user.role,
		permissions: user.permissions,
	};
};

export const fetchAdminDashboardMetrics = async () => {
	const [
		totalUsers,
		activeUsers,
		pendingInvites,
		activeSessions,
		roleBreakdown,
	] = await Promise.all([
		User.countDocuments(),
		User.countDocuments({ status: "ACTIVE" }),
		User.countDocuments({ status: "PENDING_INVITE" }),
		RefreshSession.countDocuments({
			revokedAt: null,
			expiresAt: { $gt: new Date() },
		}),
		User.aggregate([{ $group: { _id: "$role", count: { $sum: 1 } } }]),
	]);

	return {
		totalUsers,
		activeUsers,
		pendingInvites,
		activeSessions,
		roleBreakdown,
	};
};
