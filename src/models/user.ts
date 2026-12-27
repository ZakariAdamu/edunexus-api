import type { Document, Model } from "mongoose";
import mongoose, { Schema } from "mongoose";
import { UserRole, Permission } from "../types/auth.ts";

export { UserRole, Permission };
export type UserStatus = "ACTIVE" | "PENDING_INVITE" | "SUSPENDED";

export interface IUser extends Document {
	firstName: string;
	lastName: string;
	email: string;
	passwordHash: string;
	role: UserRole;
	permissions: Permission[];
	status: UserStatus;
	inviteTokenHash?: string;
	inviteExpiresAt?: Date;
	createdAt: Date;
	updatedAt: Date;
}

const userSchema = new Schema<IUser>(
	{
		firstName: {
			type: String,
			required: true,
			lowercase: true,
			trim: true,
		},
		lastName: {
			type: String,
			required: true,
			lowercase: true,
			trim: true,
		},
		email: {
			type: String,
			required: true,
			unique: true,
			lowercase: true,
			trim: true,
		},
		passwordHash: {
			type: String,
			select: false, // Never returned unless explicitly requested via .select('+passwordHash')
		},
		role: {
			type: String,
			enum: Object.values(UserRole),
			required: true,
			default: UserRole.STUDENT,
		},
		permissions: {
			type: [String],
			enum: Object.values(Permission),
			default: [],
		},
		status: {
			type: String,
			enum: ["ACTIVE", "PENDING_INVITE", "SUSPENDED"],
			default: "PENDING_INVITE",
		},
		inviteTokenHash: {
			type: String,
			select: false,
			index: true,
		},
		inviteExpiresAt: {
			type: Date,
		},
	},
	{
		timestamps: true,
	},
);

export const User: Model<IUser> =
	mongoose.models.User || mongoose.model<IUser>("User", userSchema);

export default User;
