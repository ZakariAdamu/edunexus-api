import type { Request, Response } from "express";
import mongoose from "mongoose";
import * as z from "zod";

import { sendError, sendSuccess } from "../lib/response.ts";
import { logActivity } from "../services/activityLog.service.ts";
import { ActivityAction } from "../models/activityLogs.ts";
import Subject from "../models/subject.ts";
import Class from "../models/class.ts";
import Exam from "../models/exam.ts";
import { inngestUnreachableMessage } from "../inngest/helper.ts";
import { inngest } from "../inngest/index.ts";
import { UserRole } from "../models/user.ts";
import ExamSubmission from "../models/examSubmission.ts";

async function findStudentClassId(userId: string) {
	const classDoc = await Class.findOne({ students: userId }).select("_id");
	return classDoc?._id?.toString() ?? null;
}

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

const examSubmissionSchema = z.object({
	answers: z
		.array(
			z.object({
				questionId: z.string().regex(/^[a-fA-F0-9]{24}$/),
				answer: z.string().trim().min(1).max(500),
			}),
		)
		.min(1)
		.superRefine((answers, ctx) => {
			const seen = new Set<string>();
			for (const [index, item] of answers.entries()) {
				if (seen.has(item.questionId)) {
					ctx.addIssue({
						code: "custom",
						path: [index, "questionId"],
						message: "Duplicate answer for a question",
					});
				}
				seen.add(item.questionId);
			}
		}),
});

const normalizeAnswer = (answer: string) =>
	answer.trim().replace(/\s+/g, " ").toLowerCase();

// 1. @desc Triger AI Exam Generation
//    @route POST /api/exams/generate

export const triggerExamGeneration = async (
	req: Request,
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

		const teacherId = new mongoose.Types.ObjectId(req.user.userId);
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
			userId: new mongoose.Types.ObjectId(req.user.userId),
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

// 2. @desc Get Exams (Student sees available exams, Teacher sees created exams)
// 	  @route GET /api/exams

export const getExams = async (req: Request, res: Response) => {
	try {
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const user = req.user;
		let query = {};

		if (user.role === UserRole.STUDENT) {
			const studentClassId = await findStudentClassId(user.userId);
			if (!studentClassId) {
				return sendSuccess(res, 200, "Exams retrieved successfully", []);
			}
			query = { class: studentClassId, isActive: true };
		} else if (user.role === UserRole.TEACHER) {
			query = { teacher: user.userId };
		} else if (user.role === UserRole.ADMIN) {
			query = {};
		} else {
			return sendError(res, 403, "Unauthorized role");
		}

		const exams = await Exam.find(query)
			.populate("subject", "name")
			.populate("class", "name section")
			.select("-questions.correctAnswer"); // Hide answers!

		sendSuccess(res, 200, "Exams retrieved successfully", exams);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 3. @desc Get exam by ID
//    @route GET /api/exams/:id

export const getExamById = async (req: Request, res: Response) => {
	try {
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const examId = typeof req.params.id === "string" ? req.params.id : "";
		if (!/^[a-fA-F0-9]{24}$/.test(examId)) {
			return sendError(res, 400, "Invalid exam ID");
		}
		const user = req.user;

		// 1. Initialize the query
		let query = Exam.findById(examId)
			.populate("subject", "name")
			.populate("class", "name section")
			.populate("teacher", "name email");

		// 2. Conditional Logic: Reveal answers for Teachers/Admins Only!
		// The '+' syntax forces selection of fields marked as 'select: false' in the Schema.
		if (user.role === UserRole.TEACHER || user.role === UserRole.ADMIN) {
			query = query.select("+questions.correctAnswer");
		}

		// 3. Execute the query
		const exam = await query;

		if (!exam) {
			return sendError(res, 404, "Exam not found");
		}

		// 4. Security check. Optional but recommended: Ensure that students can only access exams for their class.
		if (user.role === UserRole.STUDENT) {
			const studentClassId = await findStudentClassId(user.userId);
			const examClassId =
				(exam.class as unknown as { _id?: unknown })._id ?? exam.class;
			if (!studentClassId || examClassId.toString() !== studentClassId) {
				return sendError(res, 403, "You are not authorized to view this exam");
			}
		}

		sendSuccess(res, 200, "Exam retrieved successfully", exam);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 4. @desc Toggle Exam Status (Active/Inactive)
//   @route PATCH /api/exams/:id/status
//  @access Private (Teacher/Admin)

export const toggleExamStatus = async (req: Request, res: Response) => {
	try {
		const user = req.user;
		if (!user) {
			return sendError(res, 401, "Authentication required");
		}

		const examId = req.params.id;

		const exam = await Exam.findById(examId);

		if (!exam) {
			return sendError(res, 404, "Exam not found");
		}

		// Only the teacher who created the exam or an admin can toggle its status
		if (
			user.role !== UserRole.ADMIN &&
			exam.teacher.toString() !== user.userId
		) {
			return sendError(
				res,
				403,
				"You are not authorized to change this exam's status",
			);
		}

		exam.isActive = !exam.isActive;
		await exam.save();
		await logActivity({
			userId: new mongoose.Types.ObjectId(user.userId),
			action: ActivityAction.UPDATE_EXAM,
			description: `Toggled exam status to ${
				exam.isActive ? "Active" : "Inactive"
			} for exam ID: ${exam._id}`,
		});

		sendSuccess(
			res,
			200,
			`Exam status updated to ${exam.isActive ? "Active" : "Inactive"}`,
			exam,
		);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 5. @desc Submit & Auto-Grade Exam
//   @route POST /api/exams/:id/submit

export const submitExam = async (req: Request, res: Response) => {
	try {
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}
		if (req.user.role !== UserRole.STUDENT) {
			return sendError(res, 403, "Only students can submit exams");
		}
		const studentClassId = await findStudentClassId(req.user.userId);
		if (!studentClassId) {
			return sendError(res, 403, "No class is assigned to this student");
		}

		const examId = typeof req.params.id === "string" ? req.params.id : "";
		if (!/^[a-fA-F0-9]{24}$/.test(examId)) {
			return sendError(res, 400, "Invalid exam ID");
		}

		const input = examSubmissionSchema.parse(req.body);

		const exam = await Exam.findById(examId).select("+questions.correctAnswer");
		if (!exam) {
			return sendError(res, 404, "Exam not found");
		}
		if (!exam.isActive) {
			return sendError(res, 400, "This exam is not currently active");
		}
		if (exam.dueDate && exam.dueDate.getTime() < Date.now()) {
			return sendError(res, 400, "This exam is past its due date");
		}

		const examClassId =
			(exam.class as unknown as { _id?: unknown })._id ?? exam.class;
		if (examClassId.toString() !== studentClassId) {
			return sendError(res, 403, "You are not authorized to submit this exam");
		}

		const examQuestionIds = new Set(
			exam.questions.map((question) => question._id.toString()),
		);
		for (const item of input.answers) {
			if (!examQuestionIds.has(item.questionId)) {
				return sendError(
					res,
					400,
					"Submission contains a question that does not belong to this exam",
					{
						questionId: item.questionId,
					},
				);
			}
		}

		const studentObjectId = new mongoose.Types.ObjectId(req.user.userId);
		const existingSubmission = await ExamSubmission.findOne({
			exam: examId,
			student: studentObjectId,
		});
		if (existingSubmission) {
			return sendError(res, 409, "You have already submitted this exam");
		}

		const answersByQuestion = new Map(
			input.answers.map((item) => [item.questionId, item.answer]),
		);

		let score = 0;
		let totalPoints = 0;
		for (const question of exam.questions) {
			totalPoints += question.points;
			const studentAnswer = answersByQuestion.get(question._id.toString());
			if (
				studentAnswer &&
				normalizeAnswer(studentAnswer) ===
					normalizeAnswer(question.correctAnswer)
			) {
				score += question.points;
			}
		}

		const submission = await ExamSubmission.create({
			exam: exam._id,
			student: studentObjectId,
			answers: input.answers,
			score,
		});

		await logActivity({
			userId: studentObjectId,
			action: ActivityAction.SUBMIT_EXAM,
			description: `Submitted exam ID: ${exam._id} with score: ${score}/${totalPoints}`,
			resourceType: "Exam",
			resourceId: exam._id.toString(),
			metadata: { submissionId: submission._id.toString(), score, totalPoints },
		});

		return sendSuccess(res, 201, "Exam submitted successfully", {
			submissionId: submission._id,
			score,
			totalPoints,
		});
	} catch (error) {
		if (error instanceof z.ZodError) {
			return sendError(res, 400, "Validation failed", {
				issues: error.issues.map((issue) => ({
					path: issue.path.join("."),
					message: issue.message,
				})),
			});
		}

		if (
			typeof error === "object" &&
			error !== null &&
			"code" in error &&
			error.code === 11000
		) {
			return sendError(res, 409, "You have already submitted this exam");
		}

		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// 6. @desc Get Exam Result for a Student
//   @route GET /api/exams/:id/result
export const getExamResult = async (req: Request, res: Response) => {
	try {
		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}
		// if (req.user.role !== UserRole.STUDENT) {
		// 	return sendError(res, 403, "Only students can view exam results");
		// }

		const examId = typeof req.params.id === "string" ? req.params.id : "";
		if (!/^[a-fA-F0-9]{24}$/.test(examId)) {
			return sendError(res, 400, "Invalid exam ID");
		}

		const submission = await ExamSubmission.findOne({
			exam: examId,
			student: new mongoose.Types.ObjectId(req.user.userId),
		}).populate(
			"exam",
			"title subject class duration dueDate questions.correctAnswer",
		);

		if (!submission) {
			return sendError(res, 404, "No submission found for this exam");
		}

		sendSuccess(res, 200, "Exam result retrieved successfully", submission);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};
