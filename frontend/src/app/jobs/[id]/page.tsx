'use client';

import React, { use, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Bookmark,
  BriefcaseBusiness,
  Building2,
  CheckCircle2,
  Clock,
  MapPin,
  Share2,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import { RichTextDisplay } from '@/components/editor/RichText';
import { SaveJobButton } from '@/components/inbox/SaveJobButton';
import { QuickApplyModal } from '@/components/application/QuickApplyModal';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { fetchCandidateApplications, fetchCandidateCVs, fetchJobById } from '@/lib/api';
import { formatSalary, translateIndustry, translateSeniority, translateWorkMode } from '@/lib/i18n';
import { formatJobDeadline, isJobExpired } from '@/lib/jobDeadline';
import { cvLibraryPath } from '@/lib/navigationIntent';
import { statusLabel } from '@/lib/statusLabels';
import { Application, Job } from '@/types';

type LoadState = 'loading' | 'ready' | 'missing' | 'error';

function descriptionAsText(value: string) {
  return value
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '• ')
    .replace(/<\/(p|div|li|h[1-6])\s*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .trim();
}

export default function JobDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user } = useAuth();
  return <JobDetail key={JSON.stringify([id, user?.id, user?.role])} id={id} />;
}

function JobDetail({ id }: { id: string }) {
  const router = useRouter();
  const { user, authState, openAuthModal } = useAuth();
  const { locale } = useLanguage();
  const isVi = locale === 'vi';

  const [job, setJob] = useState<Job | null>(null);
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [loadedJobId, setLoadedJobId] = useState('');
  const [loadError, setLoadError] = useState('');
  const [applicationLookup, setApplicationLookup] = useState<{
    jobId: string;
    userId?: string;
    application: Application | null;
    failed: boolean;
  }>({ jobId: '', application: null, failed: false });
  const [confirmedCvState, setConfirmedCvState] = useState<{
    userId?: string;
    ready: boolean;
    hasConfirmedCv: boolean;
    failed: boolean;
  }>({ ready: false, hasConfirmedCv: true, failed: false });

  const [isApplyOpen, setIsApplyOpen] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const [jobRevision, setJobRevision] = useState(0);
  const [lookupRevision, setLookupRevision] = useState(0);
  const lookupGeneration = useRef(0);
  const userId = user?.id;
  const role = user?.role;

  useEffect(() => {
    let active = true;
    fetchJobById(id)
      .then((result) => {
        if (!active) return;
        setJob(result);
        setLoadedJobId(id);
        setLoadState(result ? 'ready' : 'missing');
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof Error
            ? error.message
            : isVi
              ? 'Không tải được tin tuyển dụng.'
              : 'Could not load this job.',
        );
        setLoadedJobId(id);
        setLoadState('error');
      });
    return () => {
      active = false;
    };
  }, [id, isVi, jobRevision]);

  useEffect(() => {
    const generation = ++lookupGeneration.current;
    if (role !== 'CANDIDATE' || !userId) return;

    fetchCandidateApplications()
      .then((applications) => {
        if (generation === lookupGeneration.current) {
          setApplicationLookup({
            jobId: id,
            userId,
            application: applications.find((item) => item.job.id === id) ?? null,
            failed: false,
          });
        }
      })
      .catch(() => {
        if (generation === lookupGeneration.current) {
          setApplicationLookup({ jobId: id, userId, application: null, failed: true });
        }
      });

    fetchCandidateCVs()
      .then((cvs) => {
        if (generation === lookupGeneration.current) {
          const hasConfirmed = cvs.some((cv) => cv.status?.toUpperCase() === 'CONFIRMED');
          setConfirmedCvState({
            userId,
            ready: true,
            hasConfirmedCv: hasConfirmed,
            failed: false,
          });
        }
      })
      .catch(() => {
        if (generation === lookupGeneration.current) {
          setConfirmedCvState({
            userId,
            ready: true,
            hasConfirmedCv: true,
            failed: true,
          });
        }
      });

    return () => {
      lookupGeneration.current += 1;
    };
  }, [id, role, userId, lookupRevision]);

  const lookupReady = applicationLookup.jobId === id && applicationLookup.userId === userId;
  useEffect(() => {
    if (
      authState === 'INITIALIZING' ||
      loadedJobId !== id ||
      loadState === 'loading' ||
      (role === 'CANDIDATE' && (!lookupReady || applicationLookup.failed))
    ) {
      return;
    }
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      if (url.searchParams.get('apply') !== '1' || url.pathname !== `/jobs/${encodeURIComponent(id)}`) {
        return;
      }
      url.searchParams.delete('apply');
      window.history.replaceState(window.history.state, '', `${url.pathname}${url.search}${url.hash}`);
      if (
        role === 'CANDIDATE' &&
        job?.status === 'PUBLISHED' &&
        !isJobExpired(job.applicationDeadline) &&
        !applicationLookup.application
      ) {
        setIsApplyOpen(true);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [authState, id, role, loadedJobId, loadState, job, lookupReady, applicationLookup]);

  const handleShare = async () => {
    const url = window.location.href;
    try {
      if (navigator.share) await navigator.share({ title: job?.title, url });
      else {
        await navigator.clipboard.writeText(url);
        setShareMessage(isVi ? 'Đã sao chép liên kết.' : 'Link copied.');
      }
    } catch {
      setShareMessage(
        isVi ? 'Không thể chia sẻ liên kết trên thiết bị này.' : 'Could not share the link.',
      );
    }
    window.setTimeout(() => setShareMessage(''), 3000);
  };

  const returnToJobs = () => {
    if (window.history.state?.idx > 0) router.back();
    else router.push('/jobs');
  };

  const application = role === 'CANDIDATE' && lookupReady ? applicationLookup.application : null;
  const applicationLookupFailed = role === 'CANDIDATE' && lookupReady && applicationLookup.failed;
  const applicationLookupPending = role === 'CANDIDATE' && !lookupReady;
  const missingConfirmedCv =
    role === 'CANDIDATE' &&
    confirmedCvState.userId === userId &&
    confirmedCvState.ready &&
    !confirmedCvState.failed &&
    !confirmedCvState.hasConfirmedCv;

  if (loadedJobId !== id || loadState === 'loading') {
    return (
      <main className="min-h-[55vh] bg-[var(--background)] px-4 py-12" aria-busy="true">
        <div className="mx-auto max-w-6xl animate-pulse space-y-4">
          <div className="h-4 w-48 rounded bg-[var(--border)]" />
          <div className="h-36 rounded-xl bg-[var(--surface)] border border-[var(--border)]" />
          <div className="h-64 rounded-xl bg-[var(--surface)] border border-[var(--border)]" />
        </div>
      </main>
    );
  }

  if (loadState === 'missing' || loadState === 'error' || !job) {
    return (
      <main className="min-h-[55vh] bg-[var(--background)] px-4 py-16 text-center">
        <div className="mx-auto max-w-xl rounded-xl border border-[var(--border)] bg-[var(--surface)] p-8 shadow-xs">
          <h1 className="text-xl font-bold text-[var(--heading)] sm:text-2xl">
            {loadState === 'missing'
              ? isVi
                ? 'Không tìm thấy tin tuyển dụng'
                : 'Job not found'
              : isVi
                ? 'Chưa thể tải tin tuyển dụng'
                : 'Could not load this job'}
          </h1>
          <p
            role={loadState === 'error' ? 'alert' : undefined}
            className="mx-auto mt-3 text-sm text-[var(--text-secondary)]"
          >
            {loadState === 'error'
              ? loadError
              : isVi
                ? 'Tin tuyển dụng có thể đã bị gỡ hoặc không còn công khai.'
                : 'This job may have been removed or is no longer public.'}
          </p>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={returnToJobs}
              className="rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-sm font-semibold text-[var(--heading)] hover:bg-[var(--primary-light)] cursor-pointer"
            >
              {isVi ? 'Quay lại danh sách' : 'Back to jobs'}
            </button>
            {loadState === 'error' && (
              <button
                type="button"
                onClick={() => {
                  setLoadState('loading');
                  setJobRevision((value) => value + 1);
                }}
                className="rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] cursor-pointer"
              >
                {isVi ? 'Thử tải lại' : 'Retry'}
              </button>
            )}
          </div>
        </div>
      </main>
    );
  }

  const requirements = job.requirements ?? [];
  const description = descriptionAsText(job.description || '');
  const required = requirements.filter((item) => item.requirementType === 'REQUIRED');
  const preferred = requirements.filter((item) => item.requirementType === 'PREFERRED');
  const deadlinePassed = isJobExpired(job.applicationDeadline);
  const isAccepting = job.status === 'PUBLISHED' && !deadlinePassed;

  const canApply =
    authState !== 'INITIALIZING' &&
    isAccepting &&
    (user == null || role === 'CANDIDATE') &&
    !application &&
    !applicationLookupPending &&
    !applicationLookupFailed &&
    !missingConfirmedCv;

  const retryApplicationLookup = () => {
    setApplicationLookup({ jobId: '', application: null, failed: false });
    setLookupRevision((value) => value + 1);
  };

  // Acceptance status badge
  const renderAcceptingStatus = () => {
    if (isAccepting) {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--success-bg)] px-3 py-1 text-xs font-semibold text-[var(--success)]">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isVi ? 'Đang nhận hồ sơ' : 'Accepting applications'}</span>
        </span>
      );
    }
    if (deadlinePassed && job.status === 'PUBLISHED') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--warning)]">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{statusLabel('EXPIRED', locale)}</span>
        </span>
      );
    }
    if (job.status === 'CLOSED') {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--danger-bg)] px-3 py-1 text-xs font-semibold text-[var(--danger)]">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{isVi ? 'Đã đóng tuyển dụng' : 'Applications closed'}</span>
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--warning-bg)] px-3 py-1 text-xs font-semibold text-[var(--warning)]">
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{isVi ? 'Chưa mở nhận hồ sơ' : 'Not accepting applications'}</span>
      </span>
    );
  };

  return (
    <main className="min-h-screen bg-[var(--background)] pb-12 text-[var(--text-primary)] transition-colors">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Breadcrumb */}
        <nav aria-label={isVi ? 'Điều hướng' : 'Breadcrumb'} className="flex min-w-0 items-center gap-2 text-sm text-[var(--text-secondary)]">
          <Link href="/jobs" className="shrink-0 hover:text-[var(--primary)] dark:hover:text-blue-400">
            {isVi ? 'Danh sách việc làm' : 'Jobs'}
          </Link>
          <span aria-hidden="true">/</span>
          <span aria-current="page" className="min-w-0 truncate font-medium text-[var(--heading)]">
            {job.title}
          </span>
        </nav>

        {/* Top Summary Header: Title, Company, Location, Application Status, Primary CTAs */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7">
          <div className="flex flex-col gap-6 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center gap-2">
                {renderAcceptingStatus()}
                {job.companyVerified && (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-[var(--primary-light)] px-2.5 py-1 text-xs font-semibold text-[var(--primary-hover)] dark:text-blue-300">
                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{isVi ? 'Doanh nghiệp xác thực' : 'Verified company'}</span>
                  </span>
                )}
              </div>

              <h1 className="break-words text-2xl font-bold tracking-tight text-[var(--heading)] sm:text-3xl">
                {job.title}
              </h1>

              <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[var(--text-secondary)]">
                <span className="inline-flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
                  <Building2 className="h-4 w-4 text-[var(--primary)] dark:text-blue-400 shrink-0" aria-hidden="true" />
                  <span>{job.companyName || (isVi ? 'Nhà tuyển dụng' : 'Employer')}</span>
                </span>
                {job.location && (
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    <span>{job.location}</span>
                  </span>
                )}
                {job.employmentType && (
                  <span className="inline-flex items-center gap-1.5">
                    <BriefcaseBusiness className="h-4 w-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                    <span>{translateWorkMode(job.employmentType, locale)}</span>
                  </span>
                )}
              </div>

              <div className="pt-1 text-sm">
                <span className="text-[var(--text-secondary)]">{isVi ? 'Mức lương: ' : 'Salary: '}</span>
                <strong className="font-bold text-[var(--primary)] dark:text-blue-400">
                  {formatSalary(
                    job.salaryMin,
                    job.salaryMax,
                    job.salaryRange,
                    locale,
                    job.salaryNegotiable,
                    job.salaryCurrency,
                    job.salaryPeriod,
                    job.salaryBasis,
                    job.salaryMode,
                  )}
                </strong>
                  {(job.bonusDescription || job.commissionDescription || job.allowanceDescription) && (
                    <dl className="mt-2 space-y-1 text-xs text-[var(--text-secondary)]">
                      {[
                        [isVi ? 'Thưởng' : 'Bonus', job.bonusDescription],
                        [isVi ? 'Hoa hồng' : 'Commission', job.commissionDescription],
                        [isVi ? 'Phụ cấp khác' : 'Other allowance', job.allowanceDescription],
                      ].map(([label, detail]) => detail && (
                        <div key={label} className="wrap-anywhere"><dt className="font-semibold">{label}</dt><dd>{detail}</dd></div>
                      ))}
                    </dl>
                  )}
              </div>
            </div>

            {/* Action Column */}
            <div className="flex shrink-0 flex-col gap-2.5 md:w-64">
              {applicationLookupPending ? (
                <p role="status" className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-2.5 text-center text-xs font-medium text-[var(--text-secondary)]">
                  {isVi ? 'Đang kiểm tra trạng thái ứng tuyển…' : 'Checking application status…'}
                </p>
              ) : applicationLookupFailed ? (
                <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] p-3 text-center space-y-1.5">
                  <p role="alert" className="text-xs font-medium text-[var(--warning)]">
                    {isVi ? 'Chưa kiểm tra được trạng thái đơn ứng tuyển.' : 'Could not check application status.'}
                  </p>
                  <button
                    type="button"
                    onClick={retryApplicationLookup}
                    className="text-xs font-semibold text-[var(--primary)] dark:text-blue-400 underline cursor-pointer"
                  >
                    {isVi ? 'Thử lại' : 'Retry'}
                  </button>
                </div>
              ) : role === 'RECRUITER' ? (
                <div className="space-y-2">
                  <Link
                    href={`/recruiter/jobs/${job.id}/applications`}
                    className="block w-full rounded-xl bg-[var(--primary)] px-5 py-2.5 text-center text-sm font-semibold text-white hover:bg-[var(--primary-hover)] transition-colors"
                  >
                    {isVi ? 'Xem hồ sơ ứng tuyển' : 'View applications'}
                  </Link>
                  <p className="text-xs text-[var(--text-secondary)] text-center">
                    {isVi ? 'Tài khoản nhà tuyển dụng không nộp đơn ứng tuyển.' : 'Recruiter accounts cannot apply to jobs.'}
                  </p>
                </div>
              ) : role === 'ADMIN' ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] px-4 py-3 text-center text-xs font-medium text-[var(--text-secondary)]">
                  {isVi ? 'Chức năng ứng tuyển chỉ dành cho tài khoản ứng viên.' : 'Applications are available to candidate accounts only.'}
                </div>
              ) : application ? (
                <Link
                  href={`/candidate/applications/${encodeURIComponent(application.id)}`}
                  className="block w-full rounded-xl border border-[var(--success)]/30 bg-[var(--success-bg)] px-5 py-2.5 text-center text-sm font-semibold text-[var(--success)] hover:opacity-90 transition-opacity"
                >
                  {isVi ? 'Bạn đã ứng tuyển' : 'You applied'}
                  {application.status ? ` · ${statusLabel(application.status, locale)}` : ''}
                </Link>
              ) : !isAccepting ? (
                <div className="space-y-1.5">
                  <button
                    type="button"
                    disabled
                    className="w-full rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] px-5 py-2.5 text-sm font-semibold text-[var(--text-muted)] cursor-not-allowed"
                  >
                    {isVi ? 'Ứng tuyển' : 'Apply'}
                  </button>
                  <p className="text-xs text-[var(--text-secondary)] text-center">
                    {deadlinePassed && job.status === 'PUBLISHED'
                      ? isVi
                        ? 'Tin tuyển dụng đã hết hạn nộp hồ sơ.'
                        : 'The application deadline has passed.'
                      : job.status === 'CLOSED'
                        ? isVi
                          ? 'Nhà tuyển dụng đã đóng tin này.'
                          : 'Applications for this job are closed.'
                        : isVi
                          ? 'Tin này hiện chưa mở nhận hồ sơ.'
                          : 'This job is not accepting applications.'}
                  </p>
                </div>
              ) : missingConfirmedCv ? (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled
                    className="w-full rounded-xl bg-[var(--surface-secondary)] border border-[var(--border)] px-5 py-2.5 text-sm font-semibold text-[var(--text-muted)] cursor-not-allowed"
                  >
                    {isVi ? 'Ứng tuyển' : 'Apply'}
                  </button>
                  <div className="rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] p-3 text-xs space-y-1.5">
                    <p className="font-medium text-[var(--warning)]">
                      {isVi
                        ? 'Bạn cần có ít nhất 1 CV ở trạng thái đã xác nhận trước khi ứng tuyển.'
                        : 'You need at least one confirmed CV before applying.'}
                    </p>
                    <Link
                      href={cvLibraryPath(`/jobs/${job.id}`)}
                      className="inline-flex font-semibold text-[var(--primary)] dark:text-blue-400 underline"
                    >
                      {isVi ? 'Tải lên hoặc xác nhận CV →' : 'Upload or confirm a CV →'}
                    </Link>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsApplyOpen(true)}
                  className="w-full rounded-xl bg-[var(--primary)] px-6 py-2.5 text-sm font-semibold text-white hover:bg-[var(--primary-hover)] transition-colors cursor-pointer"
                >
                  {isVi ? 'Ứng tuyển' : 'Apply'}
                </button>
              )}

              {/* Save Job CTA */}
              {role === 'CANDIDATE' ? (
                <SaveJobButton jobId={job.id} />
              ) : !user ? (
                <button
                  type="button"
                  onClick={() => openAuthModal('LOGIN', { type: 'NAVIGATE', target: `/jobs/${job.id}` })}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] dark:hover:text-blue-300 transition-colors cursor-pointer"
                >
                  <Bookmark size={16} aria-hidden="true" />
                  <span>{isVi ? 'Lưu việc làm' : 'Save job'}</span>
                </button>
              ) : null}

              <button
                type="button"
                onClick={handleShare}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] dark:hover:text-blue-300 transition-colors cursor-pointer"
              >
                <Share2 size={16} aria-hidden="true" />
                <span>{isVi ? 'Chia sẻ tin' : 'Share job'}</span>
              </button>

              {shareMessage && (
                <span role="status" className="text-center text-xs text-[var(--text-secondary)]">
                  {shareMessage}
                </span>
              )}
            </div>
          </div>
        </section>

        {/* Job Details Sections */}
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-5">
            {/* 1. Overview */}
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7">
              <h2 className="border-l-4 border-[var(--primary)] pl-3 text-lg font-bold text-[var(--heading)]">
                {isVi ? 'Thông tin chung' : 'Job overview'}
              </h2>
              <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Mức lương' : 'Salary'}</dt>
                  <dd className="mt-1 text-sm font-semibold text-[var(--primary)] dark:text-blue-400">
                    {formatSalary(
                      job.salaryMin,
                      job.salaryMax,
                      job.salaryRange,
                      locale,
                      job.salaryNegotiable,
                      job.salaryCurrency,
                      job.salaryPeriod,
                      job.salaryBasis,
                      job.salaryMode,
                    )}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Địa điểm làm việc' : 'Work location'}</dt>
                  <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">
                    {job.location || (isVi ? 'Chưa cung cấp' : 'Not provided')}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Hình thức làm việc' : 'Employment type'}</dt>
                  <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">
                    {translateWorkMode(job.employmentType, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Cấp bậc' : 'Seniority'}</dt>
                  <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">
                    {translateSeniority(job.seniority, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Ngành nghề' : 'Industry'}</dt>
                  <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">
                    {translateIndustry(job.industry, locale)}
                  </dd>
                </div>
                <div>
                  <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Ngày đăng' : 'Published'}</dt>
                  <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">
                    {job.publishedDate || (isVi ? 'Chưa cập nhật' : 'Not provided')}
                  </dd>
                </div>
                {job.vacancyCount != null && (
                  <div>
                    <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Số lượng tuyển' : 'Openings'}</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">{job.vacancyCount}</dd>
                  </div>
                )}
                {job.applicationDeadline && (
                  <div>
                    <dt className="text-xs text-[var(--text-secondary)]">{isVi ? 'Hạn nộp hồ sơ' : 'Application deadline'}</dt>
                    <dd className="mt-1 text-sm font-semibold text-[var(--heading)]">
                      {formatJobDeadline(job.applicationDeadline, locale)}
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {/* 2. Description */}
            {(description || job.descriptionHtml) && (
              <section
                aria-labelledby="job-description"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7"
              >
                <h2
                  id="job-description"
                  className="border-l-4 border-[var(--primary)] pl-3 text-lg font-bold text-[var(--heading)]"
                >
                  {isVi ? 'Mô tả công việc' : 'Job description'}
                </h2>
                <div className="mt-4 whitespace-pre-wrap break-words text-sm leading-7 text-[var(--text-primary)]">
                  <RichTextDisplay html={job.descriptionHtml} fallback={description} />
                </div>
              </section>
            )}

            {/* 3. Responsibilities */}
            {(job.responsibilitiesHtml || Boolean(job.responsibilities?.length)) && (
              <section
                aria-labelledby="job-responsibilities"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7"
              >
                <h2
                  id="job-responsibilities"
                  className="border-l-4 border-[var(--primary)] pl-3 text-lg font-bold text-[var(--heading)]"
                >
                  {isVi ? 'Trách nhiệm công việc' : 'Key responsibilities'}
                </h2>
                {job.responsibilitiesHtml ? (
                  <div className="mt-4 text-sm leading-7 text-[var(--text-primary)]">
                    <RichTextDisplay
                      html={job.responsibilitiesHtml}
                      fallback={job.responsibilities?.join('\n')}
                    />
                  </div>
                ) : (
                  <ul className="mt-4 space-y-2.5">
                    {job.responsibilities?.map((item, index) => (
                      <li
                        key={`${index}-${item.slice(0, 24)}`}
                        className="flex gap-2.5 text-sm leading-6 text-[var(--text-primary)]"
                      >
                        <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--primary)]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )}

            {/* 4. Requirements */}
            {requirements.length > 0 && (
              <section
                aria-labelledby="job-requirements"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7"
              >
                <h2
                  id="job-requirements"
                  className="border-l-4 border-[var(--primary)] pl-3 text-lg font-bold text-[var(--heading)]"
                >
                  {isVi ? 'Yêu cầu ứng viên' : 'Candidate requirements'}
                </h2>
                {required.length > 0 && (
                  <div className="mt-4">
                    <h3 className="text-sm font-semibold text-[var(--heading)]">
                      {isVi ? 'Yêu cầu bắt buộc' : 'Required'}
                    </h3>
                    <ul className="mt-2.5 flex flex-wrap gap-2">
                      {required.map((req) => (
                        <li
                          key={req.id || req.skillName}
                          className="rounded-lg border border-[var(--border)] bg-[var(--primary-light)] px-3 py-1.5 text-xs font-semibold text-[var(--primary-hover)] dark:text-blue-300"
                        >
                          {req.skillName}
                          {(req.minYearsExperience ?? req.minExperienceYears)
                            ? ` · ${req.minYearsExperience ?? req.minExperienceYears}+ ${isVi ? 'năm' : 'years'}`
                            : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {preferred.length > 0 && (
                  <div className="mt-5">
                    <h3 className="text-sm font-semibold text-[var(--heading)]">
                      {isVi ? 'Ưu tiên' : 'Preferred'}
                    </h3>
                    <ul className="mt-2.5 flex flex-wrap gap-2">
                      {preferred.map((req) => (
                        <li
                          key={req.id || req.skillName}
                          className="rounded-lg border border-[var(--border)] bg-[var(--surface-secondary)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)]"
                        >
                          {req.skillName}
                          {(req.minYearsExperience ?? req.minExperienceYears)
                            ? ` · ${req.minYearsExperience ?? req.minExperienceYears}+ ${isVi ? 'năm' : 'years'}`
                            : ''}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </section>
            )}

            {/* 5. Benefits */}
            {(job.benefits?.length ?? 0) > 0 && (
              <section
                aria-labelledby="job-benefits"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7"
              >
                <h2
                  id="job-benefits"
                  className="border-l-4 border-[var(--primary)] pl-3 text-lg font-bold text-[var(--heading)]"
                >
                  {isVi ? 'Quyền lợi' : 'Benefits'}
                </h2>
                <ul className="mt-4 grid gap-3 sm:grid-cols-2">
                  {job.benefits?.map((item, index) => (
                    <li
                      key={`${index}-${item.slice(0, 24)}`}
                      className="flex gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--success-bg)]/60 p-3 text-sm leading-6 text-[var(--text-primary)]"
                    >
                      <CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
                      <span>{item}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {/* 6. Application Questions */}
            {(job.applicationQuestions?.length ?? 0) > 0 && (
              <section
                aria-labelledby="job-questions"
                className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs sm:p-7"
              >
                <h2 id="job-questions" className="text-lg font-bold text-[var(--heading)]">
                  {isVi ? 'Thông tin cần chuẩn bị khi ứng tuyển' : 'Application questions'}
                </h2>
                <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm leading-6 text-[var(--text-primary)]">
                  {job.applicationQuestions?.map((question, index) => (
                    <li key={`${index}-${question.slice(0, 24)}`}>{question}</li>
                  ))}
                </ol>
              </section>
            )}
          </div>

          {/* Right Sidebar */}
          <aside className="space-y-4 lg:sticky lg:top-24">
            <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs">
              <h2 className="text-base font-bold text-[var(--heading)]">
                {isVi ? 'Thông tin doanh nghiệp' : 'Company information'}
              </h2>
              <div className="mt-4 space-y-3 text-sm">
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">{isVi ? 'Nhà tuyển dụng' : 'Employer'}</p>
                  <p className="mt-1 break-words font-semibold text-[var(--heading)]">
                    {job.companyName || (isVi ? 'Chưa có thông tin' : 'Not provided')}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">{isVi ? 'Địa điểm' : 'Location'}</p>
                  <p className="mt-1 text-[var(--text-primary)]">
                    {job.location || (isVi ? 'Chưa cung cấp' : 'Not provided')}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[var(--text-secondary)]">{isVi ? 'Lĩnh vực' : 'Industry'}</p>
                  <p className="mt-1 text-[var(--text-primary)]">
                    {translateIndustry(job.industry, locale)}
                  </p>
                </div>
              </div>
            </section>

            <section className="rounded-xl border border-[var(--border)] bg-[var(--primary-light)]/70 p-5">
              <h2 className="text-sm font-bold text-[var(--heading)]">
                {isVi ? 'Lưu ý ứng tuyển an toàn' : 'Apply safely'}
              </h2>
              <p className="mt-2 text-xs leading-5 text-[var(--text-secondary)]">
                {isVi
                  ? 'Kiểm tra kỹ thông tin doanh nghiệp và nội dung tuyển dụng. Không chuyển khoản hoặc cung cấp mật khẩu, mã OTP cho nhà tuyển dụng.'
                  : 'Review the employer and job details. Never transfer money or share your password or one-time codes.'}
              </p>
              <Link
                href="/help"
                className="mt-3 inline-flex text-xs font-semibold text-[var(--primary)] dark:text-blue-400 underline"
              >
                {isVi ? 'Xem hướng dẫn an toàn' : 'Read safety guidance'}
              </Link>
            </section>
          </aside>
        </div>

        <button
          type="button"
          onClick={returnToJobs}
          className="inline-flex items-center gap-2 text-sm font-semibold text-[var(--primary)] dark:text-blue-400 hover:underline cursor-pointer"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{isVi ? 'Quay lại danh sách việc làm' : 'Back to job results'}</span>
        </button>
      </div>

      <QuickApplyModal
        job={job}
        isOpen={isApplyOpen && (canApply || !!application)}
        onClose={() => setIsApplyOpen(false)}
        onApplySubmitted={(submitted) => {
          lookupGeneration.current += 1;
          setApplicationLookup({ jobId: id, userId, application: submitted, failed: false });
        }}
      />
    </main>
  );
}
