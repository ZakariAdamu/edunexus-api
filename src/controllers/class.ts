import type { Response } from "express";
import * as z from "zod";

import { sendError, sendSuccess } from "../lib/response.ts";
import type { AuthRequest } from "../middleware/auth.ts";
import { logActivity } from "../services/activityLog.service.ts";
import { ActivityAction } from "../models/activityLogs.ts";
import Class from "../models/class.ts";
import User, { UserRole } from "../models/user.ts";
import AcademicYear from "../models/academicYear.ts";
import Subject from "../models/subject.ts";
import { createClassSchema } from "../schemas/class.schema.ts";

async function validateStudentRoster(studentIds: string[]) {
	const uniqueIds = [...new Set(studentIds)];
	const students = await User.find({
		_id: { $in: uniqueIds },
		role: UserRole.STUDENT,
		isActive: true,
	});
	if (students.length !== uniqueIds.length) {
		throw new Error("One or more students are invalid or inactive.");
	}
	return uniqueIds;
}

async function validateClassReferences(
	academicYearId: string,
	classTeacherId: string | undefined,
	subjectIds: string[],
) {
	const academicYearRecord = await AcademicYear.findById(academicYearId);
	if (!academicYearRecord) throw new Error("Academic year not found.");

	const uniqueSubjectIds = [...new Set(subjectIds)];
	if (uniqueSubjectIds.length !== subjectIds.length) {
		throw new Error("Subjects must not contain duplicates.");
	}
	const subjects = await Subject.find({
		_id: { $in: uniqueSubjectIds },
		isActive: true,
	});
	if (subjects.length !== uniqueSubjectIds.length) {
		throw new Error("One or more subjects are invalid or inactive.");
	}

	if (classTeacherId) {
		const teacher = await User.findById(classTeacherId);
		if (!teacher || teacher.role !== UserRole.TEACHER || !teacher.isActive) {
			throw new Error("Class teacher must be an active teacher.");
		}
	}
}

// @desc    1. Create a new class
// @route   POST /api/classes
// @access  Private/Admin
export const createClass = async (req: AuthRequest, res: Response) => {
	try {
		const { name, academicYear, classTeacher, subjects, students, capacity } =
			createClassSchema.parse(req.body);

		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		await validateClassReferences(academicYear, classTeacher, subjects);
		const studentIds = await validateStudentRoster(students);
		if (studentIds.length > (capacity ?? 30)) {
			return sendError(res, 400, "Student count exceeds class capacity");
		}

		const existingClass = await Class.findOne({ name, academicYear });
		if (existingClass) {
			return sendError(
				res,
				409,
				"Class with this name  already exists for the specified academic year",
			);
		}

		const newClass = await Class.create({
			name,
			academicYear,
			classTeacher,
			subjects,
			students: studentIds,
			capacity,
		});

		if (studentIds.length > 0) {
			await User.updateMany(
				{ _id: { $in: studentIds } },
				{ $set: { studentClass: newClass._id } },
			);
		}

		await logActivity({
			userId: req.user._id,
			action: ActivityAction.CREATE_CLASS,
			description: `Created class: ${newClass.name}`,
		});

		sendSuccess(res, 201, "Class created successfully", newClass);
	} catch (error) {
		if (error instanceof z.ZodError) {
			return sendError(res, 400, "Validation failed", {
				issues: error.issues,
			});
		}
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// @desc    2. Get all classes
// @route   GET /api/classes
// @access  Private/Admin
export const getAllClasses = async (req: AuthRequest, res: Response) => {
	try {
		const page = parseInt(req.query.page as string) || 1;
		const limit = parseInt(req.query.limit as string) || 10;
		const search = (req.query.search as string) || "";

		const query: Record<string, unknown> = {};
		if (search) {
			query.name = { $regex: search, $options: "i" };
		}
		const totalClasses = await Class.countDocuments(query);
		const totalPages = Math.ceil(totalClasses / limit);
		const classes = await Class.find(query)
			.populate("academicYear")
			// .populate("classTeacher") // Uncomment when this models have been created.
			// .populate("subjects")
			// .populate("students")
			.skip((page - 1) * limit)
			.limit(limit);

		sendSuccess(res, 200, "Classes retrieved successfully", {
			classes,
			pagination: {
				totalClasses,
				totalPages,
				currentPage: page,
				pageSize: limit,
			},
		});
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// @desc    3. Get a single class by ID
// @route   GET /api/classes/:id
// @access  Private/Admin
export const getClassById = async (req: AuthRequest, res: Response) => {
	try {
		const { id } = req.params;

		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const classDoc = await Class.findById(id).populate("academicYear");
		// .populate("classTeacher") // Uncomment when this models have been created.
		// .populate("subjects")
		// .populate("students");

		if (!classDoc) {
			return sendError(res, 404, "Class not found");
		}

		sendSuccess(res, 200, "Class retrieved successfully", classDoc);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// @desc    4. Update a class by ID
// @route   PUT /api/classes/:id
// @access  Private/Admin
export const updateClass = async (req: AuthRequest, res: Response) => {
	try {
		const { id } = req.params;
		const { name, academicYear, classTeacher, subjects, students, capacity } =
			createClassSchema.parse(req.body);

		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const studentIds = await validateStudentRoster(students);
		if (studentIds.length > (capacity ?? 30)) {
			return sendError(res, 400, "Student count exceeds class capacity");
		}

		await validateClassReferences(academicYear, classTeacher, subjects);

		const existingClass = await Class.findOne({
			name,
			academicYear,
			_id: { $ne: id },
		});
		if (existingClass) {
			return sendError(res, 409, "Another class with this name already exists");
		}
		const previousClass = await Class.findById(id).select("students");
		if (!previousClass) {
			return sendError(res, 404, "Class not found");
		}

		const previousStudentIds = (previousClass.students ?? []).map((value) =>
			value.toString(),
		);
		const removedStudentIds = previousStudentIds.filter(
			(studentId) => !studentIds.includes(studentId),
		);

		const updatedClass = await Class.findByIdAndUpdate(
			id,
			{
				name,
				academicYear,
				classTeacher,
				subjects,
				students: studentIds,
				capacity,
			},
			{ returnDocument: "after" },
		).populate("academicYear");
		// .populate("classTeacher") // Uncomment when this models have been created.
		// .populate("subjects")
		// .populate("students");

		if (!updatedClass) {
			return sendError(res, 404, "Class not found");
		}

		if (studentIds.length > 0) {
			await User.updateMany(
				{ _id: { $in: studentIds } },
				{ $set: { studentClass: updatedClass._id } },
			);
		}
		if (removedStudentIds.length > 0) {
			await User.updateMany(
				{ _id: { $in: removedStudentIds } },
				{ $unset: { studentClass: 1 } },
			);
		}

		await logActivity({
			userId: req.user._id,
			action: ActivityAction.UPDATE_CLASS,
			description: `Updated class: ${updatedClass.name}`,
		});

		sendSuccess(res, 200, "Class updated successfully", updatedClass);
	} catch (error) {
		if (error instanceof z.ZodError) {
			return sendError(res, 400, "Validation failed", {
				issues: error.issues,
			});
		}
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};

// @desc    5. Delete a class by ID
// @route   DELETE /api/classes/:id
// @access  Private/Admin
export const deleteClass = async (req: AuthRequest, res: Response) => {
	try {
		const { id } = req.params;

		if (!req.user) {
			return sendError(res, 401, "Authentication required");
		}

		const classDoc = await Class.findByIdAndDelete(id);

		if (!classDoc) {
			return sendError(res, 404, "Class not found");
		}

		const studentIds = (classDoc.students ?? []).map((value) =>
			value.toString(),
		);
		if (studentIds.length > 0) {
			await User.updateMany(
				{ _id: { $in: studentIds }, studentClass: classDoc._id },
				{ $unset: { studentClass: 1 } },
			);
		}

		await logActivity({
			userId: req.user._id,
			action: ActivityAction.DELETE_CLASS,
			description: `Deleted class: ${classDoc.name}`,
		});

		sendSuccess(res, 200, "Class deleted successfully", classDoc);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};
