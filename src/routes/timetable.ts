import express from "express";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize } from "../middleware/authorize.ts";
import { UserRole } from "../models/user.ts";

import {
	generateTimetable,
	getAllTimetables,
	getTimetableByClassAndAcademicYear,
} from "../controllers/timetable.ts";
export const timetableRoutes = express.Router();

// Generate a Timetable using AI: Admin only (costs money/resources)
timetableRoutes.post(
	"/generate",
	authenticate,
	authorize(UserRole.ADMIN),
	generateTimetable,
);

// Get all timetables (Admin only)
timetableRoutes.get(
	"/",
	authenticate,
	authorize(UserRole.ADMIN),
	getAllTimetables,
);

// Get timetable for a specific class and academic year
timetableRoutes.get(
	"/:academicYearId/:classId",
	authenticate,
	authorize(UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT),
	getTimetableByClassAndAcademicYear,
);
