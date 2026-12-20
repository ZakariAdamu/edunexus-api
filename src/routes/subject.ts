import express from "express";
import {
	createSubject,
	deleteSubject,
	getAllSubjects,
	getSubjectById,
	updateSubject,
} from "../controllers/subject.ts";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize } from "../middleware/authorize.ts";
import { UserRole } from "../models/user.ts";

export const subjectRoutes = express.Router();

// Create a new subject
subjectRoutes.post("/", authenticate, authorize(UserRole.ADMIN), createSubject);

// Get all subjects
subjectRoutes.get("/", authenticate, getAllSubjects);

// Get a specific subject by ID
subjectRoutes.get("/:id", authenticate, getSubjectById);

// Update a specific subject by ID
subjectRoutes.put("/:id", authenticate, authorize(UserRole.ADMIN), updateSubject);

// Delete a specific subject by ID
subjectRoutes.delete(
	"/:id",
	authenticate,
	authorize(UserRole.ADMIN),
	deleteSubject,
);
