import express from "express";
import {
	getExamById,
	getExams,
	submitExam,
	toggleExamStatus,
	triggerExamGeneration,
	getExamResult,
} from "../controllers/exam.ts";
import { authorize, protect } from "../middleware/auth.ts";
import { UserRole } from "../models/user.ts";

export const examRoutes = express.Router();

// Trigger AI Exam Generation
examRoutes.post(
	"/generate",
	protect,
	authorize([UserRole.TEACHER, UserRole.ADMIN]),
	triggerExamGeneration,
);
// Get all exams for a class and subject
examRoutes.get(
	"/",
	protect,
	authorize([UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN]),
	getExams,
);

// Get a specific exam by ID (if there are multiple quizzes for a subject, this will return one whose ID was passed)
examRoutes.get(
	"/:id",
	protect,
	authorize([UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN]),
	getExamById,
);

// change exam status (active/inactive)
examRoutes.patch(
	"/:id/status",
	protect,
	authorize([UserRole.TEACHER, UserRole.ADMIN]),
	toggleExamStatus,
);

examRoutes.post(
	"/:id/submit",
	protect,
	authorize([UserRole.STUDENT]),
	submitExam,
);

examRoutes.get(
	"/:id/result",
	protect,
	authorize([UserRole.STUDENT]),
	getExamResult,
);
