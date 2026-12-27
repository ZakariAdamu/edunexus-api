import argon2 from "argon2";
import crypto from "crypto";
import { SignJWT } from "jose";
import type { Response } from "express";
import { User } from "../models/user.ts";
import type { ISessionMetadata } from "../models/refreshSession.ts";
import { RefreshSession } from "../models/refreshSession.ts";
import { UserRole } from "../types/auth.ts";
import { HttpError } from "../lib/http-error.ts";
import { ActivityAction } from "../models/activityLogs.ts";
import { logActivity } from "./activityLog.service.ts";
import mongoose from "mongoose";

const JWT_SECRET = new TextEncoder().encode(process.env.JWT_SECRET!);
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

const hashToken = (token: string): string =>
	crypto.createHash("sha256").update(token).digest("hex");

const generateOpaqueToken = (): string =>
	crypto.randomBytes(64).toString("hex");

// ============================================================================
// 1. BOOTSTRAP ADMIN: This is a one-time function to create the initial Admin account.
// ============================================================================
export const bootstrapAdmin = async (
	firstName: string,
	lastName: string,
	email: string,
	password: string,
	bootstrapSecret: string,
	metadata: ISessionMetadata = {},
) => {
	// Verify one-time bootstrap authorisation. -> 403 Forbidden
	const expectedSecret = process.env.BOOTSTRAP_ADMIN_SECRET;
	if (
		!expectedSecret ||
		!bootstrapSecret ||
		bootstrapSecret.length !== expectedSecret.length ||
		!crypto.timingSafeEqual(
			Buffer.from(bootstrapSecret),
			Buffer.from(expectedSecret),
		)
	) {
		throw new HttpError(403, "Invalid or missing bootstrap authorization.");
	}

	// Ensure no Admin already exists. -> 409 Conflict
	const existingAdmin = await User.exists({ role: UserRole.ADMIN });
	if (existingAdmin) {
		throw new HttpError(409, "Admin account already exists.");
	}

	// Hash password using Argon2id.
	// Create initial Admin.
	const admin = await User.create({
		firstName: firstName.toLowerCase().trim(),
		lastName: lastName.toLowerCase().trim(),
		email: email.toLowerCase().trim(),
		passwordHash: await argon2.hash(password, {
			type: argon2.argon2id,
		}),
		role: UserRole.ADMIN,
		status: "ACTIVE",
	});

	// Log bootstrap Admin creation (self-attributed since no prior user existed)
	await logActivity({
		userId: admin._id,
		action: ActivityAction.CREATE_BOOTSTRAP_ADMIN,
		description: `Bootstrapped initial Admin account (${admin.email})`,
		resourceType: "User",
		resourceId: admin._id.toString(),
		metadata: {
			fullName: admin.firstName + admin.lastName,
			email: admin.email,
			role: admin.role,
			ip: metadata.ipAddress,
			userAgent: metadata.userAgent,
			isBootstrap: true,
		},
	});

	return {
		id: admin._id,
		email: admin.email,
		role: admin.role,
		createdAt: admin.createdAt,
	};
};

// ============================================================================
// 2. LOGIN USER: This is the main function to authenticate a user.
// ============================================================================
export const loginUser = async (
	email: string,
	password: string,
	metadata: ISessionMetadata = {},
) => {
	// Find user by email. -> 401 Unauthorized (generic message prevents email enumeration)
	const user = await User.findOne({ email: email.toLowerCase().trim() }).select(
		"+passwordHash",
	);
	if (!user) {
		throw new HttpError(401, "Invalid email or password.");
	}

	// Compare password hash.
	const isPasswordValid = await argon2.verify(user.passwordHash, password);
	if (!isPasswordValid) {
		throw new HttpError(401, "Invalid email or password.");
	}

	// Check account status -> 403 Forbidden
	if (user.status === "PENDING_INVITE") {
		throw new HttpError(
			403,
			"Account setup incomplete. Please accept your invitation first.",
		);
	}

	if (user.status !== "ACTIVE") {
		throw new HttpError(403, "Account is suspended or inactive.");
	}

	// Create access (JWT) and refresh (opaque) tokens.
	const accessToken = await new SignJWT({
		userId: user._id.toString(),
		role: user.role,
	})
		.setProtectedHeader({ alg: "HS256" })
		.setExpirationTime("15m")
		.sign(JWT_SECRET);

	const rawRefreshToken = generateOpaqueToken();

	// Create refresh session.
	const session = await RefreshSession.create({
		userId: user._id,
		tokenHash: hashToken(rawRefreshToken),
		expiresAt: new Date(Date.now() + REFRESH_TTL_MS),
		metadata,
	});

	// Log successful login (works for Admin, Teacher, Student, etc.)
	await logActivity({
		userId: user._id,
		action: ActivityAction.BOOTSTRAP_ADMIN_LOGIN,
		description: `User with email ${user.email} logged in`,
		resourceType: "User",
		resourceId: user._id.toString(),
		metadata: {
			email: user.email,
			role: user.role,
			ip: metadata.ipAddress,
			userAgent: metadata.userAgent,
			sessionId: session._id.toString(),
		},
	});

	return {
		accessToken,
		refreshToken: rawRefreshToken,
		sessionId: session._id.toString(),
		user: {
			id: user._id.toString(),
			email: user.email,
			role: user.role,
		},
	};
};

// ============================================================================
// 3. REFRESH SESSION (With Rotation & Reuse Detection)
// ============================================================================
export const refreshSession = async (
	incomingRefreshToken: string,
	metadata?: ISessionMetadata,
) => {
	const incomingHash = hashToken(incomingRefreshToken);

	// 1. Check if the incoming token matches an active session
	const session = await RefreshSession.findOne({
		tokenHash: incomingHash,
	}).populate("userId");

	// 2. REUSE DETECTION: If not found as current token, check if it was an old rotated token
	if (!session) {
		const compromisedSession = await RefreshSession.findOne({
			previousTokenHashes: incomingHash,
		});

		if (compromisedSession) {
			// A previously rotated token was replayed! Revoke this session (and optionally all user sessions).
			if (!compromisedSession.revokedAt) {
				compromisedSession.revokedAt = new Date();
				await compromisedSession.save();
			}
			throw new HttpError(
				401,
				"Refresh token reuse detected. Session has been revoked.",
			);
		}

		throw new HttpError(401, "Invalid refresh token.");
	}

	// 3. Validate expiry and revocation status
	if (session.revokedAt || session.expiresAt <= new Date()) {
		throw new HttpError(401, "Session has expired or been revoked.");
	}

	const user = session.userId as any;
	if (!user || user.status !== "ACTIVE") {
		throw new HttpError(403, "User account is inactive or suspended.");
	}

	// 4. Rotate refresh token
	const newRawRefreshToken = generateOpaqueToken();
	const newTokenHash = hashToken(newRawRefreshToken);

	// Move the used hash into history for reuse detection, and set the new hash
	session.previousTokenHashes.push(incomingHash);
	session.tokenHash = newTokenHash;
	session.expiresAt = new Date(Date.now() + REFRESH_TTL_MS);

	if (metadata) {
		session.metadata = { ...session.metadata, ...metadata };
	}

	await session.save();

	// 5. Issue new access token
	const newAccessToken = await new SignJWT({
		userId: user._id,
		role: user.role,
	})
		.setProtectedHeader({ alg: "HS256" })
		.setExpirationTime("15m")
		.sign(JWT_SECRET);

	return {
		accessToken: newAccessToken,
		refreshToken: newRawRefreshToken,
	};
};

// ============================================================================
// 4. LOGOUT USER
// ============================================================================
export const logoutUser = async (
	incomingRefreshToken: string | undefined,
	res: Response,
	actorUserId?: string,
	metadata: ISessionMetadata = {},
) => {
	let resolvedUserId: mongoose.Types.ObjectId | undefined = actorUserId
		? new mongoose.Types.ObjectId(actorUserId)
		: undefined;
	let sessionId: string | undefined;

	// Revoke current refresh session by token hash.
	if (incomingRefreshToken) {
		const revokedSession = await RefreshSession.findOneAndUpdate(
			{ tokenHash: hashToken(incomingRefreshToken), revokedAt: null },
			{ revokedAt: new Date() },
			{ new: true },
		);

		if (revokedSession) {
			resolvedUserId = revokedSession.userId;
			sessionId = revokedSession._id.toString();
		}
	}

	// Log logout event if we have a valid user ID
	if (resolvedUserId) {
		await logActivity({
			userId: resolvedUserId,
			action: ActivityAction.LOGOUT,
			description: "User logged out",
			resourceType: "User",
			resourceId: resolvedUserId.toString(),
			metadata: {
				ip: metadata.ipAddress,
				userAgent: metadata.userAgent,
				sessionId,
			},
		});
	}

	// Clear authentication cookies.
	const isProd = process.env.NODE_ENV === "production";

	res.clearCookie("accessToken", {
		httpOnly: true,
		secure: isProd,
		sameSite: "strict",
	});
	res.clearCookie("refreshToken", {
		httpOnly: true,
		secure: isProd,
		sameSite: "strict",
	});
};

// ============================================================================
// 5. GET AUTHENTICATED USER
// ============================================================================
export const getAuthenticatedUser = async (userId: string) => {
	// Retrieve current user profile & Exclude password and sensitive fields.
	const user = await User.findById(userId).select("-password -__v").lean();

	if (!user) {
		throw new HttpError(404, "User not found.");
	}

	return {
		id: user._id,
		firstName: user.firstName,
		lastName: user.lastName,
		email: user.email,
		role: user.role,
		permission: user.permissions,
		status: user.status,
		createdAt: user.createdAt,
		updatedAt: user.updatedAt,
	};
};

// =======================================================================
// 6. ACCEPT USER INVITE: For TEACHERS, STUDENTS, and PARENTS
// =======================================================================

export const acceptUserInvite = async (
	rawToken: string,
	newPassword: string,
	metadata: ISessionMetadata = {},
) => {
	const inviteTokenHash = crypto
		.createHash("sha256")
		.update(rawToken)
		.digest("hex");

	// Explicitly select inviteTokenHash since select: false is set on the schema
	const user = await User.findOne({
		inviteTokenHash,
		inviteExpiresAt: { $gt: new Date() },
		status: "PENDING_INVITE",
	}).select("+inviteTokenHash");

	if (!user) {
		throw new HttpError(400, "Invalid or expired invitation token.");
	}

	user.passwordHash = await argon2.hash(newPassword, {
		type: argon2.argon2id,
	});
	user.status = "ACTIVE";
	user.inviteTokenHash = undefined;
	user.inviteExpiresAt = undefined;

	await user.save();

	// Log account activation
	await logActivity({
		userId: user._id,
		action: ActivityAction.UPDATE_USER,
		description: `User ${user.email} accepted invitation and activated account`,
		resourceType: "User",
		resourceId: user._id.toString(),
		metadata: {
			email: user.email,
			role: user.role,
			ip: metadata.ipAddress,
			userAgent: metadata.userAgent,
		},
	});

	return {
		id: user._id.toString(),
		email: user.email,
		role: user.role,
	};
};
