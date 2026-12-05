import type { Response } from "express";

import { sendError, sendSuccess } from "../lib/response.ts";
import type { AuthRequest } from "../middleware/auth.ts";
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
export const getDashboardStats = async (req: AuthRequest, res: Response) => {
	try {
		const user = req.user;
		if (!user) {
			return sendError(res, 401, "Authentication required");
		}
		let stats: Record<string, unknown> = {};

		// Get last 5 activities system-wide (Admin) or other users
		const activityQuery = user.role === "admin" ? {} : { userId: user._id };
		const recentActivities = await ActivityLog.find(activityQuery)
			.sort({ createdAt: -1 })
			.limit(5)
			.populate("user", "name email role");

		const formattedActivity = recentActivities.map((activity) => {
			const populatedUser = activity.user as unknown as {
				name?: string;
			} | null;
			const userName = populatedUser?.name ?? "Unknown User";
			return `${userName} - ${activity.action} - ${activity.description} (${new Date(activity.createdAt).toLocaleString([], { hour: "2-digit", minute: "2-digit" })})`;
		});

		if (user.role === "admin") {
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
		} else if (user.role === "teacher") {
			// 1. Count classes assigned to teacher
			const myClassesCount = await Class.countDocuments({
				classTeacher: user._id,
			});

			// 2. Pending Grading: Submissions for exams where the teacher is assigned and not graded yet
			const myExams = await Exam.find({ teacher: user._id });
			const myExamIds = myExams.map((exam) => exam._id);
			const pendingGradingCount = await ExamSubmission.countDocuments({
				exam: { $in: myExamIds },
				score: 0, // Assuming score 0 means not graded,
			});
			// 3. Next duty class (find timetables where teacher is teaching today)
			const today = getTodayName();
			const nextDuty = await Timetable.findOne({
				day: today,
				teacher: user._id,
			}).sort({ startTime: 1 });

			stats.nextDuty = nextDuty
				? {
						class: nextDuty.class,
						subject: nextDuty.schedule.map((sche) =>
							sche.periods.map((period) => period.subject),
						),
						startTime: nextDuty.schedule.map((sche) =>
							sche.periods.map((period) => period.startTime),
						),
						endTime: nextDuty.schedule.map((sche) =>
							sche.periods.map((period) => period.endTime),
						),
					}
				: null;

			stats = {
				myClassesCount,
				pendingGradingCount,
				nextDuty: stats.nextDuty,
				recentActivities: formattedActivity,
			};
		} else if (user.role === "student") {
			// 1. Count subjects enrolled (assuming studentClass has subjects)
			const student = await User.findById(user._id).populate("studentClass");
			const subjectsCount = await User.findById(user._id)
				.populate("studentSubjects")
				.then((user) => user?.studentSubjects?.length || 0);

			// 2. Upcoming exams for the student's class
			const upcomingExams = await Exam.find({
				class: student?.studentClass?._id,
				date: { $gte: new Date() },
			})
				.sort({ date: 1 })
				.limit(5);

			// 3. Pending assignments/exams
			const pendingExamsCount = await Exam.countDocuments({
				class: student?.studentClass?._id,
				date: { $gte: new Date() },
				isActive: true,
			});

			// 4. Attendance percentage (mocked for now)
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
