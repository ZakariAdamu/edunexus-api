import { Router } from "express";
import {
    acceptInvite,
	bootstrap,
	login,
	logout,
	me,
    refresh,
} from "../controllers/auth.ts";
import { authenticate } from "../middleware/authenticate.ts";
import { validate } from "../middleware/validate.ts";
import { acceptInviteSchema, bootstrapSchema, loginSchema } from "../schemas/auth.ts";

const router = Router();

// Public routes
router.post("/bootstrap", validate(bootstrapSchema), bootstrap);
router.post("/login", validate(loginSchema), login);
router.post("/refresh", refresh);
router.post("/accept-invite", validate(acceptInviteSchema), acceptInvite);

// Protected routes
router.get("/me", authenticate, me);
router.post("/logout", authenticate, logout);

export default router;
