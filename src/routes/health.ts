import { Router, type Request, type Response } from "express";
import { getMongoStatus } from "../db/mongo.ts";
import { sendError, sendSuccess } from "../lib/response.ts";
import { env } from "../config/env.ts";

export const healthRouter = Router();

healthRouter.get("/", (_request: Request, response: Response) => {
	const mongo = getMongoStatus();

	if (!mongo.connected) {
		return sendError(response, 503, "Service unavailable", {
			service: `${env.projectName} API`,
			timestamp: new Date().toISOString(),
			port: env.port,
			host: env.host,
			database: {
				provider: "mongodb",
				status: mongo.connected,
			},
		});
	}

	return sendSuccess(response, 200, "Service is healthy", {
		service: `${env.projectName} API`,
		timestamp: new Date().toISOString(),
		port: env.port,
		host: env.host,
		database: {
			provider: "mongodb",
			status: mongo.connected,
		},
	});
});
