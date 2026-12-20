import express from "express";
import {
	createClass,
	deleteClass,
	getAllClasses,
	getClassById,
	updateClass,
	// deleteClass, getClasses, updateClass
} from "../controllers/class.ts";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize } from "../middleware/authorize.ts";
import { UserRole } from "../models/user.ts";

export const classRoutes = express.Router();

// Create a new class
classRoutes.post("/", authenticate, authorize(UserRole.ADMIN), createClass);

// Get all classes
classRoutes.get("/", authenticate, getAllClasses);

// Get a specific class by ID
classRoutes.get("/:id", authenticate, getClassById);

// Update a specific class by ID
classRoutes.patch("/:id", authenticate, authorize(UserRole.ADMIN), updateClass);

// Delete a specific class by ID
classRoutes.delete("/:id", authenticate, authorize(UserRole.ADMIN), deleteClass);
