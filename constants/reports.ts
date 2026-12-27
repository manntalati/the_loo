import type { ReportReason, ReportTarget } from '@/lib/types';

export const REPORT_REASONS: Record<ReportReason, string> = {
  privacy: 'Shows or identifies someone',
  harassment: 'Bullying or threats',
  sexual: 'Sexual or graphic',
  hate: 'Hate speech',
  spam: 'Spam or fake',
  wrong: "Wrong, closed or doesn't exist",
  other: 'Something else',
};

/** What each kind of thing is called, and which reasons make sense for it. */
export const REPORT_TARGETS: Record<ReportTarget, { label: string; reasons: ReportReason[] }> = {
  rating: { label: 'visit', reasons: ['privacy', 'harassment', 'sexual', 'hate', 'spam', 'other'] },
  comment: { label: 'comment', reasons: ['privacy', 'harassment', 'sexual', 'hate', 'spam', 'other'] },
  guide: { label: 'guide', reasons: ['privacy', 'harassment', 'sexual', 'hate', 'spam', 'other'] },
  profile: { label: 'profile', reasons: ['privacy', 'harassment', 'sexual', 'hate', 'spam', 'other'] },
  bathroom: { label: 'bathroom', reasons: ['wrong', 'privacy', 'sexual', 'hate', 'spam', 'other'] },
};
