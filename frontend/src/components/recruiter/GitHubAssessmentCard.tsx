'use client';

import { statusLabel } from '@/lib/statusLabels';
import React from 'react';
import { GitHubAssessmentData } from '@/types';
import { GitBranch, Star, GitFork, ExternalLink, Activity, ChevronDown } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';

interface GitHubAssessmentCardProps {
  assessment: GitHubAssessmentData;
}

export const GitHubAssessmentCard: React.FC<GitHubAssessmentCardProps> = ({ assessment }) => {
  const { locale } = useLanguage();
  const vi = locale === 'vi';

  const isUnavailableBranch =
    !assessment.connected ||
    assessment.status === 'NOT_CONNECTED' ||
    assessment.status === 'NOT_APPLICABLE' ||
    assessment.status === 'API_UNAVAILABLE' ||
    assessment.status === 'PRIVATE_ONLY' ||
    assessment.status === 'NO_PUBLIC_REPOSITORIES' ||
    assessment.status === 'RATE_LIMITED' ||
    assessment.status === 'NOT_FOUND' ||
    assessment.status === 'PENDING' ||
    assessment.status === 'LEGACY_MISSING_DATA';

  if (isUnavailableBranch) {
    let branchTitle = vi ? 'Chưa liên kết GitHub' : 'GitHub not connected';
    let branchDesc = vi
      ? 'Ứng viên chưa liên kết tài khoản GitHub cá nhân.'
      : 'Candidate has not connected a personal GitHub account.';
    let badgeColor =
      'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700';

    if (assessment.status === 'NOT_APPLICABLE') {
      branchTitle =
        assessment.reasonCode === 'GITHUB_DISABLED'
          ? (vi ? 'GitHub đang tắt theo chính sách tin' : 'Disabled by job policy')
          : (vi ? 'Không áp dụng cho vị trí này' : 'Not applicable for this position');
      branchDesc =
        assessment.overallAssessment ||
        (vi
          ? 'Vị trí này không yêu cầu tín hiệu GitHub; điểm tính hoàn toàn trên CV và JD.'
          : 'This position does not apply GitHub signals; score uses CV and JD only.');
      badgeColor =
        'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/60 dark:text-blue-300 dark:border-blue-800';
    } else if (assessment.status === 'API_UNAVAILABLE' || assessment.status === 'RATE_LIMITED') {
      branchTitle = vi ? 'Lỗi đồng bộ / giới hạn GitHub API' : 'Sync error / API rate-limited';
      branchDesc =
        assessment.overallAssessment ||
        (vi
          ? 'GitHub API tạm thời vượt giới hạn hoặc không phản hồi; điểm không bị trừ.'
          : 'GitHub API is temporarily unavailable or rate-limited; zero penalty applied.');
      badgeColor =
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    } else if (assessment.status === 'PUBLIC_ONLY') {
      branchTitle = vi ? 'Hồ sơ công khai chưa xác minh chủ sở hữu' : 'Public profile · ownership unverified';
      branchDesc = vi
        ? 'Hồ sơ công khai chưa xác minh OAuth nên chưa được tính vào điểm năng lực.'
        : 'Public profile without OAuth ownership verification is not counted in scoring.';
      badgeColor =
        'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800';
    } else if (assessment.status === 'PRIVATE_ONLY' || assessment.status === 'NO_PUBLIC_REPOSITORIES') {
      branchTitle = vi ? 'Chưa có kho lưu trữ công khai' : 'No public repositories found';
      branchDesc =
        assessment.overallAssessment ||
        (vi
          ? 'Lần quét không ghi nhận kho công khai đủ điều kiện; điểm không bị trừ.'
          : 'No eligible public repositories observed; zero penalty applied.');
    } else if (assessment.status === 'NOT_FOUND' || assessment.status === 'PENDING' || assessment.status === 'LEGACY_MISSING_DATA') {
      branchTitle = statusLabel(assessment.status, locale);
      branchDesc =
        assessment.overallAssessment ||
        (vi
          ? 'Chưa có minh chứng GitHub đủ điều kiện cho kết quả này.'
          : 'No eligible GitHub evidence for this result.');
    } else if (assessment.overallAssessment) {
      branchDesc = assessment.overallAssessment;
    }

    return (
      <section
        data-testid="github-assessment"
        className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-2.5 text-sm"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-bold text-[var(--heading)]">
            <GitBranch className="size-4 shrink-0 text-[var(--primary)]" />
            <span>{vi ? 'Tín hiệu GitHub bổ trợ' : 'GitHub supporting signal'}</span>
          </h2>
          <span
            data-testid="github-status"
            className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold ${badgeColor}`}
          >
            {statusLabel(assessment.status || 'NOT_CONNECTED', locale)}
          </span>
        </div>
        <p className="font-semibold text-[var(--heading)] text-sm">{branchTitle}</p>
        <p className="text-xs text-[var(--text-secondary)]">
          {branchDesc}{' '}
          {vi
            ? 'Điểm tổng chỉ dùng Core JD–CV (không phạt 0 điểm).'
            : 'Overall score uses Core JD–CV only (zero penalty).'}
        </p>
      </section>
    );
  }

  const isOwned = assessment.ownershipStatus === 'OWNED';
  const verificationBadge = isOwned
    ? (vi ? 'Đã xác minh quyền sở hữu' : 'Ownership verified')
    : (vi ? 'Hồ sơ công khai chưa xác minh' : 'Public profile · unverified');

  const reasonSummary = assessment.scoringEligible
    ? (vi
        ? 'Được tính là tín hiệu bổ trợ cho vị trí kỹ thuật này.'
        : 'Counted as a supporting signal for this technical role.')
    : (assessment.overallAssessment ||
        (vi
          ? 'Chưa được tính vào điểm tổng do chưa xác minh quyền sở hữu hoặc chưa đủ điều kiện.'
          : 'Not counted toward the overall score because ownership or policy requirements are unmet.'));

  return (
    <section
      data-testid="github-assessment"
      className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-5 space-y-3 text-sm"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <GitBranch className="size-4 shrink-0 text-[var(--primary)]" />
            <h2 className="text-base font-bold text-[var(--heading)]">
              {vi ? 'Tín hiệu GitHub bổ trợ' : 'GitHub supporting signal'}
            </h2>
            {assessment.username && (
              <a
                href={`https://github.com/${assessment.username}`}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="candidate-identifier"
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
              >
                <span>@{assessment.username}</span>
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>
          <p className="text-xs text-[var(--text-secondary)]">{reasonSummary}</p>
          {assessment.refreshStatus === 'RATE_LIMITED' && (
            <p className="text-xs text-amber-700 dark:text-amber-300">
              {vi
                ? `Lần làm mới gần nhất bị giới hạn API; đang giữ dữ liệu hợp lệ trước đó.${assessment.retryAfter ? ` Thử lại sau: ${assessment.retryAfter}` : ''}`
                : `Latest refresh was rate-limited; retaining previous valid data.${assessment.retryAfter ? ` Retry after: ${assessment.retryAfter}` : ''}`}
            </p>
          )}
        </div>

        <span
          data-testid="github-status"
          className={`shrink-0 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${
            isOwned
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
          }`}
        >
          {verificationBadge}
        </span>
      </div>

      <details className="group rounded-lg border border-[var(--border-soft)] bg-[var(--surface-secondary)]">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3.5 py-2.5 text-xs font-semibold text-[var(--primary)]">
          <span>{vi ? 'Xem minh chứng GitHub' : 'View GitHub evidence'}</span>
          <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>

        <div className="border-t border-[var(--border-soft)] p-3.5 space-y-4 text-xs">
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[var(--text-secondary)]">
            <span>{vi ? 'Đồng bộ:' : 'Sync:'} <strong className="text-[var(--heading)]">{statusLabel(assessment.status, locale)}</strong></span>
            <span>{vi ? 'Kho công khai:' : 'Public repos:'} <strong className="text-[var(--heading)]">{assessment.publicRepoCount ?? '—'}</strong></span>
            <span data-testid="github-activity-signal" className="inline-flex items-center gap-1">
              <Activity className="size-3.5 text-[var(--primary)]" />
              {vi ? 'Hoạt động:' : 'Activity:'} <strong className="text-[var(--heading)]">{assessment.activitySignal || '—'}</strong>
              {assessment.latestActivityDaysAgo !== undefined && (
                <span>({vi ? `${assessment.latestActivityDaysAgo} ngày trước` : `${assessment.latestActivityDaysAgo}d ago`})</span>
              )}
            </span>
          </div>

          {(assessment.fetchedAt || assessment.scanScope) && (
            <div className="space-y-0.5 text-[var(--text-secondary)]">
              {assessment.fetchedAt && (
                <p>
                  {vi ? 'Thời điểm thu thập:' : 'Collected at:'}{' '}
                  <strong className="text-[var(--heading)]">
                    {new Date(assessment.fetchedAt).toLocaleString(vi ? 'vi-VN' : 'en-US')}
                  </strong>
                </p>
              )}
              {assessment.scanScope && <p>{assessment.scanScope}</p>}
            </div>
          )}

          {assessment.languageDistribution && Object.keys(assessment.languageDistribution).length > 0 && (
            <div data-testid="github-language-distribution" className="space-y-2">
              <p className="font-semibold text-[var(--heading)]">
                {vi ? 'Phân bổ ngôn ngữ công khai' : 'Observed public languages'}
              </p>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {Object.entries(assessment.languageDistribution).map(([lang, pct]) => (
                  <div key={lang} className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--heading)]">{lang}</span>
                      <span className="font-semibold text-[var(--text-secondary)]">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded bg-[var(--surface)] border border-[var(--border-soft)]">
                      <div className="h-full bg-[var(--primary)]" style={{ width: `${Math.min(100, Math.max(0, pct))}%` }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {assessment.repos && assessment.repos.length > 0 && (
            <div data-testid="github-relevant-repos" className="space-y-2">
              <p className="font-semibold text-[var(--heading)]">
                {vi ? 'Kho lưu trữ tiêu biểu liên quan đến vị trí' : 'Relevant public repositories'}
              </p>
              <div className="space-y-2">
                {assessment.repos.map((repo, idx) => (
                  <div key={idx} className="rounded-lg border border-[var(--border-soft)] bg-[var(--surface)] p-3 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {repo.url && /^https:\/\/github\.com\/[A-Za-z0-9-]+\/[A-Za-z0-9_.-]+$/.test(repo.url) ? (
                        <a href={repo.url} target="_blank" rel="noopener noreferrer" className="font-semibold text-[var(--primary)] hover:underline">
                          {repo.name}
                        </a>
                      ) : (
                        <span className="font-semibold text-[var(--heading)]">{repo.name}</span>
                      )}
                      <div className="flex items-center gap-3 text-[var(--text-secondary)]">
                        <span className="inline-flex items-center gap-1"><Star className="size-3 text-amber-500" /> {repo.stars ?? '—'}</span>
                        <span className="inline-flex items-center gap-1"><GitFork className="size-3" /> {repo.forks ?? '—'}</span>
                      </div>
                    </div>
                    {repo.description && <p className="text-[var(--text-secondary)]">{repo.description}</p>}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--text-secondary)]">
                      <span>{vi ? 'Ngôn ngữ chính:' : 'Primary language:'} <strong className="text-[var(--heading)]">{repo.primaryLanguage || '—'}</strong></span>
                      {repo.relevanceExplanation && <span className="italic">{repo.relevanceExplanation}</span>}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </details>
    </section>
  );
};
