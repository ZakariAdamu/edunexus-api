import type { Document } from "mongoose";
import mongoose, { Schema } from "mongoose";

export interface IQuestion {
	_id: mongoose.Types.ObjectId;
	questionText: string;
	type: "MCQ" | "SHORT_ANSWER";
	options?: string[]; // Only for MCQ type
	correctAnswer: string; // The correct option or keyword
	points: number;
}

export interface IExam extends Document {
	title: string;
	subject: mongoose.Types.ObjectId;
	class: mongoose.Types.ObjectId;
	teacher: mongoose.Types.ObjectId;
	duration: number; // in minutes
	questions: IQuestion[];
	topic: string;
	difficulty: string;
	count: number;
	dueDate: Date;
	isActive: boolean;
}

const examSchema = new Schema(
	{
		title: {
			type: String,
			require: true,
		},
		subject: {
			type: Schema.Types.ObjectId,
			ref: "Subject",
			required: true,
		},
		class: {
			type: Schema.Types.ObjectId,
			ref: "Class",
			required: true,
		},
		teacher: {
			type: Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		duration: {
			type: Number,
			required: true,
		},
		dueDate: {
			type: Date,
			required: true,
		},
		topic: {
			type: String,
			required: true,
			trim: true,
		},
		difficulty: {
			type: String,
			enum: ["Easy", "Medium", "Hard"],
			default: "Medium",
		},
		count: {
			type: Number,
			min: 1,
			max: 50,
			default: 10,
		},
		isActive: {
			type: Boolean,
			default: true,
		},
		questions: [
			{
				questionText: {
					type: String,
					required: true,
				},
				type: {
					type: String,
					enum: ["MCQ", "SHORT_ANSWER"],
					default: "MCQ",
				},
				options: [{ type: String }], // Array of strings e.g. ["A", "B", "C", "D"]
				correctAnswer: { type: String, select: false }, // Hidden from students in default queries
				points: { type: Number, default: 1 },
			},
		],
	},
	{ timestamps: true },
);

export default mongoose.model<IExam>("Exam", examSchema);
