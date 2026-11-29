import type { Document } from "mongoose";
import mongoose, { Schema } from "mongoose";

export interface IExamSubmission extends Document {
	exam: mongoose.Types.ObjectId;
	student: mongoose.Types.ObjectId;
	answers: {
		questionId: mongoose.Types.ObjectId;
		answer: string;
	}[];
	score: number;
	submittedAt: Date;
}

const examSubmissionSchema = new Schema<IExamSubmission>(
	{
		exam: {
			type: Schema.Types.ObjectId,
			ref: "Exam",
			required: true,
		},
		student: {
			type: Schema.Types.ObjectId,
			ref: "User",
			required: true,
		},
		answers: [
			{
				questionId: {
					type: Schema.Types.ObjectId,
					required: true,
				},
				answer: {
					type: String,
					required: true,
					trim: true,
					maxlength: 500,
				},
			},
		],
		score: {
			type: Number,
			required: true,
			default: 0,
		},
		submittedAt: {
			type: Date,
			default: Date.now,
		},
	},
	{ timestamps: true },
);

// Prevent duplicate submissions by the same student for the same exam
examSubmissionSchema.index({ exam: 1, student: 1 }, { unique: true });

const ExamSubmission = mongoose.model<IExamSubmission>(
	"ExamSubmission",
	examSubmissionSchema,
);

export default ExamSubmission;
