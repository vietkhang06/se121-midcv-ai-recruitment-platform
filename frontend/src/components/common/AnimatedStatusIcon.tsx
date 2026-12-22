'use client';
import type { FeedbackKind } from '@/lib/globalFeedback';

export function AnimatedStatusIcon({ kind = 'success' }: { kind?: FeedbackKind }) {
  return <span className={`midcv-status-icon midcv-status-${kind}`} aria-hidden="true">
    <svg viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="24" cy="24" r="19" className="midcv-icon-ring" pathLength="100" />
      {kind === 'success' ? <path className="midcv-icon-mark" pathLength="100" d="m15 24 6 6 12-13" />
        : kind === 'error' ? <path className="midcv-icon-mark" pathLength="100" d="m18 18 12 12m0-12L18 30" />
        : <><path className="midcv-icon-mark" pathLength="100" d={kind === 'warning' ? 'M24 14v12' : 'M24 22v11'} /><circle cx="24" cy={kind === 'warning' ? 33 : 15} r="1.5" fill="currentColor" /></>}
    </svg>
  </span>;
}
