import type { Request, Response } from "express";
import mongoose from "mongoose";
import { sendError, sendSuccess } from "../lib/response.ts";
import type { AuthRequest } from "../middleware/auth.ts";
import {
	clearAuthCookies,
	createAuthTokens,
	extractCookieToken,
	REFRESH_TOKEN_COOKIE,
	setAuthCookies,
	verifyToken,
} from "../utils/jwt.ts";
import * as z from "zod";
import { logActivity } from "../services/activityLog.service.ts";
import { ActivityAction } from "../models/activityLogs.ts";
import {
	sendVerificationEmail,
	transporter,
} from "../services/email.service.ts";
import User, { UserRole } from "../models/user.ts";
import {
	loginSchema,
	resendCodeSchema,
	signupSchema,
	updateUserSchema,
	verifyEmailSchema,
} from "../schemas/user.schema.ts";
import { generateVerificationCode } from "../utils/verificationCode.ts";
import { mapZodIssues } from "../lib/validation.ts";
import { toSafeUser } from "../utils/userSerialization.ts";

// 1. ===================== USER REGISTER / SIGNUP ======================
export const registerUser = async (req: AuthRequest, res: Response) => {
	transporter.verify((err) => {
		if (err) {
			console.error("SMTP verify failed:", err);
		}
	});
	try {
		const validated = signupSchema.parse(req.body);
		const actor = req.user;

		if (!actor) {
			return sendError(res, 401, "Authentication required");
		}
		if (
			actor.role !== UserRole.ADMIN &&
			validated.role !== UserRole.STUDENT &&
			validated.role !== UserRole.PARENT
		) {
			return sendError(res, 403, "You are not allowed to assign this role");
		}

		const existingUser = await User.findOne({ email: validated.email });

		if (existingUser) {
			return sendError(res, 409, "Email already in use");
		}

		const verificationCode = generateVerificationCode();
		const expiresAt = new Date(Date.now() + 2 * 60 * 1000);

		const user = await new User({
			name: validated.name,
			email: validated.email,
			password: validated.password,
			role: validated.role,
			studentClass: validated.studentClass,
			verificationCode,
			verificationCodeExpires: expiresAt,
			teacherSubjects: validated.teacherSubjects,
			isActive: validated.isActive,
			refreshTokenVersion: 0,
		});

		await user.save();

		try {
			await sendVerificationEmail(user.email, verificationCode);
		} catch (emailError) {
			await User.deleteOne({ _id: user._id });
			console.error("Verification email delivery failed:", emailError);
			throw emailError;
		}

		await logActivity({
			userId: user._id,
			action: ActivityAction.CREATE_USER,
			description: `User ${user.name} registered with role ${user.role}`,
			resourceType: "User",
			resourceId: user._id.toString(),
			metadata: { role: user.role, ip: req.ip },
		});

		return sendSuccess(res, 201, `User signed up. Please verify your email.`, {
			user: toSafeUser(user),
		});
	} catch (error: unknown) {
		if (error instanceof z.ZodError) {
			return sendError(res, 400, "Validation error", {
				errors: mapZodIssues(error),
			});
		}
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 2. ====================== VERIFY EMAIL ======================
export async function verifyEmail(req: Request, res: Response) {
	try {
		const { email, code } = verifyEmailSchema.parse(req.body);
		const user = await User.findOne({ email }).select(
			"+verificationCode +verificationCodeExpires",
		);

		if (!user) return sendError(res, 404, "User not found");
		if (user.isVerified)
			return sendError(res, 400, "Email is already verified");
		if (!user.verificationCode || user.verificationCode !== code) {
			return sendError(res, 400, "Invalid verification code");
		}
		if (
			!user.verificationCodeExpires ||
			new Date() > user.verificationCodeExpires
		) {
			return sendError(res, 400, "Verification code has expired");
		}

		user.isVerified = true;
		user.verificationCode = null;
		user.verificationCodeExpires = undefined;
		await user.save();

		return sendSuccess(
			res,
			200,
			"Email verified successfully. You can now log in.",
			null,
		);
	} catch (error: unknown) {
		if (error instanceof z.ZodError) {
			return sendError(res, 422, "Validation failed", {
				fields: mapZodIssues(error),
			});
		}
		return sendError(
			res,
			400,
			error instanceof Error ? error.message : "Verification failed",
		);
	}
}

// 3. ================ RESEND VERIFICATION CODE ======================
export async function resendVerificationCode(req: Request, res: Response) {
	try {
		const { email } = resendCodeSchema.parse(req.body);
		const user = await User.findOne({ email }).select(
			"+verificationCode +verificationCodeExpires",
		);

		if (!user) return sendError(res, 404, "User not found");
		if (user.isVerified)
			return sendError(res, 400, "Email is already verified");

		const newVerificationCode = generateVerificationCode();
		const newVerificationCodeExpires = new Date(Date.now() + 2 * 60 * 1000);
		user.verificationCode = newVerificationCode;
		user.verificationCodeExpires = newVerificationCodeExpires;
		await user.save();

		await sendVerificationEmail(user.email, newVerificationCode);
		return sendSuccess(res, 200, "Verification code resent", null);
	} catch (error: unknown) {
		if (error instanceof z.ZodError) {
			return sendError(res, 422, "Validation failed", {
				fields: mapZodIssues(error),
			});
		}
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
}

// 4. ====================== LOGIN ======================
export async function loginUser(req: Request, res: Response) {
	try {
		const { email, password } = loginSchema.parse(req.body);
		const user = await User.findOne({ email }).select("+password");

		if (!user || !user.password)
			return sendError(res, 401, "Invalid credentials");
		if (!user.isActive) return sendError(res, 403, "Account is unavailable");
		if (!user.isVerified)
			return sendError(res, 403, "Please verify your email before logging in");

		const passwordMatches = await user.matchPassword(password);
		if (!passwordMatches) return sendError(res, 401, "Invalid credentials");

		const refreshTokenVersion = user.refreshTokenVersion ?? 0;
		const tokens = createAuthTokens(user._id.toString(), refreshTokenVersion);
		setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

		await logActivity({
			userId: user._id,
			action: ActivityAction.LOGIN,
			description: `User ${user.name} logged in`,
			resourceType: "User",
			resourceId: user._id.toString(),
			metadata: { role: user.role, ip: req.ip },
		});

		return sendSuccess(res, 200, "Logged in successfully", {
			user: toSafeUser(user),
			accessToken: tokens.accessToken,
		});
	} catch (error: unknown) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
}

// 5. ====================== REFRESH ======================
export async function refreshAuth(req: Request, res: Response) {
	try {
		const cookieRefreshToken = extractCookieToken(
			req.cookies as Record<string, unknown>,
			REFRESH_TOKEN_COOKIE,
		);
		const headerRefreshToken =
			typeof req.headers["x-refresh-token"] === "string"
				? req.headers["x-refresh-token"]
				: null;
		const presentedToken = cookieRefreshToken ?? headerRefreshToken;

		if (!presentedToken) {
			clearAuthCookies(res);
			return sendError(res, 401, "Refresh token is missing");
		}

		const decoded = verifyToken(presentedToken, "refresh");
		const user = await User.findById(decoded.sub);

		if (!user) {
			clearAuthCookies(res);
			return sendError(res, 401, "Invalid refresh token");
		}
		if (!user.isActive) {
			clearAuthCookies(res);
			return sendError(res, 403, "Account is unavailable");
		}

		const currentVersion = user.refreshTokenVersion ?? 0;
		if ((decoded.refreshTokenVersion ?? 0) !== currentVersion) {
			clearAuthCookies(res);
			return sendError(res, 401, "Refresh token has been revoked");
		}

		const nextVersion = currentVersion + 1;
		user.refreshTokenVersion = nextVersion;
		await user.save();

		const tokens = createAuthTokens(user._id.toString(), nextVersion);
		setAuthCookies(res, tokens.accessToken, tokens.refreshToken);

		return sendSuccess(res, 200, "Authentication refreshed successfully", {
			accessToken: tokens.accessToken,
		});
	} catch {
		clearAuthCookies(res);
		return sendError(res, 401, "Invalid or expired refresh token");
	}
}

// 6. ============== User Logout ===================
export async function logoutUser(req: AuthRequest, res: Response) {
	try {
		const user = req.user;
		if (!user) {
			clearAuthCookies(res);
			return sendError(res, 401, "Authentication required");
		}

		user.refreshTokenVersion = (user.refreshTokenVersion ?? 0) + 1;
		await user.save();
		clearAuthCookies(res);
		return sendSuccess(res, 200, "Logged out successfully", null);
	} catch (error: unknown) {
		console.error("Logout failed:", error);
		return sendError(res, 500, "An unexpected error occurred");
	}
}

// 7. ================ Update User ========================
export const updateUser = async (req: AuthRequest, res: Response) => {
	try {
		const updates = updateUserSchema.parse(req.body);
		if (!mongoose.isValidObjectId(req.params.id))
			return sendError(res, 400, "Invalid user ID");

		const user = await User.findById(req.params.id);
		if (!user) return sendError(res, 404, "User not found");

		const actor = req.user;
		if (!actor) return sendError(res, 401, "Authentication required");

		if (actor.role === UserRole.TEACHER) {
			if (![UserRole.STUDENT, UserRole.PARENT].includes(user.role)) {
				return sendError(
					res,
					403,
					"You are not allowed to update this account",
				);
			}
			if (updates.role || updates.isActive !== undefined || updates.password) {
				return sendError(
					res,
					403,
					"You are not allowed to change protected account fields",
				);
			}
		}

		if (updates.role && actor.role !== UserRole.ADMIN) {
			return sendError(res, 403, "Only administrators can assign roles");
		}

		Object.assign(user, updates);
		if (updates.password || updates.isActive === false) {
			user.refreshTokenVersion = (user.refreshTokenVersion ?? 0) + 1;
		}
		const updatedUser = await user.save();

		await logActivity({
			userId: actor._id,
			action: ActivityAction.UPDATE_USER,
			description: `User ${updatedUser.name} with email ${updatedUser.email} got updated`,
			resourceType: "User",
			resourceId: updatedUser._id.toString(),
			metadata: {
				name: updatedUser.name,
				email: updatedUser.email,
				role: updatedUser.role,
				ip: req.ip,
			},
		});

		return sendSuccess(
			res,
			200,
			"User updated successfully",
			toSafeUser(updatedUser),
		);
	} catch (error: unknown) {
		if (error instanceof z.ZodError) {
			return sendError(res, 422, "Validation failed", {
				fields: mapZodIssues(error),
			});
		}
		if (error instanceof Error && "code" in error && error.code === 11000) {
			return sendError(res, 409, "Email already in use");
		}
		return sendError(res, 500, "An unexpected error occurred");
	}
};

// 8. ================ Delete User ========================
export const deleteUser = async (req: AuthRequest, res: Response) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id))
			return sendError(res, 400, "Invalid user ID");
		const user = await User.findById(req.params.id);
		if (!user) return sendError(res, 404, "User not found");

		const actor = req.user;
		if (!actor) return sendError(res, 401, "Authentication required");
		if (
			actor.role === UserRole.TEACHER &&
			![UserRole.STUDENT, UserRole.PARENT].includes(user.role)
		) {
			return sendError(res, 403, "You are not allowed to delete this account");
		}
		if (user.role === UserRole.ADMIN && actor.role !== UserRole.ADMIN) {
			return sendError(
				res,
				403,
				"You are not allowed to delete an administrator account",
			);
		}

		await user.deleteOne();
		await logActivity({
			userId: actor._id,
			action: ActivityAction.DELETE_USER,
			description: `User ${user.name} with email ${user.email} got deleted`,
			resourceType: "User",
			resourceId: user._id.toString(),
			metadata: {
				name: user.name,
				email: user.email,
				role: user.role,
				ip: req.ip,
			},
		});

		return sendSuccess(
			res,
			200,
			`User ${user.name} with email ${user.email} deleted successfully`,
			null,
		);
	} catch {
		return sendError(res, 500, "An unexpected error occurred");
	}
};

// 9. ================ Get User ========================
export const getUser = async (req: AuthRequest, res: Response) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id))
			return sendError(res, 400, "Invalid user ID");
		const user = await User.findById(req.params.id);
		if (!user) return sendError(res, 404, "User not found");
		return sendSuccess(
			res,
			200,
			"User retrieved successfully",
			toSafeUser(user),
		);
	} catch {
		return sendError(res, 500, "An unexpected error occurred");
	}
};

// 10. ================ Get All Users ========================
export const getAllUsers = async (req: AuthRequest, res: Response) => {
	try {
		const page = parseInt(req.query.page as string) || 1;
		const limit = parseInt(req.query.limit as string) || 10;
		const skip = (page - 1) * limit;
		const role = req.query.role as string | undefined;
		const search = req.query.search as string | undefined;
		const filter: Record<string, unknown> = {};

		if (role) filter.role = role;
		if (search) {
			filter.$or = [
				{ name: { $regex: search, $options: "i" } },
				{ email: { $regex: search, $options: "i" } },
			];
		}

		const totalUsers = await User.countDocuments(filter);
		const totalPages = Math.ceil(totalUsers / limit);
		const users = await User.find(filter)
			.skip(skip)
			.limit(limit)
			.sort({ createdAt: -1 });

		return sendSuccess(res, 200, "Users retrieved successfully", {
			users: users.map((user) => toSafeUser(user)),
			pagination: {
				totalUsers,
				totalPages,
				currentPage: page,
				pageSize: limit,
			},
		});
	} catch {
		return sendError(res, 500, "An unexpected error occurred");
	}
};
