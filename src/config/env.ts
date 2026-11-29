import dotenv from "dotenv";
import { z } from "zod";

dotenv.config();

const envSchema = z.object({
	NODE_ENV: z
		.enum(["development", "test", "production"])
		.default("development"),
	PORT: z.coerce.number().int().positive().default(5000),
	HOST: z.string().optional(),
	MONGODBURI: z.string().min(1, "MONGODBURI is required"),
	PROJECT_NAME: z.string(),
	JWT_SECRET: z.string().min(1, "JWT_SECRET is required"),
	JWT_REFRESH_SECRET: z.string().min(1).optional(),
	JWT_ACCESS_EXPIRES_IN: z.string().default("60m"),
	JWT_REFRESH_EXPIRES_IN: z.string().default("7d"),
	FROM_EMAIL: z.string().email("Invalid sender email"),
	MONGO_RETRIES: z.coerce.number().int().min(0).default(3),
	MONGO_RETRY_DELAY_MS: z.coerce.number().int().min(0).default(2000),
	FRONTEND_DEV_URL: z.string().url().optional(),
	FRONTEND_PROD_URL: z.string().url().optional(),
	CORS_ORIGINS: z.string().optional(),
	COOKIE_DOMAIN: z.string().optional(),
	EDUNEXUS_BREVO_API_KEY: z.string(),
	GOOGLE_GENERATIVE_AI_API_KEY: z.string().optional(),
	GROQ_API_KEY: z.string().optional(),
	OPENROUTER_API_KEY: z.string().optional(),
	CEREBRAS_API_KEY: z.string().optional(),
	GOOGLE_GENERATIVE_AI_MODELS: z
		.string()
		.optional()
		.default("gemini-3.8-flash"),
	GROQ_MODELS: z.string().optional(),
	OPENROUTER_MODELS: z.string().optional(),
	CEREBRAS_MODELS: z.string().optional(),
});

const parsedEnv = envSchema.safeParse(process.env);

if (!parsedEnv.success) {
	const issues = parsedEnv.error.issues
		.map((issue) => `${issue.path.join(".") || "env"}: ${issue.message}`)
		.join("\n");
	throw new Error(`Environment validation failed:\n${issues}`);
}

function parseOrigins(value: string | undefined) {
	return value
		?.split(",")
		.map((origin) => origin.trim())
		.filter(Boolean);
}

function uniqueOrigins(origins: Array<string | undefined>) {
	return [
		...new Set(origins.filter((origin): origin is string => Boolean(origin))),
	];
}

const envValues = parsedEnv.data;

export const env = {
	nodeEnv: envValues.NODE_ENV,
	port: envValues.PORT,
	host:
		envValues.HOST ??
		(envValues.NODE_ENV === "production" ? "0.0.0.0" : "localhost"),
	edunexusBrevoApiKey: envValues.EDUNEXUS_BREVO_API_KEY,
	fromEmail: envValues.FROM_EMAIL,
	projectName: envValues.PROJECT_NAME,
	mongoDbUri: envValues.MONGODBURI,
	jwtSecret: envValues.JWT_SECRET,
	jwtRefreshSecret: envValues.JWT_REFRESH_SECRET ?? envValues.JWT_SECRET,
	jwtAccessExpiresIn: envValues.JWT_ACCESS_EXPIRES_IN,
	jwtRefreshExpiresIn: envValues.JWT_REFRESH_EXPIRES_IN,
	mongoRetries: envValues.MONGO_RETRIES,
	mongoRetryDelayMs: envValues.MONGO_RETRY_DELAY_MS,
	frontendDevUrl: envValues.FRONTEND_DEV_URL,
	frontendProdUrl: envValues.FRONTEND_PROD_URL,
	allowedOrigins: uniqueOrigins([
		...(parseOrigins(envValues.CORS_ORIGINS) ?? []),
		envValues.FRONTEND_DEV_URL,
		envValues.FRONTEND_PROD_URL,
	]),
	cookieDomain: envValues.COOKIE_DOMAIN,
	googleGenerativeAiApiKey: envValues.GOOGLE_GENERATIVE_AI_API_KEY,
	groqApiKey: envValues.GROQ_API_KEY,
	openRouterApiKey: envValues.OPENROUTER_API_KEY,
	cerebrasApiKey: envValues.CEREBRAS_API_KEY,
	googleGenerativeAiModels: parseOrigins(envValues.GOOGLE_GENERATIVE_AI_MODELS),
	groqModels: parseOrigins(envValues.GROQ_MODELS),
	openRouterModels: parseOrigins(envValues.OPENROUTER_MODELS),
	cerebrasModels: parseOrigins(envValues.CEREBRAS_MODELS),
};

export const hasMongoDbUri = env.mongoDbUri.length > 0;
