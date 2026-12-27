import type { Request, Response, NextFunction, CookieOptions } from "express";
import {
	loginUser,
	refreshSession,
	logoutUser,
	getAuthenticatedUser,
	acceptUserInvite,
	bootstrapAdmin,
} from "../services/auth.ts";
import mongoose from "mongoose";

const isProd = process.env.NODE_ENV === "production";

export const getCookieOptions = (maxAgeMs: number): CookieOptions => ({
	httpOnly: true,
	secure: isProd,
	sameSite: isProd ? "none" : "lax",
	maxAge: maxAgeMs,
	// Share cookie across subdomains (e.g., ".yourdomain.com") if ROOT_DOMAIN is set
	...(isProd && process.env.ROOT_DOMAIN
		? { domain: `.${process.env.ROOT_DOMAIN}` }
		: {}),
});

// POST /api/auth/bootstrap: create your first & only Bootstrap Admin
export const bootstrap = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const { firstName, lastName, email, password, bootstrapSecret } = req.body;

		const metadata = {
			userAgent: req.get("user-agent"),
			ipAddress: req.ip,
		};

		const admin = await bootstrapAdmin(
			firstName,
			lastName,
			email,
			password,
			bootstrapSecret,
			metadata,
		);

		return res.status(201).json({
			message: "Initial admin created successfully.",
			admin,
		});
	} catch (error) {
		next(error);
	}
};

// POST /api/auth/login
export const login = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const { email, password } = req.body;
		const metadata = {
			userAgent: req.get("user-agent"),
			ipAddress: req.ip,
		};

		const { accessToken, refreshToken, user } = await loginUser(
			email,
			password,
			metadata,
		);

		res.cookie("accessToken", accessToken, getCookieOptions(15 * 60 * 1000));
		res.cookie(
			"refreshToken",
			refreshToken,
			getCookieOptions(7 * 24 * 60 * 60 * 1000),
		);

		return res.status(200).json({
			message: "Login successful.",
			user,
		});
	} catch (error) {
		next(error);
	}
};

// GET /api/auth/me
export const me = async (req: Request, res: Response, next: NextFunction) => {
	try {
		const authUser = req.user as any;
		const candidateId =
			typeof authUser === "string"
				? authUser
				: authUser?.userId || authUser?.id || authUser?._id;

		if (!candidateId || !mongoose.Types.ObjectId.isValid(candidateId)) {
			return res.status(401).json({
				status: "error",
				message:
					"Invalid token payload. Please log in again to issue a fresh token.",
			});
		}

		const user = await getAuthenticatedUser(String(candidateId));

		return res.status(200).json({ user });
	} catch (error) {
		next(error);
	}
};

// POST /api/auth/refresh
export const refresh = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const incomingRefreshToken = req.cookies?.refreshToken;
		if (!incomingRefreshToken) {
			return res.status(401).json({ message: "Refresh token missing." });
		}

		const metadata = {
			userAgent: req.get("user-agent"),
			ipAddress: req.ip,
		};

		const { accessToken, refreshToken } = await refreshSession(
			incomingRefreshToken,
			metadata,
		);

		res.cookie(
			"accessToken",
			accessToken,
			getCookieOptions(15 * 60 * 60 * 1000),
		);
		res.cookie(
			"refreshToken",
			refreshToken,
			getCookieOptions(7 * 24 * 60 * 60 * 1000),
		);

		return res.status(200).json({ message: "Session refreshed." });
	} catch (error) {
		next(error);
	}
};

// POST /api/auth/logout
export const logout = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const incomingRefreshToken = req.cookies?.refreshToken;
		const actorUserId = req.user?.userId;
		const metadata = {
			userAgent: req.get("user-agent"),
			ipAddress: req.ip,
		};
		await logoutUser(incomingRefreshToken, res, actorUserId, metadata);

		return res.status(200).json({ message: "Logged out successfully." });
	} catch (error) {
		next(error);
	}
};

// POST /api/auth/accept-invite
export const acceptInvite = async (
	req: Request,
	res: Response,
	next: NextFunction,
) => {
	try {
		const { token, password } = req.body;
		const metadata = {
			userAgent: req.get("user-agent"),
			ipAddress: req.ip,
		};
		const user = await acceptUserInvite(token, password, metadata);

		return res.status(200).json({
			message: "Account activated successfully. You may now log in.",
			user,
		});
	} catch (error) {
		next(error);
	}
};

// How the End-to-End Flow Connects

// 1. Admin Invites User: POST /api/users/invite calls createInvitedUser, creating a PENDING_INVITE user with inviteTokenHash and returning inviteToken.
// 2. User Activates Account: The user submits { token, password } to POST /api/auth/accept-invite, which hashes the incoming token, verifies it hasn't expired, hashes the chosen password with Argon2id, flips status to "ACTIVE", and deletes the invite token so it can never be reused.
// 3. User Logs In: POST /api/auth/login checks user.status === "ACTIVE" (blocking unactivated PENDING_INVITE accounts until step 2 is completed) and issues httpOnly access + refresh cookies.
