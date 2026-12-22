'use client';

import { requestConfirmation, notifySuccess, notifyError } from '@/lib/globalFeedback';

import React, { Suspense, useCallback, useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { jobReturnPath, resumeAfterCv, rememberCvChoice } from '@/lib/navigationIntent';
import { CV, CVQuota } from '@/types';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { fetchCandidateCVs, deleteCandidateCV, fetchCVQuota, getAuthUser } from '@/lib/api';
import { CVUploadModal } from '@/components/cv/CVUploadModal';
import { CVExtractionReviewModal } from '@/components/cv/CVExtractionReviewModal';
import { CVCardMetadataModal } from '@/components/cv/CVCardMetadataModal';
import { CVLibraryDocumentCard, CVLibraryDocumentViewer, type CVPreviewMode } from '@/components/cv/CVDocumentPreview';
import { clearCVPreviewCache, setCVPreviewCacheOwner } from '@/lib/cvPreviewCache';
import { EmptyState } from '@/components/common/EmptyState';
import { Reveal } from '@/components/motion/Reveal';
import { staggerDelay } from '@/components/motion/stagger';
import {
  FolderOpen,
  Plus,
  Upload,
  ExternalLink
} from 'lucide-react';

export default function CVLibraryPage() {
  return <Suspense fallback={<p role="status">Loading CVs…</p>}><CVLibraryContent /></Suspense>;
}

function CVLibraryContent() {
  const params = useSearchParams();
  const { user } = useAuth();
  const userId = user?.id;
  const returnTo = jobReturnPath(params.get('returnTo'));
  const resume = resumeAfterCv(returnTo);
  const builderPath = `/candidate/cvs/builder${returnTo ? `?returnTo=${encodeURIComponent(returnTo)}` : ''}`;
  const router = useRouter();
  const { t, locale } = useLanguage();
  const isVi = locale === 'vi';
  const [cvList, setCvList] = useState<CV[]>([]);
  const [quota, setQuota] = useState<CVQuota | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [refreshError, setRefreshError] = useState<string | null>(null);
  const [isUploadModalOpen, setIsUploadModalOpen] = useState<boolean>(false);
  const [selectedCvForHistory, setSelectedCvForHistory] = useState<CV | null>(null);
  const [selectedCvForReview, setSelectedCvForReview] = useState<CV | null>(null);
  const [selectedCvForMetadata, setSelectedCvForMetadata] = useState<CV | null>(null);
  const [selectedCvForViewer, setSelectedCvForViewer] = useState<{ cv: CV; mode: CVPreviewMode } | null>(null);
  const [previewMode, setPreviewMode] = useState<CVPreviewMode>('original');
  const [layout, setLayout] = useState<'grid' | 'list'>('grid');

  useEffect(() => { setCVPreviewCacheOwner(userId || null); }, [userId]);

  const loadCVs = useCallback((options?: { background?: boolean }) => {
    const isBackground = Boolean(options?.background);
    if (!isBackground) {
      setIsLoading(true);
    }
    setRefreshError(null);
    Promise.all([
      fetchCandidateCVs(),
      fetchCVQuota().catch((err) => {
        console.warn('Failed to fetch CV quota:', err);
        return null;
      }),
    ])
      .then(([data, quotaData]) => {
        setCvList(data);
        if (quotaData) setQuota(quotaData);
        setFetchError(null);
        setRefreshError(null);
      })
      .catch((err) => {
        const msg = err instanceof Error ? err.message : (isVi ? 'Không thể tải danh sách CV.' : 'Could not load CV list.');
        if (isBackground) {
          setRefreshError(isVi ? `Đã cập nhật trạng thái CV nhưng chưa làm mới được danh sách: ${msg}` : `CV status updated, but failed to refresh the list: ${msg}`);
        } else {
          setFetchError(msg);
        }
      })
      .finally(() => {
        if (!isBackground) setIsLoading(false);
      });
  }, [isVi]);

  useEffect(() => {
    const timer = window.setTimeout(() => loadCVs(), 0);
    return () => window.clearTimeout(timer);
  }, [loadCVs]);

  const handleDelete = async (targetCv: CV) => {
    if (await requestConfirmation({ title: `Xóa CV “${targetCv.title}”?`, description: "Các đơn đã nộp sử dụng bản lưu riêng.", variant: "danger", confirmLabel: "Xóa CV" })) {
      try {
        await deleteCandidateCV(targetCv.id);
      notifySuccess('Đã xóa CV.');
        clearCVPreviewCache();
        loadCVs();
      } catch (err: unknown) {
        notifyError(err instanceof Error ? err.message : 'Không thể xóa CV.');
      }
    }
  };

  const handleExport = (targetCv: CV) => {
    router.push(`/candidate/cvs/builder?edit=${encodeURIComponent(targetCv.id)}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`);
  };

  const closeViewer = useCallback(() => setSelectedCvForViewer(null), []);

  return (
    <div className="bg-slate-50/60 dark:bg-[var(--surface)] min-h-screen py-8 text-[var(--heading)] dark:text-[var(--retro-cream)] space-y-8 transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        
        {/* 06 — Header Section (Figma Screen 06) */}
        <Reveal direction="up" delay={0}>
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-slate-200 dark:border-[var(--border)] pb-4">
            <div className="space-y-1">
              <span className="text-[11px] font-sans font-semibold text-[var(--primary)] dark:text-[var(--retro-sky)] uppercase tracking-widest">
                CANDIDATE ASSETS
              </span>
              <h1 className="text-3xl font-editorial font-bold text-[var(--heading)] dark:text-[var(--retro-cream)]">
                {t('candidatePages.myCvsTitle', 'Hồ Sơ & Bản Lưu Năng Lực midCV®')}
                <span className="sr-only"> — Thư Viện CV Cá Nhân</span>
              </h1>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {quota && (
                <div
                  id="cv-quota-badge"
                  className={`whitespace-nowrap px-3 py-2 rounded-xl text-xs font-sans font-semibold border flex items-center gap-1.5 transition ${
                    quota.remainingSlots === 0
                      ? 'bg-amber-50 dark:bg-amber-950/40 border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300'
                      : 'bg-blue-50 dark:bg-[var(--surface)] border-blue-200 dark:border-blue-900/50 text-[var(--primary)] dark:text-[var(--retro-sky)]'
                  }`}
                  title={`${isVi ? 'Gói tài khoản' : 'Account plan'}: ${quota.plan} (${quota.currentCount}/${quota.maxLimit} CV)`}
                >
                  <span className="font-bold">{quota.plan}</span>
                  <span className="opacity-40">|</span>
                  <span>{quota.currentCount}/{quota.maxLimit} CV</span>
                </div>
              )}
              <button
                id="upload-cv-btn"
                onClick={() => setIsUploadModalOpen(true)}
                disabled={quota?.canUpload !== true}
                className="px-4 py-2.5 rounded-xl text-xs font-semibold border border-slate-200 dark:border-[var(--border)] text-[var(--heading)] dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-[var(--surface)] disabled:opacity-50 disabled:cursor-not-allowed transition cursor-pointer"
                title={quota?.canUpload !== true ? (isVi ? 'Đã đạt giới hạn hoặc chưa kiểm tra được hạn mức CV' : 'CV limit reached or quota unavailable') : undefined}
              >
                {t('candidatePages.uploadCv', 'Tải CV Lên / Ingest Repo')}
              </button>
              {quota?.canUpload === true && (
                <Link href={builderPath} className="flex items-center gap-1.5 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)]">
                  <Plus aria-hidden="true" className="size-4" />
                  {t('candidatePages.createCv', 'Tạo CV mới')}
                </Link>
              )}
              {quota?.canUpload !== true && (
                <p role="status" className="basis-full text-sm text-[var(--text-secondary)]">
                  {quota ? (isVi ? 'Đã hết hạn mức tạo CV. Bạn vẫn có thể quản lý các CV hiện có.' : 'CV quota reached. You can still manage your existing CVs.')
                    : (isVi ? 'Chưa xác định được hạn mức CV.' : 'CV quota unavailable.')}
                </p>
              )}
            </div>
          </div>
        </Reveal>

        {resume && <div className="rounded-xl border border-blue-200 p-4 text-sm">
          <p>{isVi ? 'Xác nhận CV để tiếp tục ứng tuyển vào tin đã chọn.' : 'Confirm a CV to continue applying to your selected job.'}</p>
          {cvList.some(cv => cv.status?.toUpperCase() === 'CONFIRMED') && <Link className="mt-2 inline-block font-semibold underline" href={resume}>{isVi ? 'Quay lại ứng tuyển' : 'Resume application'}</Link>}
        </div>}
        {refreshError && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--warning)]/40 bg-[var(--warning-bg)] px-4 py-3 text-sm text-[var(--warning)]">
            <span>{refreshError}</span>
            <button
              type="button"
              onClick={() => loadCVs({ background: true })}
              className="font-semibold underline cursor-pointer"
            >
              {isVi ? 'Làm mới lại' : 'Retry refresh'}
            </button>
          </div>
        )}
        {/* 06 — CV Cards Grid, Loading, Error or Genuine Empty State */}
        {isLoading ? (
          <EmptyState
            type="LOADING"
            title={t('common.loading', 'Đang tải danh sách CV...')}
            description="Hệ thống đang đồng bộ danh sách hồ sơ năng lực..."
          />
        ) : fetchError ? (
          <EmptyState
            type="ERROR"
            title="Không thể tải thư viện CV"
            description={fetchError}
            primaryCtaText={t('common.retry', 'Thử lại')}
            onPrimaryCtaClick={loadCVs}
          />
        ) : cvList.length > 0 ? (
          <>
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div role="group" aria-label="Chế độ xem nội dung CV" className="inline-flex rounded-xl border border-slate-200 bg-white p-1 shadow-sm dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <button type="button" aria-pressed={previewMode === 'original'} onClick={() => setPreviewMode('original')} className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${previewMode === 'original' ? 'bg-blue-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300'}`}>CV gốc</button>
              <button type="button" aria-pressed={previewMode === 'extracted'} onClick={() => setPreviewMode('extracted')} className={`rounded-lg px-4 py-2 text-sm font-semibold transition-colors motion-reduce:transition-none ${previewMode === 'extracted' ? 'bg-blue-800 text-white shadow-sm' : 'text-slate-600 hover:bg-slate-50 dark:text-slate-300'}`}>CV đã bóc tách</button>
            </div>
            <div role="group" aria-label="Bố cục thư viện CV" className="inline-flex rounded-xl border border-slate-200 bg-white p-1 dark:border-[var(--border)] dark:bg-[var(--surface)]">
              <button type="button" aria-pressed={layout === 'grid'} onClick={() => setLayout('grid')} className={`rounded-lg px-3 py-2 text-xs font-semibold ${layout === 'grid' ? 'bg-slate-100 text-slate-900' : 'text-slate-500'}`}>Lưới</button>
              <button type="button" aria-pressed={layout === 'list'} onClick={() => setLayout('list')} className={`rounded-lg px-3 py-2 text-xs font-semibold ${layout === 'list' ? 'bg-slate-100 text-slate-900' : 'text-slate-500'}`}>Danh sách</button>
            </div>
          </div>
          <div className={layout === 'grid' ? 'grid auto-rows-fr grid-cols-1 gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4' : 'grid grid-cols-1 gap-3'}>
            {cvList.map((cv, idx) => <Reveal key={cv.id} delay={staggerDelay(idx)} className="h-full">
              <CVLibraryDocumentCard
                cv={cv} ownerId={userId || ''} mode={previewMode} layout={layout}
                onOpen={(targetCv, mode) => setSelectedCvForViewer({ cv: targetCv, mode })}
                onReview={setSelectedCvForReview} onHistory={setSelectedCvForHistory}
                onMetadata={setSelectedCvForMetadata} onBuilder={handleExport} onDelete={(target) => void handleDelete(target)}
              />
            </Reveal>)}

            {/* Upload New / Ingest Repo Card (Dashed) */}
            <Reveal delay={staggerDelay(cvList.length)} className="h-full">
              <button
                type="button"
                disabled={quota?.canUpload !== true}
                onClick={() => setIsUploadModalOpen(true)}
                className={`border-2 border-dashed rounded-xl p-8 flex w-full flex-col items-center justify-center text-center transition min-h-[220px] h-full space-y-3 ${
                  quota?.canUpload !== true
                    ? 'border-slate-200 dark:border-[var(--border)] opacity-50 cursor-not-allowed bg-slate-50/20 dark:bg-[var(--surface)]/20'
                    : 'border-slate-200 dark:border-[var(--border)] hover:border-[var(--border)] cursor-pointer hover:bg-slate-50/50 dark:hover:bg-[var(--surface)]/50'
                }`}
              >
                <div className="w-12 h-12 rounded-xl bg-[var(--surface-secondary)] dark:bg-[var(--surface)] text-[var(--primary)] flex items-center justify-center border border-[var(--border-soft)] dark:border-[var(--border)]">
                  <Upload className="w-5 h-5" />
                </div>
                <div>
                  <div className="text-sm font-semibold text-[var(--heading)] dark:text-white">{t('candidatePages.uploadCv', isVi ? 'Tải CV Mới Lên' : 'Upload New CV')}</div>
                  <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mt-1">
                    {isVi ? 'Kéo thả PDF, DOCX hoặc trích xuất từ repository' : 'Drag & drop PDF, DOCX or extract from repository'}
                  </p>
                </div>
              </button>
            </Reveal>
          </div>
          </>
        ) : (
          <EmptyState
            type="EMPTY"
            icon={<FolderOpen className="w-8 h-8 text-[var(--primary)]" />}
            title={t('emptyStates.cvs.emptyTitle', 'Bạn chưa có CV nào')}
            description={t('emptyStates.cvs.emptyDesc', 'Tạo hồ sơ CV có cấu trúc hoặc tải lên bản CV để hệ thống trích xuất năng lực và kích hoạt đối sánh AI.')}
            primaryCtaText={quota?.canUpload === true ? t('emptyStates.cvs.createCvCta', 'Tạo CV Mới') : undefined}
            primaryCtaHref={quota?.canUpload === true ? builderPath : undefined}
            secondaryCtaText={quota?.canUpload === true ? t('emptyStates.cvs.uploadCvCta', 'Tải CV Lên') : undefined}
            onSecondaryCtaClick={quota?.canUpload === true ? () => setIsUploadModalOpen(true) : undefined}
          />
        )}

        </div>

      {/* Upload Modal */}
      {isUploadModalOpen && quota?.canUpload === true && (
        <CVUploadModal
          isOpen={true}
          quota={quota}
          onClose={() => setIsUploadModalOpen(false)}
          onUploadSuccess={(newCv) => {
            setIsUploadModalOpen(false);
            clearCVPreviewCache();
            loadCVs();
            setSelectedCvForReview(newCv);
          }}
          onSuccess={() => {
            setIsUploadModalOpen(false);
            clearCVPreviewCache();
            loadCVs();
          }}
        />
      )}

      {/* CV Extraction & Evidence Review Modal */}
      {selectedCvForReview && (
        <CVExtractionReviewModal
          isOpen={true}
          cvId={selectedCvForReview.id}
          onClose={() => setSelectedCvForReview(null)}
          onCvUpdated={() => { clearCVPreviewCache(); loadCVs({ background: true }); }}
          onConfirmed={() => {
            clearCVPreviewCache();
            const confirmedId = selectedCvForReview.id;
            setCvList((current) =>
              current.map((item) =>
                item.id === confirmedId ? { ...item, status: 'CONFIRMED' } : item
              )
            );
            loadCVs({ background: true });
            if (resume && userId && getAuthUser()?.id === userId) {
              rememberCvChoice(userId, returnTo, confirmedId);
              router.push(resume);
            }
          }}
        />
      )}

      <CVCardMetadataModal
        key={selectedCvForMetadata?.id ?? 'closed'}
        cv={selectedCvForMetadata}
        onClose={() => setSelectedCvForMetadata(null)}
        onSaved={(updatedCv) => {
          clearCVPreviewCache();
          setCvList((current) => current.map((cv) => cv.id === updatedCv.id ? updatedCv : cv));
          setSelectedCvForMetadata(null);
        }}
      />

      {selectedCvForViewer && userId && <CVLibraryDocumentViewer
        cv={selectedCvForViewer.cv}
        ownerId={userId}
        initialMode={selectedCvForViewer.mode}
        onClose={closeViewer}
        onEdit={() => { const cv = selectedCvForViewer.cv; setSelectedCvForViewer(null); setSelectedCvForReview(cv); }}
      />}

      {/* Version History Modal */}
      {selectedCvForHistory && (
        <div id="version-history-modal" className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-md p-4 animate-fade-in duration-150">
          <div className="bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-[var(--border)] rounded-xl p-6 max-w-xl w-full shadow-2xl space-y-5 text-[var(--heading)] dark:text-[var(--retro-cream)] max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between border-b border-slate-100 dark:border-[var(--border)] pb-4">
              <div>
                <span className="text-[10px] font-sans font-semibold uppercase text-[var(--primary)] dark:text-[var(--retro-sky)] tracking-wider">
                  IMMUTABLE AUDIT TRAIL
                </span>
                <h3 className="text-lg font-bold font-editorial text-[var(--heading)] dark:text-white">
                  Lịch Sử Phiên Bản CV
                </h3>
                <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mt-0.5">
                  {selectedCvForHistory.title}
                </p>
              </div>
              <button
                id="close-version-history-modal-btn"
                onClick={() => setSelectedCvForHistory(null)}
                className="p-1 rounded-xl text-slate-400 hover:text-[var(--heading)] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[var(--surface)] transition"
              >
                ✕
              </button>
            </div>

            {/* Version List */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {(selectedCvForHistory.versions || []).map((ver) => {
                const isActive = ver.versionNumber === (selectedCvForHistory.currentVersionNumber || 1);
                return (
                  <div
                    key={ver.id}
                    className={`p-4 rounded-xl border transition-[color,background-color,border-color,box-shadow] ${
                      isActive
                        ? 'bg-[var(--surface-secondary)]/60 dark:bg-[var(--success)]/10 border-[var(--border)]/40'
                        : 'bg-slate-50 dark:bg-[var(--surface)] border-slate-200 dark:border-[var(--border)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded text-xs font-sans font-bold bg-[var(--primary)] text-white">
                          v{ver.versionNumber}.0
                        </span>
                        {isActive && (
                          <span className="text-[10px] font-semibold text-[var(--heading)] dark:text-[var(--success)] bg-[var(--surface-secondary)] dark:bg-[var(--success)]/20 px-2 py-0.5 rounded-xl border border-[var(--border)]/30">
                            Phiên bản hiện tại
                          </span>
                        )}
                      </div>
                      <span className="text-[11px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] font-sans">
                        {ver.createdAt}
                      </span>
                    </div>

                    {ver.summaryText && (
                      <p className="text-xs text-[var(--text-secondary)] dark:text-[var(--text-secondary)] mt-2 line-clamp-2 leading-relaxed">
                        {ver.summaryText}
                      </p>
                    )}

                    <div className="mt-3 pt-3 border-t border-slate-200/60 dark:border-[var(--border)] flex items-center justify-between">
                      <span className="text-[10px] text-[var(--text-secondary)] dark:text-[var(--text-secondary)] font-sans">
                        {ver.sections?.length || 0} mục nội dung
                      </span>
                      <Link
                        href={`/candidate/cvs/builder?edit=${encodeURIComponent(selectedCvForHistory.id)}&v=${ver.versionNumber}${returnTo ? `&returnTo=${encodeURIComponent(returnTo)}` : ''}`}
                        className="text-xs font-semibold text-[var(--primary)] dark:text-[var(--retro-sky)] hover:underline flex items-center gap-1"
                      >
                        <span>Mở bản này trong Studio</span>
                        <ExternalLink className="w-3 h-3" />
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-[var(--border)] flex justify-end">
              <button
                onClick={() => setSelectedCvForHistory(null)}
                className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-100 dark:bg-[var(--surface)] text-[var(--heading)] dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-[var(--surface)] transition"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}
