// import express from "express";
// import {
// 	deleteUser,
// 	getAllUsers,
// 	getUser,
// 	loginUser,
// 	logoutUser,
// 	getCurrentUser,
// 	registerAdminUser,
// 	registerUser,
// 	refreshAuth,
// 	resendVerificationCode,
// 	updateUser,
// 	verifyEmail,
// } from "../controllers/user.ts";
// import { authorize, protect } from "../middleware/auth.ts";
// import { UserRole } from "../models/user.ts";

// const userRoutes = express.Router();

// userRoutes.post("/self-register", registerAdminUser);

// // Register users: Admins and Teachers only performs this.
// // The controller must enforce which roles each caller may assign.

// userRoutes.post(
// 	"/register",
// 	protect,
// 	authorize([UserRole.ADMIN]),
// 	registerUser,
// );

// // Public email verification endpoints.
// // Apply appropriate rate limits in app.ts.
// userRoutes.post("/verify-email", verifyEmail);

// userRoutes.post("/resend-verification-code", resendVerificationCode);

// // Public login endpoint.
// userRoutes.post("/login", loginUser);

// // Authenticated logout endpoint.
// userRoutes.post("/logout", protect, logoutUser);

// // Public refresh endpoint.
// userRoutes.post("/refresh", refreshAuth);

// userRoutes.get("/me", protect, getCurrentUser);

// // update user endpoint. Only Admins and Teachers can update users.
// userRoutes.patch("/:id", protect, authorize([UserRole.ADMIN]), updateUser);

// // delete user endpoint. Only Admins and Teachers can delete users.
// userRoutes.delete("/:id", protect, authorize([UserRole.ADMIN]), deleteUser);

// export default userRoutes;

// // get user endpoint. Only Admins and Teachers can get users.
// userRoutes.get(
// 	"/:id",
// 	protect,
// 	authorize([UserRole.ADMIN, UserRole.TEACHER]),
// 	getUser,
// );

// // get all users endpoint. Only Admins and Teachers can get all users.
// userRoutes.get(
// 	"/",
// 	protect,
// 	authorize([UserRole.ADMIN, UserRole.TEACHER]),
// 	getAllUsers,
// );

// //# sourceMappingURL=userRoutes.js.map


// ================== NEW CODE ==================
// ================== NEW CODE ==================
// ================== NEW CODE ==================

import { Router } from "express";
import { authenticate } from "../middleware/authenticate.ts";
import { authorize, requirePermission } from "../middleware/authorize.ts";
import { UserRole, Permission } from "../types/auth.ts";
import { getAdminDashboardData, inviteUser, updateUserPermissions } from "../controllers/user.ts";

const router = Router();

router.use(authenticate);

// Only Admins can create users.
router.post("/invite", authorize(UserRole.ADMIN), inviteUser);

// Admin only.
router.patch(
	"/:id/permissions",
	authorize(UserRole.ADMIN),
	updateUserPermissions,
);

router.get(
	"/admin-dashboard-data",
	requirePermission(Permission.ADMIN_DASHBOARD_ACCESS),
	getAdminDashboardData,
);

export default router;
