import express from "express";
import { getDashboardStats } from "../controllers/dashboard.ts";
import { authorize, protect } from "../middleware/auth.ts";
import { UserRole } from "../models/user.ts";

const dashboardRoutes = express.Router();

// Get dashboard statistics (role-based)
dashboardRoutes.get(
	"/",
	protect,
	authorize([UserRole.ADMIN, UserRole.TEACHER, UserRole.STUDENT]),
	getDashboardStats,
);

// Get AI Insight for the dashboard (Admin and Teacher only)
// dashboardRoutes.post(
//     "/insight",
//     protect,
//     authorize([UserRole.ADMIN, UserRole.TEACHER]),generateDashboardInsight,)

export default dashboardRoutes;
