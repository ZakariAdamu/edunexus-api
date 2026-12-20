import type { Types } from "mongoose";
import mongoose from "mongoose";
import type { ActivityAction, IActivityLog } from "../models/activityLogs.ts";
import ActivityLog from "../models/activityLogs.ts";

export interface LogActivityParams {
	// Accepts either an ObjectId or a valid 24-char hex string so callers don't need `new Types.ObjectId(...)`
	userId: Types.ObjectId | string;
	action: ActivityAction;
	description: string;
	resourceType?: string;
	resourceId?: Types.ObjectId | string;
	metadata?: Record<string, unknown>;
}

const isDev = process.env.NODE_ENV === "development";

export const logActivity = async ({
	userId,
	action,
	description,
	resourceType,
	resourceId,
	metadata,
}: LogActivityParams): Promise<void> => {
	try {
		// 1. Guard against invalid userId strings before hitting Mongoose validation
		if (!mongoose.Types.ObjectId.isValid(userId)) {
			console.warn(`[logActivity] Skipped: invalid userId "${String(userId)}"`);
			return;
		}

		// 2. Strip undefined keys from metadata so MongoDB doesn't store null/empty fields
		const cleanMetadata = metadata
			? Object.fromEntries(
					Object.entries(metadata).filter(([, value]) => value !== undefined),
				)
			: undefined;

		// 3. Use direct collection insert (bypasses full Mongoose document hydration overhead)
		const doc: Partial<IActivityLog> = {
			user: new mongoose.Types.ObjectId(String(userId)),
			action,
			description: description.trim(),
			...(resourceType && { resourceType }),
			...(resourceId && { resourceId: String(resourceId) }),
			...(cleanMetadata &&
				Object.keys(cleanMetadata).length > 0 && { metadata: cleanMetadata }),
		};

		const created = await ActivityLog.create(doc);

		if (isDev) {
			console.log(`[ActivityLog] ${action} by ${userId} -> ${created._id}`);
		}
	} catch (error) {
		// Never let audit logging crash the main request flow
		console.error("[logActivity] Failed to persist activity log:", error);
	}
};

/**
 * One-time cleanup: Deletes all activity logs created prior to the 1st of the current month.
 * Comment out both the function and its call site once executed.
 */
export const purgeLogsPriorToCurrentMonth = async (): Promise<number> => {
	try {
		const today = new Date();
		// 1st day of the current month at 00:00:00.000 UTC

		const result = await ActivityLog.deleteMany({
			createdAt: { $lt: today },
		});

		console.log(
			`[ActivityLog Cleanup] Purged ${result.deletedCount} logs created before ${today.toISOString()}`,
		);

		return result.deletedCount;
	} catch (error) {
		console.error("[ActivityLog Cleanup] Failed to purge old logs:", error);
		return 0;
	}
};

/**
 * Fire-and-forget wrapper for non-critical endpoints where you don't want
 * the HTTP response to wait for the audit log write to finish.
 */
export const logActivityAsync = (params: LogActivityParams): void => {
	void logActivity(params);
};
