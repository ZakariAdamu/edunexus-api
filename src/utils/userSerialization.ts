import type { IUser } from "../models/user.ts";

export type SafeUser = {
	_id: unknown;
	name: string;
	email: string;
	role: IUser["role"];
	isActive: boolean;
	isVerified: boolean;
	studentClass?: IUser["studentClass"];
	studentSubjects?: IUser["studentSubjects"];
	teacherSubjects?: IUser["teacherSubjects"];
};

export function toSafeUser(user: IUser): SafeUser {
	return {
		_id: user._id,
		name: user.name,
		email: user.email,
		role: user.role,
		isActive: user.isActive ?? true,
		isVerified: user.isVerified ?? false,
		studentClass: user.studentClass,
		studentSubjects: user.studentSubjects,
		teacherSubjects: user.teacherSubjects,
	};
}
