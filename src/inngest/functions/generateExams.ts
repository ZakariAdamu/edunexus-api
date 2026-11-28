import mongoose from "mongoose";
import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createGroq } from "@ai-sdk/groq";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import { createCerebras } from "@ai-sdk/cerebras";
import { generateObject } from "ai";
import { z } from "zod";

import { inngest } from "../index.ts";
import Exam from "../../models/exam.ts";
import { env } from "../../config/env.ts";

interface ExamEventData {
	examId: string;
}

type FailureScope = "model" | "provider" | "fatal";

interface AIErrorDetails {
	status?: number;
	message: string;
	code?: string;
}

function parseModelList(value?: string | string[]): string[] {
	if (Array.isArray(value)) {
		return [...new Set(value.map((model) => model.trim()).filter(Boolean))];
	}

	return [
		...new Set(
			(value ?? "")
				.split(",")
				.map((model) => model.trim())
				.filter(Boolean),
		),
	];
}

function getAIErrorDetails(error: unknown): AIErrorDetails {
	const err = error as Record<string, unknown>;
	const statusValue = err?.statusCode ?? err?.status;
	const status = typeof statusValue === "number" ? statusValue : undefined;
	const message = [err?.message, err?.responseBody, err?.body, err?.code]
		.filter(Boolean)
		.map((part) => (typeof part === "string" ? part : JSON.stringify(part)))
		.join(" ")
		.toLowerCase();

	return {
		status,
		message,
		code: typeof err?.code === "string" ? err.code : undefined,
	};
}

function classifyAIError(error: unknown): FailureScope {
	const { status, message } = getAIErrorDetails(error);

	if (
		status === 401 ||
		status === 402 ||
		status === 403 ||
		status === 429 ||
		/quota|resource_exhausted|insufficient_quota|billing|payment required|credits exhausted|rate limit exceeded/.test(
			message,
		)
	) {
		return "provider";
	}

	if (
		status === 404 ||
		status === 408 ||
		(status !== undefined && status >= 500) ||
		/model not found|unknown model|model unavailable|deprecated model|no object generated|invalid json|json parsing|schema validation|timeout|fetch failed|network error|econnreset|etimedout/.test(
			message,
		)
	) {
		return "model";
	}

	return "fatal";
}

export const generateExams = inngest.createFunction(
	{
		id: "generate-exam",
		retries: 0,
		triggers: [{ event: "generate/exam" }],
	},
	async ({ event, step }) => {
		const { examId } = event.data as ExamEventData;
		if (!mongoose.isValidObjectId(examId)) {
			throw new Error("Invalid exam generation event data.");
		}

		const examContext = await step.run("fetch-exam-context", async () => {
			const exam = await Exam.findById(examId)
				.populate("subject", "name code")
				.populate("class", "name");

			if (!exam) {
				throw new Error(`Exam ${examId} not found.`);
			}

			if (!exam.isActive && exam.questions.length > 0) {
				throw new Error("This exam already has generated questions.");
			}

			const subject = exam.subject as unknown as { name: string; code: string };
			const classData = exam.class as unknown as { name: string };
			const count =
				Number.isInteger(exam.count) && exam.count > 0 ? exam.count : 10;

			return {
				title: exam.title,
				topic: exam.topic || "General",
				difficulty: exam.difficulty || "Medium",
				duration: exam.duration,
				count,
				subjectName: subject.name,
				subjectCode: subject.code,
				className: classData.name,
			};
		});

		const questionSchema = z
			.object({
				questionText: z.string().trim().min(5),
				type: z.enum(["MCQ", "SHORT_ANSWER"]),
				options: z.array(z.string().trim().min(1)).optional(),
				correctAnswer: z.string().trim().min(1),
				points: z.number().int().positive(),
			})
			.superRefine((question, ctx) => {
				if (question.type === "MCQ") {
					if (!question.options || question.options.length !== 4) {
						ctx.addIssue({
							code: "custom",
							message: "MCQ questions must have exactly four options.",
							path: ["options"],
						});
						return;
					}

					if (
						new Set(question.options.map((option) => option.toLowerCase()))
							.size !== 4
					) {
						ctx.addIssue({
							code: "custom",
							message: "MCQ options must be unique.",
							path: ["options"],
						});
					}

					if (!question.options.includes(question.correctAnswer)) {
						ctx.addIssue({
							code: "custom",
							message: "The correct answer must match one of the options.",
							path: ["correctAnswer"],
						});
					}
				} else if (question.options && question.options.length > 0) {
					ctx.addIssue({
						code: "custom",
						message: "Short-answer questions must not include options.",
						path: ["options"],
					});
				}
			});

		const examSchema = z.object({
			questions: z.array(questionSchema).length(examContext.count),
		});

		const prompt = `
You are an experienced ${examContext.subjectName} teacher creating an assessment.

EXAM:
${JSON.stringify({
	title: examContext.title,
	class: examContext.className,
	subject: `${examContext.subjectName} (${examContext.subjectCode})`,
	topic: examContext.topic,
	difficulty: examContext.difficulty,
	durationMinutes: examContext.duration,
	questionCount: examContext.count,
})}

REQUIREMENTS:
1. Write exactly ${examContext.count} original, unambiguous questions about the specified topic.
2. Match the requested difficulty and the expected level of the specified class.
3. Use a sensible mix of MCQ and SHORT_ANSWER questions.
4. Every MCQ must have exactly four distinct options and its correctAnswer must exactly match one option.
5. Short-answer questions must not include options; give a concise expected answer in correctAnswer.
6. Assign a positive integer points value appropriate to each question.
7. Do not repeat questions or include answers in questionText.
8. Return only structured data matching the supplied schema. Do not add explanations.
`;

		const generated = await step.run("generate-exam-with-ai", async () => {
			const candidates: Array<{
				provider: string;
				model: string;
				run: () => Promise<z.infer<typeof examSchema>>;
			}> = [];

			if (env.googleGenerativeAiApiKey) {
				const google = createGoogleGenerativeAI({
					apiKey: env.googleGenerativeAiApiKey,
				});
				for (const model of parseModelList(env.googleGenerativeAiModels)) {
					candidates.push({
						provider: "Google",
						model,
						run: async () =>
							(
								await generateObject({
									model: google(model),
									schema: examSchema,
									prompt,
									maxRetries: 0,
								})
							).object,
					});
				}
			}

			if (env.groqApiKey) {
				const groq = createGroq({ apiKey: env.groqApiKey });
				for (const model of parseModelList(env.groqModels)) {
					candidates.push({
						provider: "Groq",
						model,
						run: async () =>
							(
								await generateObject({
									model: groq(model),
									schema: examSchema,
									prompt,
									maxRetries: 0,
								})
							).object,
					});
				}
			}

			if (env.openRouterApiKey) {
				const openrouter = createOpenRouter({ apiKey: env.openRouterApiKey });
				for (const model of parseModelList(env.openRouterModels)) {
					candidates.push({
						provider: "OpenRouter",
						model,
						run: async () =>
							(
								await generateObject({
									model: openrouter.chat(model),
									schema: examSchema,
									prompt,
									maxRetries: 0,
								})
							).object,
					});
				}
			}

			if (env.cerebrasApiKey) {
				const cerebras = createCerebras({ apiKey: env.cerebrasApiKey });
				for (const model of parseModelList(env.cerebrasModels)) {
					candidates.push({
						provider: "Cerebras",
						model,
						run: async () =>
							(
								await generateObject({
									model: cerebras(model),
									schema: examSchema,
									prompt,
									maxRetries: 0,
								})
							).object,
					});
				}
			}

			if (candidates.length === 0) {
				throw new Error("No configured AI providers or models are available.");
			}

			const failedProviders = new Set<string>();
			const failures: string[] = [];

			for (const candidate of candidates) {
				if (failedProviders.has(candidate.provider)) continue;

				try {
					console.log(
						`[Exam AI] Trying ${candidate.provider}/${candidate.model}`,
					);
					const result = await candidate.run();
					console.log(
						`[Exam AI] Successful model: ${candidate.provider}/${candidate.model}`,
					);
					return {
						...result,
						aiProvider: candidate.provider,
						aiModel: candidate.model,
					};
				} catch (error) {
					const details = getAIErrorDetails(error);
					const scope = classifyAIError(error);
					console.warn(
						`[Exam AI] ${candidate.provider}/${candidate.model} failed.`,
						{
							status: details.status,
							code: details.code,
							scope,
							message: details.message.slice(0, 500),
						},
					);
					failures.push(
						`${candidate.provider}/${candidate.model}: ${details.message.slice(0, 200)}`,
					);

					if (scope === "fatal") {
						throw new Error(
							`AI generation stopped because the request failed: ${details.message}`,
							{ cause: error },
						);
					}
					if (scope === "provider") failedProviders.add(candidate.provider);
				}
			}

			throw new Error(
				`All configured AI models failed. Attempts: ${failures.join(" | ")}`,
			);
		});

		const saved = await step.run("save-generated-exam", async () => {
			const exam = await Exam.findById(examId);
			if (!exam) {
				throw new Error(`Exam ${examId} not found while saving questions.`);
			}

			exam.questions = generated.questions.map((question) => ({
				...question,
				_id: new mongoose.Types.ObjectId(),
			}));
			await exam.save();

			return {
				status: "success",
				examId: exam._id.toString(),
				questionCount: exam.questions.length,
				aiProvider: generated.aiProvider,
				aiModel: generated.aiModel,
			};
		});

		return {
			message: "Exam generated successfully",
			...saved,
		};
	},
);
