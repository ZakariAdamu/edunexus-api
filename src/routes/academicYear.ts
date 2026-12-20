import express from "express";
import {
	createAcademicYear,
	deleteAcademicYear,
	getAcademicYearById,
	getAcademicYears,
	getCurrentAcademicYear,
	updateAcademicYear,
} from "../controllers/academicYear.ts";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize } from "../middleware/authorize.ts";
import { UserRole } from "../models/user.ts";

const academicYearRoutes = express.Router();

// Create a new academic year
academicYearRoutes.post(
	"/",
	authenticate,
	authorize(UserRole.ADMIN, UserRole.TEACHER),
	createAcademicYear,
);
// Get the current academic year
academicYearRoutes.get("/current", authenticate, getCurrentAcademicYear);

// Get all academic years
academicYearRoutes.get("/", authenticate, getAcademicYears);

// Get a specific academic year by ID
academicYearRoutes.get("/:id", authenticate, getAcademicYearById);

// Update a specific academic year by ID
academicYearRoutes.put(
	"/:id",
	authenticate,
	authorize(UserRole.ADMIN, UserRole.TEACHER),
	updateAcademicYear,
);

// Delete a specific academic year by ID
academicYearRoutes.delete(
	"/:id",
	authenticate,
	authorize(UserRole.ADMIN),
	deleteAcademicYear,
);

export default academicYearRoutes;
