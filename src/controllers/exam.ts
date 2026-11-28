import type { Response } from "express";
import * as z from "zod";

import { sendError, sendSuccess } from "../lib/response.ts";
import type { AuthRequest } from "../middleware/auth.ts";
import { logActivity } from "../services/activityLog.service.ts";
import { ActivityAction } from "../models/activityLogs.ts";
import Subject from "../models/subject.ts";
import Class from "../models/class.ts";
import Exam from "../models/exam.ts";
import { inngestUnreachableMessage } from "../inngest/helper.ts";
import { inngest } from "../inngest/index.ts";

const examGenerationRequestSchema = z.object({
	title: z.string().trim().min(1).optional(),
	subject: z.string().regex(/^[a-fA-F0-9]{24}$/),
	class: z.string().regex(/^[a-fA-F0-9]{24}$/),
	duration: z.coerce.number().int().min(1).max(480).default(60),
	dueDate: z.coerce.date().optional(),
	topic: z.string().trim().min(1).max(200).default("General"),
	difficulty: z.enum(["Easy", "Medium", "Hard"]).default("Medium"),
	count: z.coerce.number().int().min(1).max(50).default(10),
});

// @desc Triger AI Exam Generation
// @route POST /api/exams/generate

export const triggerExamGeneration = async (
	req: AuthRequest,
	res: Response,
) => {
	try {
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const input = examGenerationRequestSchema.parse(req.body);
		const [subjectDoc, classDoc] = await Promise.all([
			Subject.findById(input.subject),
			Class.findById(input.class),
		]);

		if (!subjectDoc || !classDoc) {
			return sendError(res, 404, "Subject or class not found");
		}
		if (!subjectDoc.isActive) {
			return sendError(
				res,
				400,
				"Cannot generate an exam for an inactive subject",
			);
		}
		if (
			!classDoc.subjects.some(
				(subjectId) => subjectId.toString() === input.subject,
			)
		) {
			return sendError(
				res,
				400,
				"Subject is not assigned to the selected class",
			);
		}

		const teacherId = req.user._id;
		const draftExam = await Exam.create({
			title: input.title || `Auto-Generated: ${input.topic}`,
			subject: input.subject,
			class: input.class,
			duration: input.duration,
			dueDate: input.dueDate || new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
			topic: input.topic,
			difficulty: input.difficulty,
			count: input.count,
			isActive: false, // Draft mode
			questions: [], // Initially empty, will be populated by AI via Inngest
			teacher: teacherId,
		});
		await logActivity({
			userId: req.user._id,
			action: ActivityAction.CREATE_EXAM,
			description: `Triggered AI exam generation for subject: ${subjectDoc?.name}`,
		});
		await inngest.send({
			name: "generate/exam",
			data: {
				examId: draftExam._id.toString(),
			},
		});
		sendSuccess(
			res,
			200,
			"AI exam generation triggered successfully",
			draftExam,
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
