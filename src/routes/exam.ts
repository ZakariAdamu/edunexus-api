import express from "express";
import {
	getExamById,
	getExams,
	submitExam,
	toggleExamStatus,
	triggerExamGeneration,
	getExamResult,
} from "../controllers/exam.ts";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize } from "../middleware/authorize.ts";
import { UserRole } from "../models/user.ts";

export const examRoutes = express.Router();

// Trigger AI Exam Generation
examRoutes.post(
	"/generate",
	authenticate,
	authorize(UserRole.TEACHER, UserRole.ADMIN),
	triggerExamGeneration,
);
// Get all exams for a class and subject
examRoutes.get(
	"/",
	authenticate,
	authorize(UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN),
	getExams,
);

// Get a specific exam by ID (if there are multiple quizzes for a subject, this will return one whose ID was passed)
examRoutes.get(
	"/:id",
	authenticate,
	authorize(UserRole.STUDENT, UserRole.TEACHER, UserRole.ADMIN),
	getExamById,
);

// change exam status (active/inactive)
examRoutes.patch(
	"/:id/status",
	authenticate,
	authorize(UserRole.TEACHER, UserRole.ADMIN),
	toggleExamStatus,
);

examRoutes.post(
	"/:id/submit",
	authenticate,
	authorize(UserRole.STUDENT),
	submitExam,
);

examRoutes.get(
	"/:id/result",
	authenticate,
	authorize(UserRole.STUDENT),
	getExamResult,
);
