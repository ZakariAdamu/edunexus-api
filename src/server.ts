import { createApp } from "./app.ts";
import { env } from "./config/env.ts";
import mongoose from "mongoose";
import { initializeMongoConnection } from "./db/mongo.ts";

function handleServerError(error: NodeJS.ErrnoException) {
	if (error.code === "EADDRINUSE") {
		console.error(
			`Port ${env.port} is already in use. Stop the running process or change PORT in .env.`,
		);
		process.exit(1);
	}

	console.error(`🚨 Server failed to start: ${error.message}`);
	process.exit(1);
}

async function startServer() {
	let attemptsLeft = env.mongoRetries;
	let mongoStatus = await initializeMongoConnection();

	while (!mongoStatus.connected && attemptsLeft > 0) {
		console.warn(
			`❌🚨❌ MongoDB connection failed: ${mongoStatus.message}. Retrying (${attemptsLeft} attempts left)...`,
		);
		if (mongoStatus.errorStack) {
			console.error("❌🚨❌ MongoDB error stack:", mongoStatus.errorStack);
		}
		await new Promise((r) => setTimeout(r, env.mongoRetryDelayMs));
		attemptsLeft -= 1;
		mongoStatus = await initializeMongoConnection();
	}

	if (!mongoStatus.connected) {
		console.error(`❌🚨❌  MongoDB connection failed: ${mongoStatus.message}`);
		if (mongoStatus.errorStack) {
			console.error("❌🚨❌ MongoDB error stack:", mongoStatus.errorStack);
		}
		process.exit(1);
	}

	console.log(
		"🟢 MongoDB connection established successfully 🚀. Starting server...",
	);

	const app = createApp();

	const port = app.get("port");
	const host = app.get("host");

	const server = app.listen(port, host, () => {
		const displayUrl =
			env.nodeEnv === "production" ? `port ${port}` : `http://${host}:${port}`;
		console.log(
			`🟢 ${env.projectName} server listening on ${displayUrl} 🚀🚀 Happy coding! 🚀🚀`,
		);
	});

	server.on("error", handleServerError);

	const shutdown = (signal: string) => {
		console.log(`Received ${signal}. Closing server gracefully...`);
		server.close(async () => {
			await mongoose.disconnect();
			process.exit(0);
		});
		setTimeout(() => process.exit(1), 10_000).unref();
	};

	process.once("SIGTERM", () => shutdown("SIGTERM"));
	process.once("SIGINT", () => shutdown("SIGINT"));
}

void startServer();
