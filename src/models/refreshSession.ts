import type { Document, Model } from "mongoose";
import mongoose, { Schema } from "mongoose";

export interface ISessionMetadata {
	userAgent?: string;
	ipAddress?: string;
	deviceName?: string;
}

export interface IRefreshSession extends Document {
	userId: mongoose.Types.ObjectId;
	tokenHash: string;
	previousTokenHashes: string[]; // Tracks rotated tokens to detect reuse/theft
	expiresAt: Date;
	revokedAt?: Date | null;
	metadata: ISessionMetadata;
	createdAt: Date;
	updatedAt: Date;
}

const refreshSessionSchema = new Schema<IRefreshSession>(
	{
		userId: {
			type: Schema.Types.ObjectId,
			ref: "User",
			required: true,
			index: true, // Fast lookup when revoking all sessions for a user
		},
		tokenHash: {
			type: String,
			required: true,
			unique: true, // Fast O(1) lookup on incoming refresh requests
		},
		previousTokenHashes: {
			type: [String],
			default: [],
		},
		expiresAt: {
			type: Date,
			required: true,
		},
		revokedAt: {
			type: Date,
			default: null,
		},
		metadata: {
			userAgent: { type: String },
			ipAddress: { type: String },
			deviceName: { type: String },
		},
	},
	{
		timestamps: true,
	},
);

// MongoDB TTL Index: Automatically deletes the document 0 seconds after `expiresAt` passes
refreshSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Multikey index to quickly detect if a stolen/rotated token is replayed
refreshSessionSchema.index({ previousTokenHashes: 1 });

export const RefreshSession: Model<IRefreshSession> =
	mongoose.models.RefreshSession ||
	mongoose.model<IRefreshSession>("RefreshSession", refreshSessionSchema);
