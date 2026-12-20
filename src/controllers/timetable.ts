import type { Request, Response } from "express";
import * as z from "zod";
import mongoose from "mongoose";

import { sendError, sendSuccess } from "../lib/response.ts";
import { logActivity } from "../services/activityLog.service.ts";
import { ActivityAction } from "../models/activityLogs.ts";
import { inngest } from "../inngest/index.ts";
import Timetable from "../models/timetable.ts";
import Class from "../models/class.ts";
import AcademicYear from "../models/academicYear.ts";
import { inngestUnreachableMessage } from "../inngest/helper.ts";

const objectIdSchema = z
	.string()
	.regex(/^[a-fA-F0-9]{24}$/, "Must be a 24-character MongoDB id");

export const generateTimetableSchema = z
	.object({
		classId: objectIdSchema,
		academicYear: objectIdSchema,
		settings: z.object({
			startTime: z
				.string()
				.regex(/^\d{2}:\d{2}$/, "Use HH:MM, for example 08:00"),
			endTime: z
				.string()
				.regex(/^\d{2}:\d{2}$/, "Use HH:MM, for example 15:00"),
			periods: z.number().int().min(1).max(30, "periods must not exceed 30"),
		}),
	})
	.superRefine((value, ctx) => {
		const [startHour, startMinute] = value.settings.startTime
			.split(":")
			.map(Number);
		const [endHour, endMinute] = value.settings.endTime.split(":").map(Number);
		const startMinutes = startHour * 60 + startMinute;
		const endMinutes = endHour * 60 + endMinute;
		if (startHour > 23 || startMinute > 59 || endHour > 23 || endMinute > 59) {
			ctx.addIssue({
				code: "custom",
				message: "Time values must be valid HH:MM values",
				path: ["settings"],
			});
		} else if (endMinutes <= startMinutes) {
			ctx.addIssue({
				code: "custom",
				message: "End time must be after start time",
				path: ["settings", "endTime"],
			});
		}
	});

// 1. @desc Generate a Timetable using AI
// @route   POST /api/timetables/generate
// @access  Private/Admin

export const generateTimetable = async (req: Request, res: Response) => {
	try {
		const { classId, academicYear, settings } = generateTimetableSchema.parse(
			req.body,
		);
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const [classDoc, academicYearDoc] = await Promise.all([
			Class.findById(classId),
			AcademicYear.findById(academicYear),
		]);
		if (!classDoc || !academicYearDoc) {
			return sendError(res, 404, "Class or academic year not found");
		}
		if (classDoc.academicYear.toString() !== academicYear) {
			return sendError(
				res,
				400,
				"Class does not belong to the selected academic year",
			);
		}

		await inngest.send({
			name: "generate/timetable",
			data: {
				classId,
				academicYear,
				settings,
			},
		});

		const newTimetable = {
			classId,
			academicYear,
			settings,
			generatedAt: new Date(),
		};

		await logActivity({
			userId: new mongoose.Types.ObjectId(req.user.userId),
			action: ActivityAction.GENERATE_TIMETABLE,
			description: `Generated timetable for class ${classId}`,
		});

		sendSuccess(
			res,
			200,
			"Timetable generation initiated successfully",
			newTimetable,
		);
	} catch (error) {
		if (error instanceof z.ZodError) {
			return sendError(res, 400, "Validation failed", {
				issues: error.issues.map((issue) => ({
					path: issue.path.join("."),
					message: issue.message,
				})),
			});
		}

		const unreachable = inngestUnreachableMessage(error);
		if (unreachable) {
			console.error(unreachable);
			return sendError(res, 503, unreachable);
		}

		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 2. @desc   Get all generated timetables (for admin purposes)
// @route  GET /api/timetables
// @access Private/Admin

export const getAllTimetables = async (req: Request, res: Response) => {
	try {
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const timetables = await Timetable.find()
			.populate("class", "name")
			.populate("academicYear", "year");

		sendSuccess(
			res,
			200,
			"All School Timetables retrieved successfully",
			timetables,
		);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 3. @desc   Get the generated timetable by class and academic year
// @route  GET /api/timetables/:academicYearId/:classId
// @access Private/Admin, Teacher, or Student

export const getTimetableByClassAndAcademicYear = async (
	req: Request,
	res: Response,
) => {
	try {
		const { academicYearId, classId } = z
			.object({
				academicYearId: objectIdSchema,
				classId: objectIdSchema,
			})
			.parse(req.params);

		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const timetable = await Timetable.findOne({
			academicYear: academicYearId,
			class: classId,
		})
			.populate("schedule.periods.subject", "name code")
			.populate("schedule.periods.teacher", "name email");

		if (!timetable) {
			return sendError(res, 404, "Timetable not found");
		}

		sendSuccess(
			res,
			200,
			`Timetable for ${timetable.class} and academic year ${timetable.academicYear} retrieved successfully`,
			timetable,
		);
	} catch (error) {
		if (error instanceof z.ZodError) {
			return sendError(res, 400, "Validation failed", {
				issues: error.issues.map((issue) => ({
					path: issue.path.join("."),
					message: issue.message,
				})),
			});
		}

		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};
