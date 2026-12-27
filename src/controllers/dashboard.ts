import type { Request, Response } from "express";
import mongoose from "mongoose";

import { sendError, sendSuccess } from "../lib/response.ts";
import ActivityLog from "../models/activityLogs.ts";

import User, { UserRole } from "../models/user.ts";
import Class from "../models/class.ts";
import Exam from "../models/exam.ts";
import ExamSubmission from "../models/examSubmission.ts";
import Timetable from "../models/timetable.ts";

// Helper to get day name (e.g., "Monday") from a Date object
const getTodayName = () =>
	new Date().toLocaleDateString("en-US", { weekday: "long" });

// @desc Get Dashboard Statistics (Role Based)
// @route GET /api/dashboard
// @access Private
export const getDashboardStats = async (req: Request, res: Response) => {
	try {
		const user = req.user;
		if (!user) {
			return sendError(res, 401, "Authentication required");
		}
		let stats: Record<string, unknown> = {};
		const userObjectId = new mongoose.Types.ObjectId(user.userId);

		// Get last 5 activities system-wide (Admin) or for the current user
		const activityQuery =
			user.role === UserRole.ADMIN ? {} : { user: userObjectId };
		const recentActivities = await ActivityLog.find(activityQuery)
			.sort({ createdAt: -1 })
			// .limit(5)
			.populate("user", "email role");

		const formattedActivity = recentActivities.map((activity) => {
			const populatedUser = activity.user as unknown as {
				email?: string;
			} | null;
			const userName = populatedUser?.email ?? "Unknown User";
			return `${userName} - ${activity.action} - ${activity.description} (${new Date(activity.createdAt).toLocaleString([], { hour: "2-digit", minute: "2-digit" })})`;
		});

		if (user.role === UserRole.ADMIN) {
			const totalStudents = await User.countDocuments({
				role: UserRole.STUDENT,
			});
			const totalTeachers = await User.countDocuments({
				role: UserRole.TEACHER,
			});
			const activeExams = await Exam.countDocuments({ isActive: true });

			// Mocking Attendance (You'd need an Attendance Model for real data)
			const avgAttendance = 95.5;

			stats = {
				totalStudents,
				totalTeachers,
				activeExams,
				avgAttendance,
				recentActivities: formattedActivity,
			};
		} else if (user.role === UserRole.TEACHER) {
			// 1. Count classes assigned to teacher
			const myClassesCount = await Class.countDocuments({
				classTeacher: userObjectId,
			});

			// 2. Pending Grading: Submissions for exams where the teacher is assigned and not graded yet
			const myExams = await Exam.find({ teacher: userObjectId });
			const myExamIds = myExams.map((exam) => exam._id);
			const pendingGradingCount = await ExamSubmission.countDocuments({
				exam: { $in: myExamIds },
				score: 0, // Assuming score 0 means not graded,
			});
			// 3. Next duty class (find timetables where teacher is teaching today)
			const today = getTodayName();
			const nextDuty = await Timetable.findOne({
				"schedule.day": today,
				"schedule.periods.teacher": userObjectId,
			});

			stats = {
				myClassesCount,
				pendingGradingCount,
				nextDuty: nextDuty
					? {
							class: nextDuty.class,
							schedule: nextDuty.schedule,
						}
					: null,
				recentActivities: formattedActivity,
			};
		} else if (user.role === UserRole.STUDENT) {
			const studentClass = await Class.findOne({
				students: userObjectId,
			}).select("_id subjects");
			const subjectsCount = studentClass?.subjects?.length || 0;

			// Upcoming / pending exams for the student's class
			const classFilter = studentClass?._id
				? { class: studentClass._id, isActive: true }
				: null;

			const upcomingExams = classFilter
				? await Exam.find({
						...classFilter,
						dueDate: { $gte: new Date() },
					})
						.sort({ dueDate: 1 })
						.limit(5)
				: [];

			const pendingExamsCount = classFilter
				? await Exam.countDocuments({
						...classFilter,
						dueDate: { $gte: new Date() },
					})
				: 0;

			// Attendance percentage (mocked for now)
			const attendancePercentage = 92.3;

			stats = {
				subjectsCount,
				upcomingExams: upcomingExams.map((exam) => ({
					title: exam.title,
					date: exam.dueDate,
					duration: exam.duration,
				})),
				pendingExamsCount,
				attendancePercentage,
				recentActivities: formattedActivity,
			};
		} else {
			return sendError(res, 403, "Unauthorized role");
		}

		sendSuccess(res, 200, "Dashboard stats retrieved successfully", stats);
	} catch (error) {
		return sendError(
			res,
			500,
			error instanceof Error ? error.message : "Server error",
		);
	}
};
