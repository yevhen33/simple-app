import { Schema, model, type InferSchemaType } from 'mongoose';

export const REPORT_TARGETS = ['post', 'comment'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];
export const MAX_REPORT_REASON = 500;

const reportSchema = new Schema({
  reporter: { ref: 'User', type: Schema.Types.ObjectId, required: true },
  targetType: { type: String, enum: REPORT_TARGETS, required: true },
  target: { type: Schema.Types.ObjectId, required: true },
  reason: {
    type: String,
    required: true,
    maxlength: [MAX_REPORT_REASON, `Reason must be at most ${MAX_REPORT_REASON} characters`]
  },
  status: { type: String, enum: ['open', 'closed'], default: 'open' },
  created: { type: Date, default: Date.now },
  closedBy: { ref: 'User', type: Schema.Types.ObjectId }
});

// One report per user and target; a repeat is refused as a duplicate key
reportSchema.index({ reporter: 1, targetType: 1, target: 1 }, { unique: true });
// The moderation queue, and dropping reports along with their content
reportSchema.index({ status: 1, created: -1 });
reportSchema.index({ target: 1 });

export type ReportData = InferSchemaType<typeof reportSchema>;

export const Report = model('Report', reportSchema);

/** Reports about content that is gone are dropped with it. */
export async function deleteReportsFor(targets: readonly string[]): Promise<void> {
  if (targets.length === 0) return;
  await Report.deleteMany({ target: { $in: targets } });
}
