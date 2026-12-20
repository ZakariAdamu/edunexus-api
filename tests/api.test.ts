import { beforeEach, describe, expect, it, vi } from "vitest";
import request from "supertest";

const mocks = vi.hoisted(() => ({
	findUserById: vi.fn(),
	findOneUser: vi.fn(),
	findOneClass: vi.fn(),
	findClassById: vi.fn(),
	createClass: vi.fn(),
	logActivity: vi.fn(),
	inngestSend: vi.fn(),
	verifyToken: vi.fn(),
	findUsers: vi.fn(),
	updateUsers: vi.fn(),
	findOneSubject: vi.fn(),
	createSubject: vi.fn(),
	findAcademicYearById: vi.fn(),
	findOneAcademicYear: vi.fn(),
	updateManyAcademicYears: vi.fn(),
}));

vi.mock("../src/config/env.ts", () => ({
	hasMongoDbUri: true,
	env: {
		nodeEnv: "test",
		port: 5000,
		host: "localhost",
		projectName: "EduNexus",
		allowedOrigins: ["http://localhost:3000"],
		mongoDbUri: "mongodb://127.0.0.1:27017/edunexus_test",
		jwtSecret: "test-secret",
		jwtRefreshSecret: "test-refresh-secret",
		jwtAccessExpiresIn: "15m",
		jwtRefreshExpiresIn: "7d",
		cookieDomain: undefined,
		mongoRetries: 0,
		mongoRetryDelayMs: 0,
	},
}));

vi.mock("../src/utils/jwt.ts", () => ({
	ACCESS_TOKEN_COOKIE: "accessToken",
	REFRESH_TOKEN_COOKIE: "refreshToken",
	LEGACY_TOKEN_COOKIE: "jwtToken",
	extractCookieToken: (cookies: Record<string, unknown>, name: string) => {
		const value = cookies[name];
		return typeof value === "string" ? value : null;
	},
	extractBearerToken: (authorizationHeader?: string | null) => {
		if (!authorizationHeader) return null;
		const [scheme, token] = authorizationHeader.split(" ");
		return scheme?.toLowerCase() === "bearer" && token ? token : null;
	},
	verifyToken: mocks.verifyToken,
	createAuthTokens: vi.fn(() => ({
		accessToken: "access",
		refreshToken: "refresh",
	})),
	setAuthCookies: vi.fn(),
	clearAuthCookies: vi.fn(),
}));

vi.mock("../src/models/user.ts", () => {
	class MockUser {
		_id = "507f1f77bcf86cd799439011";
		name = "";
		email = "";
		role = "student";
		isActive = true;
		isVerified = false;

		constructor(user: Record<string, unknown> = {}) {
			Object.assign(this, user);
		}

		async save() {}
	}
	const MockUserModel = Object.assign(MockUser, {
		findById: mocks.findUserById,
		findOne: mocks.findOneUser,
		countDocuments: vi.fn().mockResolvedValue(0),
		find: mocks.findUsers,
		updateMany: mocks.updateUsers,
	});
	return {
		default: MockUserModel,
		UserRole: {
			ADMIN: "admin",
			TEACHER: "teacher",
			STUDENT: "student",
			PARENT: "parent",
		},
	};
});

vi.mock("../src/models/class.ts", () => ({
	default: {
		findOne: mocks.findOneClass,
		findById: mocks.findClassById,
		create: mocks.createClass,
		countDocuments: vi.fn().mockResolvedValue(0),
		find: vi.fn().mockReturnValue({ populate: vi.fn().mockResolvedValue([]) }),
	},
}));

vi.mock("../src/models/subject.ts", () => ({
	default: {
		findOne: mocks.findOneSubject,
		create: mocks.createSubject,
		countDocuments: vi.fn().mockResolvedValue(0),
		find: vi.fn().mockImplementation((query: Record<string, unknown>) => {
			if (query && "_id" in query) {
				return Promise.resolve([]);
			}
			return {
				skip: vi.fn().mockReturnThis(),
				limit: vi.fn().mockResolvedValue([]),
			};
		}),
		findById: vi.fn(),
		findByIdAndDelete: vi.fn(),
	},
}));

vi.mock("../src/models/academicYear.ts", () => {
	const Model = Object.assign(function MockAcademicYear() {}, {
		findById: mocks.findAcademicYearById,
		findOne: mocks.findOneAcademicYear,
		updateMany: mocks.updateManyAcademicYears,
		countDocuments: vi.fn().mockResolvedValue(0),
		find: vi.fn().mockReturnValue({
			sort: vi.fn().mockReturnThis(),
			skip: vi.fn().mockReturnThis(),
			limit: vi.fn().mockResolvedValue([]),
		}),
	});
	return { default: Model };
});

vi.mock("../src/services/activityLog.service.ts", () => ({
	logActivity: mocks.logActivity,
}));

vi.mock("../src/services/email.service.ts", () => ({
	transporter: { verify: vi.fn((callback) => callback(null)) },
	sendVerificationEmail: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("../src/inngest/index.ts", () => ({
	inngest: { send: mocks.inngestSend },
}));

vi.mock("../src/inngest/functions/generateTimetable.ts", () => ({
	generateTimeTable: { id: "generate-timetable" },
}));

vi.mock("../src/inngest/functions/generateExams.ts", () => ({
	generateExams: { id: "generate-exam" },
}));

vi.mock("inngest/express", () => ({
	serve: vi.fn(
		() => (_req: unknown, _res: unknown, next: () => void) => next(),
	),
}));

import { createApp } from "../src/app.ts";
import { signupSchema } from "../src/schemas/user.schema.ts";
import { generateVerificationCode } from "../src/utils/verificationCode.ts";

const app = createApp();

function authenticatedAdminCookie() {
	mocks.verifyToken.mockReturnValue({
		sub: "507f1f77bcf86cd799439011",
		tokenType: "access",
	});
	mocks.findUserById.mockReturnValue({
		select: vi.fn().mockResolvedValue({
			_id: "507f1f77bcf86cd799439011",
			name: "Test Admin",
			role: "admin",
			isActive: true,
			refreshTokenVersion: 0,
		}),
	});
	return ["accessToken=valid-token"];
}

describe("EduNexus critical API behavior", () => {
	beforeEach(() => {
		mocks.verifyToken.mockReset();
		mocks.findUserById.mockReset();
		mocks.findOneUser.mockReset();
		mocks.findOneClass.mockReset();
		mocks.createClass.mockReset();
		mocks.logActivity.mockReset().mockResolvedValue(undefined);
		mocks.inngestSend.mockReset().mockResolvedValue(undefined);
		mocks.findUsers.mockReset().mockResolvedValue([]);
		mocks.updateUsers.mockReset().mockResolvedValue({ modifiedCount: 0 });
		mocks.findOneSubject.mockReset();
		mocks.createSubject.mockReset();
		mocks.findAcademicYearById.mockReset().mockResolvedValue({
			_id: "507f1f77bcf86cd799439014",
			isActive: true,
		});
		mocks.findOneAcademicYear.mockReset();
		mocks.updateManyAcademicYears.mockReset();
		mocks.findClassById.mockReset().mockResolvedValue({
			_id: "507f1f77bcf86cd799439013",
			academicYear: "507f1f77bcf86cd799439014",
		});
	});

	it("rejects protected and insufficient-role requests", async () => {
		await request(app).post("/api/classes").send({}).expect(401);

		mocks.verifyToken.mockReturnValue({
			sub: "507f1f77bcf86cd799439012",
			tokenType: "access",
		});
		mocks.findUserById.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: "507f1f77bcf86cd799439012",
				name: "Test Student",
				role: "student",
				isActive: true,
				refreshTokenVersion: 0,
			}),
		});

		await request(app)
			.post("/api/classes")
			.set("Cookie", "accessToken=valid-token")
			.send({ name: "Student Attempt" })
			.expect(403);
	});

	it("rejects invalid user registration payloads", async () => {
		authenticatedAdminCookie();

		const response = await request(app)
			.post("/api/users/register")
			.set("Cookie", "accessToken=valid-token")
			.send({
				name: "",
				email: "not-an-email",
				password: "short",
				confirmPassword: "different",
				role: "student",
			})
			.expect(400);

		expect(response.body.status).toBe("error");
		expect(response.body.message).toBe("Validation error");
	});

	it("defaults an omitted registration role to student", () => {
		const payload = signupSchema.parse({
			name: "Alex Morgan",
			email: "alex.morgan@example.com",
			password: "Example123!",
			confirmPassword: "Example123!",
		});

		expect(payload.role).toBe("student");
	});

	it("allows public student registration without accepting a role override", async () => {
		mocks.findOneUser.mockResolvedValue(null);

		const response = await request(app)
			.post("/api/users/self-register")
			.send({
				name: "Alex Morgan",
				email: "alex.morgan@example.com",
				password: "Example123!",
				confirmPassword: "Example123!",
				role: "admin",
			})
			.expect(201);

		expect(response.body.data.user.role).toBe("student");
	});

	it("returns the authenticated user's safe profile from /me", async () => {
		authenticatedAdminCookie();

		const response = await request(app)
			.get("/api/users/me")
			.set("Cookie", "accessToken=valid-token")
			.expect(200);

		expect(response.body.data.user.name).toBe("Test Admin");
		expect(response.body.data.user.role).toBe("admin");
	});

	it("creates a valid class for an authenticated admin", async () => {
		authenticatedAdminCookie();
		mocks.findOneClass.mockResolvedValue(null);
		mocks.createClass.mockResolvedValue({
			_id: "507f1f77bcf86cd799439013",
			name: "Grade 10 A",
			academicYear: "507f1f77bcf86cd799439014",
			capacity: 30,
		});

		const response = await request(app)
			.post("/api/classes")
			.set("Cookie", "accessToken=valid-token")
			.send({
				name: "Grade 10 A",
				academicYear: "507f1f77bcf86cd799439014",
				subjects: [],
				students: [],
				capacity: 30,
			})
			.expect(201);

		expect(response.body.status).toBe("success");
		expect(response.body.data.name).toBe("Grade 10 A");
		expect(mocks.createClass).toHaveBeenCalledOnce();
	});

	it("dispatches timetable generation without calling external AI services", async () => {
		authenticatedAdminCookie();

		const response = await request(app)
			.post("/api/timetables/generate")
			.set("Cookie", "accessToken=valid-token")
			.send({
				classId: "507f1f77bcf86cd799439013",
				academicYear: "507f1f77bcf86cd799439014",
				settings: { startTime: "08:00", endTime: "15:00", periods: 7 },
			})
			.expect(200);

		expect(response.body.status).toBe("success");
		expect(mocks.inngestSend).toHaveBeenCalledWith({
			name: "generate/timetable",
			data: {
				classId: "507f1f77bcf86cd799439013",
				academicYear: "507f1f77bcf86cd799439014",
				settings: { startTime: "08:00", endTime: "15:00", periods: 7 },
			},
		});
	});

	it("rejects inactive access-token users", async () => {
		mocks.verifyToken.mockReturnValue({
			sub: "507f1f77bcf86cd799439012",
			tokenType: "access",
			refreshTokenVersion: 0,
		});
		mocks.findUserById.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: "507f1f77bcf86cd799439012",
				name: "Inactive User",
				role: "student",
				isActive: false,
				refreshTokenVersion: 0,
			}),
		});

		await request(app)
			.post("/api/classes")
			.set("Cookie", "accessToken=valid-token")
			.send({})
			.expect(403);
	});

	it("accepts a valid Bearer access token", async () => {
		authenticatedAdminCookie();
		mocks.findOneClass.mockResolvedValue(null);
		mocks.createClass.mockResolvedValue({
			_id: "507f1f77bcf86cd799439013",
			name: "Bearer Class",
			academicYear: "507f1f77bcf86cd799439014",
			capacity: 30,
		});

		await request(app)
			.post("/api/classes")
			.set("Authorization", "Bearer valid-token")
			.send({
				name: "Bearer Class",
				academicYear: "507f1f77bcf86cd799439014",
				subjects: [],
				students: [],
				capacity: 30,
			})
			.expect(201);
	});

	it("prevents a teacher from registering a privileged role", async () => {
		mocks.verifyToken.mockReturnValue({
			sub: "507f1f77bcf86cd799439012",
			tokenType: "access",
			refreshTokenVersion: 0,
		});
		mocks.findUserById.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: "507f1f77bcf86cd799439012",
				name: "Test Teacher",
				role: "teacher",
				isActive: true,
				refreshTokenVersion: 0,
			}),
		});

		await request(app)
			.post("/api/users/register")
			.set("Cookie", "accessToken=valid-token")
			.send({
				name: "New Admin",
				email: "admin@example.com",
				password: "StrongPassword123",
				confirmPassword: "StrongPassword123",
				role: "admin",
			})
			.expect(403);
	});

	it("rejects replayed refresh tokens with a stale version", async () => {
		mocks.verifyToken.mockReturnValue({
			sub: "507f1f77bcf86cd799439011",
			tokenType: "refresh",
			refreshTokenVersion: 0,
		});
		mocks.findUserById.mockResolvedValue({
			_id: "507f1f77bcf86cd799439011",
			isActive: true,
			refreshTokenVersion: 1,
			save: vi.fn().mockResolvedValue(undefined),
		});

		await request(app)
			.post("/api/users/refresh")
			.set("Cookie", "refreshToken=replayed-token")
			.expect(401);
	});

	it("does not expose password fields in login responses", async () => {
		mocks.findOneUser.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: "507f1f77bcf86cd799439011",
				name: "Safe Login",
				email: "safe@example.com",
				password: "hashed-secret",
				role: "student",
				isActive: true,
				isVerified: true,
				refreshTokenVersion: 0,
				matchPassword: vi.fn().mockResolvedValue(true),
			}),
		});

		const response = await request(app)
			.post("/api/users/login")
			.send({ email: "safe@example.com", password: "StrongPassword123" })
			.expect(200);

		expect(JSON.stringify(response.body)).not.toContain("hashed-secret");
		expect(JSON.stringify(response.body)).not.toContain("password");
	});

	it("prevents a teacher from deleting an administrator", async () => {
		mocks.verifyToken.mockReturnValue({
			sub: "507f1f77bcf86cd799439012",
			tokenType: "access",
			refreshTokenVersion: 0,
		});
		mocks.findUserById.mockReturnValue({
			select: vi.fn().mockResolvedValue({
				_id: "507f1f77bcf86cd799439012",
				name: "Test Teacher",
				role: "teacher",
				isActive: true,
				refreshTokenVersion: 0,
			}),
			_id: "507f1f77bcf86cd799439013",
			name: "Protected Admin",
			email: "protected@example.com",
			role: "admin",
			deleteOne: vi.fn().mockResolvedValue(undefined),
		});

		await request(app)
			.delete("/api/users/507f1f77bcf86cd799439013")
			.set("Cookie", "accessToken=valid-token")
			.expect(403);
	});

	it("generates independent four-digit verification codes", () => {
		const first = generateVerificationCode();
		const second = generateVerificationCode();
		expect(first).toMatch(/^\d{4}$/);
		expect(second).toMatch(/^\d{4}$/);
		expect(first).not.toBe(second);
	});

	it("synchronizes a valid student roster to studentClass", async () => {
		authenticatedAdminCookie();
		mocks.findOneClass.mockResolvedValue(null);
		mocks.findUsers.mockResolvedValue([
			{ _id: "507f1f77bcf86cd799439021", role: "student" },
			{ _id: "507f1f77bcf86cd799439022", role: "student" },
		]);
		mocks.createClass.mockResolvedValue({
			_id: "507f1f77bcf86cd799439013",
			name: "Grade 11 B",
			academicYear: "507f1f77bcf86cd799439014",
			students: ["507f1f77bcf86cd799439021", "507f1f77bcf86cd799439022"],
			capacity: 30,
		});

		await request(app)
			.post("/api/classes")
			.set("Cookie", "accessToken=valid-token")
			.send({
				name: "Grade 11 B",
				academicYear: "507f1f77bcf86cd799439014",
				subjects: [],
				students: ["507f1f77bcf86cd799439021", "507f1f77bcf86cd799439022"],
				capacity: 30,
			})
			.expect(201);

		expect(mocks.updateUsers).toHaveBeenCalledWith(
			{
				_id: { $in: ["507f1f77bcf86cd799439021", "507f1f77bcf86cd799439022"] },
			},
			{ $set: { studentClass: "507f1f77bcf86cd799439013" } },
		);
	});

	it("rejects students beyond class capacity", async () => {
		authenticatedAdminCookie();
		mocks.findUsers.mockResolvedValue([
			{ _id: "507f1f77bcf86cd799439021", role: "student" },
			{ _id: "507f1f77bcf86cd799439022", role: "student" },
		]);

		await request(app)
			.post("/api/classes")
			.set("Cookie", "accessToken=valid-token")
			.send({
				name: "Over Capacity",
				academicYear: "507f1f77bcf86cd799439014",
				subjects: [],
				students: ["507f1f77bcf86cd799439021", "507f1f77bcf86cd799439022"],
				capacity: 1,
			})
			.expect(400);
	});

	it("synchronizes valid teacher assignments to teacherSubjects", async () => {
		authenticatedAdminCookie();
		mocks.findOneSubject.mockResolvedValue(null);
		mocks.findUsers.mockResolvedValue([
			{ _id: "507f1f77bcf86cd799439031", role: "teacher" },
		]);
		mocks.createSubject.mockResolvedValue({
			_id: "507f1f77bcf86cd799439032",
			name: "Mathematics",
			code: "MATH101",
			teacher: ["507f1f77bcf86cd799439031"],
			isActive: true,
		});

		await request(app)
			.post("/api/subjects")
			.set("Cookie", "accessToken=valid-token")
			.send({
				name: "Mathematics",
				code: "MATH101",
				teacher: ["507f1f77bcf86cd799439031"],
				isActive: true,
			})
			.expect(201);

		expect(mocks.updateUsers).toHaveBeenCalledWith(
			{ _id: { $in: ["507f1f77bcf86cd799439031"] } },
			{ $addToSet: { teacherSubjects: "507f1f77bcf86cd799439032" } },
		);
	});

	it("rejects invalid academic-year date ranges", async () => {
		authenticatedAdminCookie();

		await request(app)
			.put("/api/academic-years/507f1f77bcf86cd799439041")
			.set("Cookie", "accessToken=valid-token")
			.send({
				fromYear: "2026-09-01",
				toYear: "2026-06-30",
			})
			.expect(400);
	});

	it("rejects invalid academic-year ObjectIds", async () => {
		authenticatedAdminCookie();

		await request(app)
			.put("/api/academic-years/not-an-id")
			.set("Cookie", "accessToken=valid-token")
			.send({ name: "2026-2027" })
			.expect(400);
	});
});
