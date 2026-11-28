import express from "express";
import {
	triggerExamGeneration,
	// getExams, submitExam, getExamById, toggleExamStatus, getExamResult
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
