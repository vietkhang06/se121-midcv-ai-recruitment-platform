'use client';

import { AnimatedStatusIcon } from '@/components/common/AnimatedStatusIcon';
import { requestConfirmation, notifySuccess } from '@/lib/globalFeedback';

import { applyPath, cvLibraryPath, takeCvChoice } from '@/lib/navigationIntent';
import { isJobExpired } from '@/lib/jobDeadline';
import { formatMatchScore, matchPresentation } from '@/lib/matchPresentation';
import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { createPortal } from 'react-dom';
import { Job, CV, Application } from '@/types';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { fetchCandidateCVs, fetchCandidateApplications, getAuthUser, ApiError, isApplicationRevisionConflict, isDuplicateApplicationError, submitApplication, previewQuickApply, QuickApplyPreview } from '@/lib/api';
import {
  X,
  ShieldAlert,
  AlertCircle,
  ArrowRight,
  Sparkles,
  Loader2
} from 'lucide-react';

interface QuickApplyModalProps {
  job: Job | null;
  isOpen: boolean;
  onClose: () => void;
  onApplySubmitted?: (application: Application) => void;
  onSuccess?: () => void;
}

export const QuickApplyModal: React.FC<QuickApplyModalProps> = (props) => {
  const { user, authState } = useAuth();
  if (!props.isOpen || !props.job || authState === 'INITIALIZING') return null;
  if (typeof document === 'undefined') return null;
  return createPortal(
    <QuickApplySession key={JSON.stringify([user?.id, user?.role, props.job.id, props.job.applicationRevision, props.job.aiScreeningAvailable])} {...props} />,
    document.body,
  );
};

const QuickApplySession: React.FC<QuickApplyModalProps> = ({
  job,
  isOpen,
  onClose,
  onApplySubmitted,
  onSuccess,
}) => {
  const { user, isAuthenticated, openAuthModal } = useAuth();
  const { t, locale } = useLanguage();
  const isVi = locale === 'vi';

  // Select a confirmed CV, optionally preview fit, then submit.
  const [candidateCVs, setCandidateCVs] = useState<CV[] | null>(null);
  const [selectedCvId, setSelectedCvId] = useState<string>('');
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [submission, setSubmission] = useState<
    { kind: 'created'; application: Application } | { kind: 'existing'; application: Application | null } | null
  >(null);
  const [cvRevision, setCvRevision] = useState(0);
  const [outcomeUnknown, setOutcomeUnknown] = useState(false);
  const [revisionConflict, setRevisionConflict] = useState(false);
  const activeRef = useRef(true);
  const submittingRef = useRef(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<() => void>(() => {});
  const sessionCurrent = () => activeRef.current && getAuthUser()?.id === user?.id;
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [cvLoadError, setCvLoadError] = useState<string | null>(null);
  const [preview, setPreview] = useState<QuickApplyPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [isPreviewing, setIsPreviewing] = useState(false);
  const previewRequestRef = useRef(0);

  const closeModal = () => {
    if (submittingRef.current) return;
    activeRef.current = false;
    previewRequestRef.current += 1;
    onClose();
  };

  useEffect(() => {
    activeRef.current = true;
    return () => { activeRef.current = false; previewRequestRef.current += 1; };
  }, []);

  useEffect(() => { closeRef.current = closeModal; });
  useEffect(() => {
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const panel = panelRef.current;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    panel?.focus({ preventScroll: true });
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); closeRef.current(); return; }
      if (event.key !== 'Tab' || !panel) return;
      const items = Array.from(panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), select:not([disabled]), input:not([disabled])'));
      const first = items[0]; const last = items[items.length - 1];
      if (!first || !last) { event.preventDefault(); panel.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || document.activeElement === panel)) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || document.activeElement === panel)) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', handleKey);
    return () => { document.removeEventListener('keydown', handleKey); document.body.style.overflow = previousOverflow; if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);

  const userId = user?.id;
  const role = user?.role;
  const jobId = job?.id;
  useEffect(() => {
    if (!isOpen || role !== 'CANDIDATE' || !userId || !jobId) return;
    let active = true;
    void fetchCandidateCVs().then(cvs => {
      if (!active || !activeRef.current || getAuthUser()?.id !== userId) return;
      const eligible = cvs.filter(cv => cv.status?.toUpperCase() === 'CONFIRMED');
      setCandidateCVs(eligible);
      const preferred = takeCvChoice(userId, jobId);
      setSelectedCvId((eligible.find(cv => cv.id === preferred) ?? eligible.find(cv => cv.isDefault) ?? eligible[0])?.id ?? '');
    }).catch(() => {
      if (active && activeRef.current && getAuthUser()?.id === userId) {
        setCvLoadError('Không tải được CV. / Could not load your CVs.');
      }
    });
    return () => { active = false; };
  }, [isOpen, role, userId, jobId, cvRevision]);

  if (!isOpen || !job) return null;

  if (!isAuthenticated) {
    return (
      <div className="fixed inset-x-0 top-0 z-[100] grid h-dvh place-items-center p-4 bg-black/60 backdrop-blur-xs">
        <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={isVi ? 'Yêu cầu đăng nhập' : 'Sign in required'} className="w-full min-w-0 max-w-md max-h-full overflow-y-auto overscroll-contain bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] rounded-xl p-6 text-slate-900 dark:text-slate-100 text-center space-y-4 shadow-2xl">
          <ShieldAlert className="w-12 h-12 mx-auto text-amber-500" />
          <h2 className="text-lg font-bold font-editorial text-slate-900 dark:text-white">
            {isVi ? 'Yêu cầu Đăng nhập để Ứng tuyển' : 'Sign In Required to Apply'}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {isVi ? 'Đăng nhập tài khoản ứng viên để tiếp tục nộp hồ sơ.' : 'Sign in with a candidate account to continue your application.'}
          </p>
          <div className="flex justify-center gap-3 pt-2">
            <button
              onClick={closeModal}
              className="px-4 py-2 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200"
            >
              {t('common.cancel', isVi ? 'Hủy' : 'Cancel')}
            </button>
            <button
              onClick={() => {
                closeModal();
                openAuthModal('LOGIN', { type: 'NAVIGATE', target: applyPath(job.id) });
              }}
              className="px-4 py-2 text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] dark:bg-[var(--primary)] dark:hover:bg-[var(--primary)] rounded-xl transition"
            >
              {isVi ? 'Đăng nhập ngay' : 'Sign In Now'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (user?.role !== 'CANDIDATE') return (
    <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={isVi ? 'Ứng tuyển' : 'Application'} className="fixed inset-x-0 top-0 z-[100] grid h-dvh place-items-center bg-black/60 p-4">
      <div className="w-full min-w-0 max-w-md max-h-full overflow-y-auto overscroll-contain rounded-xl bg-white p-6 text-slate-900 dark:bg-slate-900 dark:text-white">
        <p role="alert">{isVi ? 'Chỉ tài khoản ứng viên có thể nộp đơn.' : 'Only candidate accounts can apply.'}</p>
        <button type="button" onClick={closeModal} className="mt-4 underline">{isVi ? 'Đóng' : 'Close'}</button>
      </div>
    </div>
  );

  const selectedCv = candidateCVs?.find(c => c.id === selectedCvId);
  const isAccepting = job.status === 'PUBLISHED' && !isJobExpired(job.applicationDeadline);
  const previewPresentation = preview ? matchPresentation({
    matchScore: preview.coreScore ?? preview.overallScore,
    matchStatus: preview.status,
  }) : null;
  const previewScore = previewPresentation?.score ?? null;

  const retryLoadCandidateCvs = () => {
    setCandidateCVs(null);
    setSelectedCvId('');
    setCvLoadError(null);
    setCvRevision(value => value + 1);
  };

  const handlePreview = async () => {
    if (!job.aiScreeningAvailable || !isAccepting || !selectedCv || !sessionCurrent() || submittingRef.current || outcomeUnknown || revisionConflict || isPreviewing) return;
    const requestId = ++previewRequestRef.current;
    setIsPreviewing(true);
    setPreview(null);
    setPreviewError(null);
    try {
      const result = await previewQuickApply(job.id, selectedCv.id, selectedCv.confirmedVersionId, job.applicationRevision);
      if (sessionCurrent() && requestId === previewRequestRef.current) setPreview(result);
    } catch (err: unknown) {
      if (sessionCurrent() && requestId === previewRequestRef.current) {
        if (isApplicationRevisionConflict(err)) {
          setRevisionConflict(true);
          setPreviewError(isVi ? 'CV hoặc JD đã thay đổi. Hãy tải lại và xác nhận lựa chọn.' : 'CV or job changed. Reload and confirm your selection.');
        } else setPreviewError(isVi ? 'Chưa thể xem độ phù hợp lúc này. Bạn vẫn có thể nộp hồ sơ nếu đủ điều kiện.' : 'Fit preview is temporarily unavailable. You can still apply if eligible.');
      }
    } finally {
      if (sessionCurrent() && requestId === previewRequestRef.current) setIsPreviewing(false);
    }
  };

  const showExistingApplication = (application: Application | null) => {
    if (!sessionCurrent()) return;
    setOutcomeUnknown(false);
    setSubmitError(null);
    setSubmission({ kind: 'existing', application });
    if (application) {
      onApplySubmitted?.(application);
      onSuccess?.();
    }
  };

  const reconcileSubmission = async (confirmedDuplicate = false) => {
    if (!sessionCurrent() || !job) return;
    try {
      const existing = (await fetchCandidateApplications()).find(app => app.job.id === job.id);
      if (!sessionCurrent()) return;
      if (existing || confirmedDuplicate) {
        showExistingApplication(existing ?? null);
        return;
      }
      setOutcomeUnknown(false);
      setSubmitError(isVi ? 'Chưa tìm thấy đơn trên máy chủ. Bạn có thể thử nộp lại.' : 'No application was found on the server. You can try submitting again.');
    } catch {
      if (!sessionCurrent()) return;
      if (confirmedDuplicate) {
        showExistingApplication(null);
        return;
      }
      setOutcomeUnknown(true);
      setSubmitError(isVi ? 'Chưa xác nhận được kết quả nộp. Hãy kiểm tra lại danh sách đơn trước khi thử lại.' : 'Submission outcome is unknown. Check your applications before retrying.');
    }
  };

  const checkSubmission = async () => {
    if (submittingRef.current || !sessionCurrent()) return;
    submittingRef.current = true;
    setIsSubmitting(true);
    try { await reconcileSubmission(); }
    finally { submittingRef.current = false; if (sessionCurrent()) setIsSubmitting(false); }
  };

  const handleConfirmApplication = async () => {
    if (submittingRef.current || !sessionCurrent() || submission || outcomeUnknown || revisionConflict) return;
    if (job.status !== 'PUBLISHED' || isJobExpired(job.applicationDeadline)) {
      setSubmitError(isVi ? 'Tin tuyển dụng không còn nhận hồ sơ.' : 'This job is no longer accepting applications.');
      return;
    }
    if (!selectedCv) return;
    if (!await requestConfirmation({
      title: isVi ? 'Xác nhận gửi CV?' : 'Submit this CV?',
      description: isVi ? 'CV đã chọn sẽ được lưu cùng đơn ứng tuyển. Bạn vẫn có thể ứng tuyển dù chưa xem độ phù hợp.' : 'The selected CV will be saved with this application. A match preview is optional.',
      variant: 'info', confirmLabel: isVi ? 'Gửi CV' : 'Submit CV',
    })) return;
    if (submittingRef.current || !sessionCurrent() || submission || outcomeUnknown || revisionConflict) return;
    // An optional preview must not delay submission or update the submitting session.
    previewRequestRef.current += 1;
    setIsPreviewing(false);
    submittingRef.current = true;
    setIsSubmitting(true);
    setSubmitError(null);
    try {
      const newApp = await submitApplication({
        id: '', // server assigns the actual application ID
        job,
        appliedCvId: selectedCv.id,
        appliedCvTitle: selectedCv.title,
        appliedCvVersion: selectedCv.confirmedVersionNumber ?? null,
        expectedCvVersionId: preview?.cvVersionId ?? selectedCv.confirmedVersionId ?? undefined,
        expectedJobRevision: preview?.jobRevision ?? job.applicationRevision,
        status: 'SUBMITTED',
        appliedDate: '',
      });
      if (!sessionCurrent()) return;
      notifySuccess(isVi ? 'Đã gửi CV ứng tuyển thành công!' : 'Application submitted successfully!');
      setSubmission({ kind: 'created', application: newApp });
      onApplySubmitted?.(newApp);
      onSuccess?.();
    } catch (err: unknown) {
      if (!sessionCurrent()) return;
      if (isApplicationRevisionConflict(err)) {
        setRevisionConflict(true);
        setPreview(null);
        setSubmitError(isVi ? 'CV hoặc JD đã thay đổi. Hãy tải lại trang, chọn CV và xác nhận lại.' : 'CV or job changed. Reload the page and confirm your selection again.');
        return;
      }
      if (isDuplicateApplicationError(err)) {
        await reconcileSubmission(true);
        return;
      }
      // An ambiguous error can occur after the server committed the application.
      // Read the authoritative list before allowing another submission.
      if (!(err instanceof ApiError) || err.status === 0 || err.status >= 500) {
        setOutcomeUnknown(true);
        await reconcileSubmission();
      } else if (sessionCurrent()) setSubmitError(err.message);
    } finally {
      submittingRef.current = false;
      if (sessionCurrent()) setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-x-0 top-0 z-[100] grid h-dvh grid-rows-[minmax(0,1fr)] place-items-center p-4 bg-slate-950/75 backdrop-blur-md">

      {/* 07 — Modal Card (Figma Screen 07: 1440x1332 node container) */}
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={isVi ? 'Ứng tuyển' : 'Application'} className="flex w-full min-w-0 max-w-2xl max-h-full flex-col overflow-hidden bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] rounded-xl shadow-2xl text-[var(--heading)] dark:text-[var(--retro-cream)] relative">

        {/* Modal Header */}
        <div className="shrink-0 p-6 sm:p-8 border-b border-slate-100 dark:border-[var(--border)] relative">
          <button
            onClick={closeModal}
            disabled={isSubmitting}
            aria-label={isVi ? 'Đóng' : 'Close'}
            className="absolute right-6 top-6 w-8 h-8 rounded-xl border border-slate-200 dark:border-[var(--border)] flex items-center justify-center text-slate-400 hover:text-[var(--heading)] dark:hover:text-white hover:bg-slate-50 dark:hover:bg-[var(--surface)] transition"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="space-y-1">
            <span className="text-[10px] font-sans font-bold text-[var(--primary)] dark:text-[var(--retro-sky)] uppercase tracking-widest">
              {isVi ? 'Ứng tuyển' : 'Application'}
            </span>
            <h2 className="text-2xl font-editorial font-bold text-[var(--heading)] dark:text-[var(--retro-cream)]">
              {job.title}
            </h2>
            <div className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] font-sans">
              {job.companyName} — {job.location}
            </div>
          </div>

        </div>

        {/* Modal Body */}
        <div className="min-h-0 overflow-y-auto overscroll-contain p-6 sm:p-8 space-y-6">

          {submission ? (
            <div className="text-center py-8 space-y-3">
              {submission.kind === 'created' && <AnimatedStatusIcon kind="success" />}
              <h3 role="status" className="text-xl font-editorial font-bold text-[var(--heading)] dark:text-[var(--retro-cream)]">
                {submission.kind === 'created'
                  ? t('quickApply.successTitle', 'Nộp Hồ Sơ Thành Công!')
                  : (isVi ? 'Bạn đã ứng tuyển tin này' : 'You have already applied for this job')}
              </h3>
              <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] max-w-md mx-auto">
                {submission.kind === 'existing'
                  ? (submission.application
                    ? (isVi ? 'Đơn đã có trên hệ thống được giữ nguyên cùng CV đã nộp. Xem chi tiết để kiểm tra phiên bản CV.' : 'The existing application and its submitted CV are unchanged. Open the details to check the CV version.')
                    : (isVi ? 'Bạn có thể xem lại đơn trong mục Đơn ứng tuyển.' : 'You can review your application in your applications list.'))
                  : job.aiScreeningAvailable !== true
                    ? (isVi ? 'Đã lưu đơn và CV đã chọn. Nhà tuyển dụng sẽ xem xét hồ sơ.' : 'Application and CV saved for recruiter review.')
                    : (isVi ? 'Đã lưu đơn và CV đã chọn. Xem chi tiết đơn để theo dõi kết quả đối sánh AI của doanh nghiệp.' : 'Application and CV saved. Open the application details to follow the employer’s AI matching results.')}
              </p>
              <Link href={submission.application
                ? `/candidate/applications/${encodeURIComponent(submission.application.id)}`
                : '/candidate/applications'} onClick={closeModal} className="inline-block text-sm font-semibold text-blue-700 underline">
                {submission.application
                  ? (isVi ? 'Xem đơn và báo cáo' : 'View application and report')
                  : (isVi ? 'Xem danh sách đơn' : 'View applications')}
              </Link>
              <div className="pt-4">
                <button
                  onClick={closeModal}
                  className="px-6 py-2.5 rounded-xl text-xs font-semibold bg-[var(--primary)] text-white hover:bg-[var(--primary)] transition shadow-xs"
                >
                  {t('common.close', 'Đóng cửa sổ')}
                </button>
              </div>
            </div>
          ) : (
            <>
              {/* CV Selection */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-[var(--heading)] dark:text-[var(--retro-cream)] flex items-center justify-between">
                  <span>{isVi ? 'Bản CV ứng tuyển:' : 'Application CV:'}</span>
                  {candidateCVs?.length === 0 && !cvLoadError && (
                    <span className="text-rose-500 text-[11px]">
                      {isVi ? 'Cần CV đã xác nhận' : 'A confirmed CV is required'}
                    </span>
                  )}
                </label>
                {candidateCVs === null && !cvLoadError ? (
                  <p role="status" className="text-xs text-slate-500">{isVi ? 'Đang tải danh sách CV…' : 'Loading your CVs…'}</p>
                ) : cvLoadError ? (
                  <div className="space-y-2 text-xs text-rose-700 dark:text-rose-300"><p role="alert">{cvLoadError}</p><button type="button" onClick={retryLoadCandidateCvs} className="font-semibold underline">{isVi ? 'Thử tải lại' : 'Retry'}</button></div>
                ) : (candidateCVs?.length ?? 0) > 0 ? (
                  <select
                    aria-label={isVi ? 'Bản CV ứng tuyển' : 'Application CV'}
                    disabled={isSubmitting || outcomeUnknown}
                    value={selectedCvId}
                    onChange={(e) => { previewRequestRef.current += 1; setIsPreviewing(false); setSelectedCvId(e.target.value); setPreview(null); setPreviewError(null); }}
                    className="w-full text-xs bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] rounded-xl px-3.5 py-2.5 text-[var(--heading)] dark:text-[var(--retro-cream)] focus:outline-none focus:border-[var(--border)]"
                  >
                    {candidateCVs?.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.creationPath === 'UPLOAD' ? (isVi ? 'File tải lên' : 'Uploaded file') : (isVi ? 'Tạo từ Builder' : 'CV Builder')}) {c.isDefault ? (isVi ? '— Mặc định' : '— Default') : ''}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/40 rounded-xl text-xs text-rose-700 dark:text-rose-300">
                      {isVi
                        ? 'Bạn chưa có CV ở trạng thái đã xác nhận. Hãy hoàn tất rà soát và xác nhận CV trước khi ứng tuyển.'
                        : 'You do not have a confirmed CV yet. Review and confirm a CV before applying.'}
                  </div>
                )}
                {candidateCVs?.length === 0 && !cvLoadError && <Link href={cvLibraryPath(`/jobs/${job.id}`)} onClick={closeModal} className="mt-2 inline-flex text-xs font-semibold text-blue-700 underline dark:text-blue-300">{isVi ? 'Tải lên, tạo hoặc xác nhận CV' : 'Upload, create or confirm a CV'}</Link>}
              </div>

              {job.aiScreeningAvailable === true && <section aria-label={isVi ? 'Mức độ phù hợp với công việc' : 'Job fit preview'} className="rounded-xl border border-slate-200 dark:border-[var(--border)] bg-slate-50/60 dark:bg-[var(--surface)] p-4 sm:p-5 space-y-3 text-sm">
                <div className="flex items-center gap-2 font-semibold text-[var(--heading)] dark:text-[var(--retro-cream)]">
                  <Sparkles aria-hidden="true" className="h-5 w-5 shrink-0 text-blue-700 dark:text-blue-300" />
                  <h3>{isVi ? 'Mức độ phù hợp với công việc' : 'Your fit for this job'}</h3>
                </div>
                {!preview && <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{isVi ? 'Bạn có thể xem trước mức độ phù hợp của CV hoặc nộp hồ sơ ngay.' : 'Preview your CV fit or apply right away.'}</p>}
                {selectedCv && isAccepting && (
                  <button type="button" disabled={isPreviewing || isSubmitting || outcomeUnknown || revisionConflict} onClick={handlePreview}
                    className="inline-flex items-center justify-center gap-2 rounded-lg border border-blue-200 dark:border-blue-800 bg-white dark:bg-transparent px-3.5 py-2.5 text-xs font-semibold text-blue-700 dark:text-blue-300 hover:bg-blue-50 dark:hover:bg-blue-950/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 disabled:opacity-50">
                    {isPreviewing && <Loader2 aria-hidden="true" className="h-4 w-4 motion-safe:animate-spin" />}
                    {isPreviewing ? (isVi ? 'Đang phân tích CV…' : 'Analyzing CV…') : (isVi ? 'Xem độ phù hợp với JD' : 'View my fit for this job')}
                  </button>
                )}
                {isPreviewing && <p role="status" className="text-xs text-[var(--text-secondary)]">{isVi ? 'Bạn vẫn có thể nộp hồ sơ trong lúc chờ.' : 'You can still apply while waiting.'}</p>}
                {previewError && <p role="alert" className="text-xs leading-relaxed text-[var(--text-secondary)]">{previewError}</p>}
                {preview && <div role="status" className="space-y-3">
                  {previewScore !== null ? <div className="flex flex-wrap items-center gap-4 rounded-xl bg-white dark:bg-slate-900/30 p-3 sm:p-4">
                    <div className="relative mx-auto h-24 w-24 shrink-0 sm:mx-0" aria-hidden="true">
                      <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90" fill="none">
                        <circle cx="50" cy="50" r="43" stroke="currentColor" strokeWidth="7" className="text-slate-200 dark:text-slate-700" />
                        <circle cx="50" cy="50" r="43" stroke="currentColor" strokeWidth="7" pathLength="100" strokeDasharray={`${previewScore} 100`} strokeLinecap={previewScore === 0 ? 'butt' : 'round'} className="text-blue-600 dark:text-blue-400" />
                      </svg>
                      <div className="absolute inset-0 flex flex-col items-center justify-center">
                        <span className="text-lg font-bold tabular-nums text-[var(--heading)] dark:text-[var(--retro-cream)]">{formatMatchScore(previewScore, isVi ? 'vi' : 'en')}</span>
                        <span className="text-[10px] text-[var(--text-secondary)]">{isVi ? 'Tham khảo' : 'Estimate'}</span>
                      </div>
                    </div>
                    <div className="min-w-0 flex-1 basis-40 space-y-1">
                      <p className="font-semibold"><span className="sr-only">{formatMatchScore(previewScore, isVi ? 'vi' : 'en')} — </span>{isVi ? 'Điểm phù hợp dự kiến' : 'Estimated fit score'}</p>
                      <p className="text-xs leading-relaxed text-[var(--text-secondary)]">{isVi ? 'Điểm số chỉ phản ánh thông tin hiện có trong CV. Nhà tuyển dụng sẽ xem xét hồ sơ của bạn toàn diện hơn.' : 'This score reflects the information currently in your CV. Recruiters can consider your application more broadly.'}</p>
                      {previewPresentation?.phase === 'PROVISIONAL' && <p className="text-xs text-[var(--text-secondary)]">{isVi ? 'Kết quả sơ bộ, có thể thay đổi khi phân tích đầy đủ.' : 'Preliminary result; it may change after full analysis.'}</p>}
                    </div>
                  </div> : <p className="rounded-lg bg-white dark:bg-slate-900/30 p-3 text-xs leading-relaxed text-[var(--text-secondary)]">{isVi ? 'Chưa có đủ dữ liệu để hiển thị điểm phù hợp. Bạn vẫn có thể ứng tuyển nếu đủ điều kiện.' : 'A fit score is not available yet. You can still apply if eligible.'}</p>}
                  <div className="flex items-start gap-2 text-xs leading-relaxed text-[var(--text-secondary)]">
                    <Sparkles aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-blue-700 dark:text-blue-300" />
                    <p>{isVi ? 'Nếu có kinh nghiệm liên quan, bạn có thể làm nổi bật chúng trong CV.' : 'If you have relevant experience, consider highlighting it in your CV.'}</p>
                  </div>
                  <p className="border-t border-slate-200 dark:border-[var(--border)] pt-3 text-[11px] leading-relaxed text-[var(--text-secondary)]">{isVi ? 'Chưa bao gồm GitHub. Điểm chỉ để tham khảo, không phải xác suất trúng tuyển và không quyết định việc nộp hồ sơ.' : 'Excludes GitHub. This estimate is not a hiring probability and does not determine whether you can apply.'}</p>
                </div>}
              </section>}
              {submitError && (
                <div role="alert" className="p-3 bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800 rounded-xl text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 text-rose-500" />
                  <span>{submitError}</span>
                </div>
              )}

              {revisionConflict && <button type="button" className="text-sm font-semibold underline" onClick={() => window.location.reload()}>{isVi ? 'Tải lại CV và JD' : 'Reload CV and job'}</button>}
              {outcomeUnknown && <div className="flex flex-wrap gap-3 text-xs">
                <button type="button" disabled={isSubmitting} onClick={() => void checkSubmission()} className="font-semibold underline">{isVi ? 'Kiểm tra lại kết quả nộp' : 'Check submission again'}</button>
                <Link href="/candidate/applications" className="underline">{isVi ? 'Mở danh sách đơn' : 'Open applications'}</Link>
              </div>}
              {/* Action Buttons */}
              <div className="pt-4 border-t border-slate-100 dark:border-[var(--border)] flex items-center justify-between gap-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={isSubmitting}
                  className="px-4 py-2 rounded-xl text-xs font-semibold border border-slate-200 dark:border-[var(--border)] text-[var(--heading)] dark:text-[var(--text-secondary)] hover:bg-slate-50 dark:hover:bg-[var(--surface)] transition"
                >
                  {t('quickApply.back', 'Quay lại')}
                </button>

                <button
                  type="button"
                  disabled={isSubmitting || revisionConflict || outcomeUnknown || !candidateCVs?.length || !selectedCv || !isAccepting}
                  onClick={handleConfirmApplication}
                  className="px-6 py-2.5 rounded-xl text-xs font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] transition shadow-xs flex items-center gap-1.5 active:scale-[0.99] cursor-pointer"
                >
                  <span>{isSubmitting ? t('quickApply.submitting', 'Đang nộp hồ sơ...') : t('quickApply.submitApplication', 'Xác nhận & Nộp hồ sơ')}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </>
          )}

        </div>

      </div>

    </div>
  );
};
