export enum UserRole {
	ADMIN = "admin",
	TEACHER = "teacher",
	STUDENT = "student",
	PARENT = "parent",
}

export enum Permission {
	ADMIN_DASHBOARD_ACCESS = "admin_dashboard_access",
	USER_CREATE = "user.create",
	USER_UPDATE = "user.update",
	USER_DELETE = "user.delete",
	USER_MANAGE_ROLES = "user.manage_roles",
	USER_MANAGE_PERMISSIONS = "user.manage_permissions",
	CLASS_CREATE = "class.create",
	CLASS_UPDATE = "class.update",
	CLASS_DELETE = "class.delete",
	CLASS_MANAGE_STUDENTS = "class.manage_students",
	CLASS_MANAGE_TEACHERS = "class.manage_teachers",
	SUBJECT_CREATE = "subject.create",
}

export interface AuthUserPayload {
	userId: string;
	role: UserRole;
	permissions?: Permission[];
}

export interface AuthenticatedUser {
	id: string;
	name: string;
	email: string;
	role: UserRole;
	permissions: Permission[];
	isActive?: boolean;
	studentClass?: string | null;
	studentSubjects?: string[];
	teacherSubjects?: string[];
	isVerified?: boolean;
	createdAt: Date;
	updatedAt: Date;
}

// Extend Express Request globally so `req.user` is typed everywhere
declare module "express" {
	interface Request {
		user?: AuthUserPayload;
	}
}
