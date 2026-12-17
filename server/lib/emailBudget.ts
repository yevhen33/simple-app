/**
 * How many emails one address may get, whoever asks for them and from wherever: limits
 * per IP alone let someone with many addresses flood a victim's inbox.
 */
export const EMAIL_COOLDOWN_MS = 5 * 60 * 1000;
export const EMAILS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/** Each kind has its own budget: confirming right after sign-up must not block a reset. */
export type EmailKind = 'confirm' | 'reset';
const LOG_FIELD = { confirm: 'confirmEmailLog', reset: 'resetEmailLog' } as const;

/**
 * Filter and update for one atomic findOneAndUpdate/updateOne on the User: the filter
 * matches only while the address still has budget, and the update records this email.
 */
export function emailBudget(kind: EmailKind, now = Date.now()) {
  const field = LOG_FIELD[kind];
  const log = { $ifNull: ['$' + field, []] };
  const sentSince = (ms: number) => ({
    $size: { $filter: { input: log, cond: { $gt: ['$$this', new Date(now - ms)] } } }
  });
  return {
    filter: {
      $expr: {
        $and: [
          { $eq: [sentSince(EMAIL_COOLDOWN_MS), 0] },
          { $lt: [sentSince(DAY_MS), EMAILS_PER_DAY] }
        ]
      }
    },
    // Older entries can no longer matter for either limit
    record: { $push: { [field]: { $each: [new Date(now)], $slice: -EMAILS_PER_DAY } } }
  };
}
