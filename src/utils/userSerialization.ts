import type { IUser } from "../models/user.ts";

export type SafeUser = {
	_id: unknown;
	email: string;
	role: IUser["role"];
	permissions: IUser["permissions"];
	status: IUser["status"];
};

export function toSafeUser(user: IUser): SafeUser {
	return {
		_id: user._id,
		email: user.email,
		role: user.role,
		permissions: user.permissions,
		status: user.status,
	};
}
