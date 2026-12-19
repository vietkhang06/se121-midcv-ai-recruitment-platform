'use client';

import React from 'react';
import Link from 'next/link';
import { SaveJobButton } from '@/components/inbox/SaveJobButton';
import { Job } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { translateIndustry, translateWorkMode, formatSalary } from '@/lib/i18n';
import { isJobExpired } from '@/lib/jobDeadline';
import { statusLabel } from '@/lib/statusLabels';
import { MapPin, Clock, Bookmark, ShieldCheck, ArrowRight } from 'lucide-react';

interface JobCardProps {
  job: Job;
  onApplyClick?: (job: Job) => void;
  matchScore?: number | null;
  isSaved?: boolean;
  onToggleSave?: (jobId: string, nextSaved: boolean) => void;
}

export const JobCard: React.FC<JobCardProps> = ({
  job,
  onApplyClick,
  matchScore,
  isSaved = false,
  onToggleSave,
}) => {
  const { user, isAuthenticated } = useAuth();
  const { locale } = useLanguage();
  const isVi = locale === 'vi';

  const isCandidate = isAuthenticated && user?.role === 'CANDIDATE';
  const canApplyRole = !isAuthenticated || isCandidate;
  const isAccepting = job.status === 'PUBLISHED' && !isJobExpired(job.applicationDeadline);
  const isExpired = job.status === 'PUBLISHED' && isJobExpired(job.applicationDeadline);
  const initials = job.companyName.trim().split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase();
  const promoted = isAccepting && Boolean(job.promotedUntil && new Date(job.promotedUntil) > new Date());
  const salaryText = formatSalary(
    job.salaryMin,
    job.salaryMax,
    job.salaryRange,
    locale,
    job.salaryNegotiable,
    job.salaryCurrency,
    job.salaryPeriod,
    job.salaryBasis,
    job.salaryMode,
  );

  return (
    <article className="relative bg-[var(--surface)] border border-[var(--border)] rounded-xl p-5 shadow-xs hover:shadow-md hover:border-[var(--primary)]/50 transition-all duration-150 flex flex-col justify-between gap-4">
      <div className="space-y-3">
        {/* Header: Title + Company + Save */}
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3.5 min-w-0 flex-1">
            <div className="w-11 h-11 rounded-xl bg-[var(--primary-light)] border border-[var(--border)] flex items-center justify-center text-[var(--primary)] dark:text-blue-400 shrink-0">
              <span aria-hidden="true" className="text-sm font-bold">{initials || "—"}</span>
            </div>

            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-base font-bold text-[var(--heading)] leading-snug">
                  <Link
                    href={`/jobs/${job.id}`}
                    className="hover:text-[var(--primary)] dark:hover:text-blue-400 transition-colors line-clamp-2 wrap-anywhere after:absolute after:inset-0 after:rounded-xl"
                  >
                    {job.title}
                  </Link>
                </h3>
                {promoted && (
                  <span className="rounded-md bg-violet-100 px-2 py-0.5 text-xs font-semibold text-violet-900 dark:bg-violet-950 dark:text-violet-200">
                    {isVi ? 'Nổi bật · Quảng bá' : 'Featured · Sponsored'}
                  </span>
                )}
                {job.companyVerified && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--success)] bg-[var(--success-bg)] px-2 py-0.5 rounded-lg shrink-0">
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{isVi ? 'Đã xác thực' : 'Verified'}</span>
                  </span>
                )}
                {isExpired && (
                  <span className="inline-flex items-center rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:bg-[var(--surface-secondary)] dark:text-slate-200">
                    {statusLabel('EXPIRED', locale)}
                  </span>
                )}
              </div>

              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--text-secondary)]">
                <span className="min-w-0 wrap-anywhere font-medium text-[var(--text-primary)]">{job.companyName}</span>
                {job.location && (
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
                    <span className="min-w-0 wrap-anywhere">{job.location}</span>
                  </span>
                )}
              </div>
            </div>
          </div>

          {isCandidate && !onToggleSave && <SaveJobButton jobId={job.id} compact />}
          {isCandidate && onToggleSave && (
            <button
              type="button"
              onClick={() => onToggleSave(job.id, !isSaved)}
              aria-label={isSaved ? (isVi ? 'Bỏ lưu việc làm' : 'Unsave job') : (isVi ? 'Lưu việc làm' : 'Save job')}
              aria-pressed={isSaved}
              title={isSaved ? (isVi ? 'Bỏ lưu' : 'Unsave') : (isVi ? 'Lưu việc làm' : 'Save job')}
              className={`relative z-10 p-2 rounded-xl border transition-colors shrink-0 cursor-pointer ${
                isSaved
                  ? 'border-[var(--primary)] bg-[var(--primary-light)] text-[var(--primary-hover)] dark:text-blue-300'
                  : 'border-[var(--border)] bg-[var(--surface)] text-[var(--text-secondary)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)]'
              }`}
            >
              <Bookmark className={`w-4 h-4 ${isSaved ? 'fill-current' : ''}`} aria-hidden="true" />
            </button>
          )}
        </div>

        {/* Key attributes */}
        <div className="flex flex-wrap items-center gap-2">
          {salaryText && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--primary-light)] text-[var(--primary-hover)] dark:text-blue-300 border border-[var(--border)]">
              {salaryText}
            </span>
          )}
          {job.employmentType && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--surface-secondary)] text-[var(--text-primary)] border border-[var(--border-subtle)]">
              {translateWorkMode(job.employmentType, locale)}
            </span>
          )}
          {job.industry && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-medium bg-[var(--surface-secondary)] text-[var(--text-secondary)] border border-[var(--border-subtle)]">
              {translateIndustry(job.industry, locale)}
            </span>
          )}
          {typeof matchScore === 'number' && Number.isFinite(matchScore) && (
            <span className="inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-semibold bg-[var(--success-bg)] text-[var(--success)]">
              {Math.round(matchScore)}% {isVi ? 'Phù hợp' : 'Match'}
            </span>
          )}
        </div>
      </div>

      {/* Footer: Date + Actions */}
      <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
        <span className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          <span>{job.publishedDate || '—'}</span>
        </span>

        <div className="relative z-10 flex items-center gap-2">
          <Link
            href={`/jobs/${job.id}`}
            className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold border border-[var(--border)] bg-[var(--surface)] text-[var(--heading)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] dark:hover:text-blue-300 transition-colors"
          >
            <span>{isVi ? 'Xem chi tiết' : 'Details'}</span>
          </Link>

          {canApplyRole && onApplyClick && isAccepting && (
            <button
              type="button"
              onClick={() => onApplyClick(job)}
              className="inline-flex items-center gap-1 px-4 py-2 rounded-xl text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
            >
              <span>{isVi ? 'Ứng tuyển' : 'Apply'}</span>
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </article>
  );
};
