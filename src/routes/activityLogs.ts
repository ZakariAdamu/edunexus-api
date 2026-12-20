import express from "express";
import { getAllActivities } from "../controllers/activitiesLog.ts";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize } from "../middleware/authorize.ts";
import { UserRole } from "../models/user.ts";
// import activityLogs from "../models/activityLogs.ts";

// ====================== ACTIVITY LOGS ROUTES ======================
// We will handle all the activity logs routes here.

export const logsRouter = express.Router();

// GET /api/activity-logs
// Access: Private/Admin

logsRouter.get("/", authenticate, authorize(UserRole.ADMIN), getAllActivities);
