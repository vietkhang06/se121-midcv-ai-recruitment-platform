'use client';

import { confirmChange, requestConfirmation, notifySuccess, notifyError } from '@/lib/globalFeedback';

import React, { useState, useEffect, useRef } from 'react';
import { Company, Job } from '@/types';
import { fetchRecruiterCompany, saveCompanyProfile, submitCompanyVerification, fetchRecruiterJobs } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { RecruiterPageHeader } from '@/components/recruiter/RecruiterPageHeader';
import { CompanyVerificationBanner } from '@/components/recruiter/CompanyVerificationBanner';
import { Building2, Save, CheckCircle2, Send, AlertCircle } from 'lucide-react';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function getErrorMessage(error: unknown, fallback: string): string {
  if (isRecord(error) && isRecord(error.response) && isRecord(error.response.data)) {
    const responseMessage = error.response.data.message;
    if (typeof responseMessage === 'string' && responseMessage) {
      return responseMessage;
    }
  }

  if (error instanceof Error && error.message) {
    return error.message;
  }

  if (isRecord(error) && typeof error.message === 'string' && error.message) {
    return error.message;
  }

  return fallback;
}

export default function CompanyProfilePage() {
  const { t, locale } = useLanguage();
  const [company, setCompany] = useState<Company | null>(null);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [isSaving, setIsSaving] = useState<boolean>(false);
  const [savedSuccess, setSavedSuccess] = useState<boolean>(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isSubmittingVerification, setIsSubmittingVerification] = useState<boolean>(false);
  const [verificationFeedback, setVerificationFeedback] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const requestId = useRef(0);

  const loadData = React.useCallback(() => {
    const activeRequestId = ++requestId.current;
    setLoadError(null);
    Promise.all([
      fetchRecruiterCompany(),
      fetchRecruiterJobs()
    ])
      .then(([comp, jobList]) => {
        if (activeRequestId !== requestId.current) return;
        setCompany(comp);
        setJobs(jobList || []);
      })
      .catch((error: unknown) => {
        if (activeRequestId === requestId.current) {
          setLoadError(getErrorMessage(error, 'Không thể tải thông tin doanh nghiệp.'));
        }
      });
  }, []);

  useEffect(() => {
    const activeRequestId = ++requestId.current;
    void Promise.all([
      fetchRecruiterCompany(),
      fetchRecruiterJobs()
    ])
      .then(([comp, jobList]) => {
        if (activeRequestId !== requestId.current) return;
        setCompany(comp);
        setJobs(jobList || []);
      })
      .catch((error: unknown) => {
        if (activeRequestId === requestId.current) {
          setLoadError(getErrorMessage(error, 'Không thể tải thông tin doanh nghiệp.'));
        }
      });
    return () => {
      requestId.current += 1;
    };
  }, []);

  if (loadError && !company) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[var(--surface)] text-slate-800 dark:text-slate-100 transition-colors flex items-center justify-center p-12">
        <div className="text-center text-slate-500 dark:text-slate-400 max-w-md space-y-4">
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <h2 className="text-base font-bold text-slate-900 dark:text-white">Không thể tải thông tin doanh nghiệp</h2>
          <p className="text-xs text-rose-600 dark:text-rose-400">{loadError}</p>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold transition cursor-pointer"
          >
            Thử lại
          </button>
        </div>
      </div>
    );
  }

  if (!company) {
    return (
      <div className="min-h-screen bg-slate-50 dark:bg-[var(--surface)] text-slate-800 dark:text-slate-100 transition-colors flex items-center justify-center p-12">
        <div className="text-center text-slate-500 dark:text-slate-400">
          <div className="inline-block animate-spin rounded-xl h-8 w-8 border-b-2 border-blue-600 mb-3" />
          <p className="text-sm font-medium">{t('common.loading', 'Đang tải thông tin doanh nghiệp...')}</p>
        </div>
      </div>
    );
  }

  const handleSaveCompany = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!await confirmChange('Lưu thay đổi thông tin doanh nghiệp?')) return;
    setIsSaving(true);
    setSavedSuccess(false);
    setSaveError(null);
    try {
      const updated = await saveCompanyProfile(company);
      notifySuccess('Đã lưu thông tin doanh nghiệp.');
      setCompany(updated);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3000);
    } catch (error: unknown) {
      setSaveError(getErrorMessage(error, locale === 'vi' ? 'Không thể lưu thông tin doanh nghiệp.' : 'Failed to update company profile'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSubmitVerification = async () => {
    if (!company.name?.trim()) {
      notifyError('Tên doanh nghiệp là bắt buộc khi nộp thẩm định.');
      return;
    }
    if (!company.taxCode?.trim()) {
      notifyError('Mã số thuế là bắt buộc khi nộp thẩm định.');
      return;
    }

    if (!await requestConfirmation({ title: 'Gửi hồ sơ thẩm định doanh nghiệp?', variant: 'warning' })) return;
    setIsSubmittingVerification(true);
    setVerificationFeedback(null);
    try {
      await saveCompanyProfile(company);
      const updated = await submitCompanyVerification();
      notifySuccess('Đã gửi hồ sơ thẩm định.');
      setCompany(updated);
      setVerificationFeedback('Hồ sơ thẩm định doanh nghiệp đã được gửi đến Ban Quản Trị thành công!');
      setTimeout(() => setVerificationFeedback(null), 5000);
    } catch (error: unknown) {
      notifyError(getErrorMessage(error, 'Lỗi khi gửi yêu cầu thẩm định doanh nghiệp'));
    } finally {
      setIsSubmittingVerification(false);
    }
  };

  const publishedJobsCount = jobs.filter(j => j.status === 'PUBLISHED').length;
  const canSubmitVerification = company.verificationStatus !== 'VERIFIED' && company.verificationStatus !== 'UNDER_REVIEW';

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-[var(--surface)] text-slate-800 dark:text-slate-100 flex flex-col transition-colors pb-16 w-full min-w-0">
      <main className="flex-1 w-full max-w-4xl min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
        {/* Recruiter Header */}
        <RecruiterPageHeader
          title={t('companyPages.title', 'Hồ Sơ Doanh Nghiệp & Trạng Thái Xác Minh')}
          subtitle={t('companyPages.subtitle', 'Quản lý thông tin thương hiệu công ty và xác thực quyền xuất bản tin')}
          categoryTag="Enterprise Verification"
        />

        {/* Verification Status Banner */}
        <CompanyVerificationBanner
          status={company.verificationStatus}
          companyName={company.name}
          reason={company.verificationReason}
        />

        {/* Success Alert */}
        {savedSuccess && (
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-200 dark:border-emerald-800/60 text-emerald-800 dark:text-emerald-300 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 flex-shrink-0" />
            <span>{t('companyPages.saveSuccess', 'Thông tin doanh nghiệp đã được cập nhật thành công!')}</span>
          </div>
        )}

        {/* Verification Submission Success Alert */}
        {verificationFeedback && (
          <div className="p-4 rounded-xl bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800/60 text-blue-800 dark:text-blue-300 text-sm flex items-center gap-2">
            <CheckCircle2 className="w-5 h-5 text-blue-600 dark:text-blue-400 flex-shrink-0" />
            <span>{verificationFeedback}</span>
          </div>
        )}

        {/* Company Quick Metrics */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
            <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1 font-sans">Doanh nghiệp</span>
            <span className="text-base font-bold text-slate-900 dark:text-white line-clamp-1">{company.name}</span>
          </div>
          <div className="bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
            <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1 font-sans">Tin tuyển dụng đang mở</span>
            <span className="text-xl font-bold text-blue-600 dark:text-blue-400 font-sans">{publishedJobsCount} / {jobs.length}</span>
          </div>
          <div className="bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 rounded-xl p-5 shadow-xs">
            <span className="text-xs text-slate-500 dark:text-slate-400 block mb-1 font-sans">Mã số thuế</span>
            <span className="text-sm font-semibold font-sans text-slate-800 dark:text-slate-200">{company.taxCode || 'Chưa cập nhật'}</span>
          </div>
        </div>

        {/* Company Edit Form */}
        <form onSubmit={handleSaveCompany} className="bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 shadow-xs space-y-6 transition-colors">
          {saveError && (
            <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              {saveError}
            </div>
          )}

          <div className="space-y-4">
            <div className="flex items-center gap-2 border-b border-slate-100 dark:border-slate-800/80 pb-3">
              <Building2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                {locale === 'vi' ? 'Thông tin pháp lý' : 'Legal information'}
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('companyPages.nameLabel', 'Tên Doanh nghiệp chính thức')} *
                </label>
                <input
                  type="text"
                  value={company.name ?? ''}
                  onChange={(e) => setCompany({ ...company, name: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-medium"
                  required
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {locale === 'vi' ? 'Mã số thuế doanh nghiệp' : 'Tax Code'} *
                </label>
                <input
                  type="text"
                  value={company.taxCode ?? ''}
                  onChange={(e) => setCompany({ ...company, taxCode: e.target.value })}
                  placeholder="0108877665"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-sans"
                  required
                />
              </div>

              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('companyPages.industryLabel', 'Lĩnh vực hoạt động')}
                </label>
                <input
                  type="text"
                  value={company.industry ?? ''}
                  disabled
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400 text-xs cursor-not-allowed font-medium"
                />
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  {locale === 'vi'
                    ? 'Trường này được khóa theo hồ sơ đăng ký doanh nghiệp để đảm bảo tính nhất quán khi thẩm định.'
                    : 'Locked to the registered company profile for verification consistency.'}
                </p>
              </div>
            </div>
          </div>

          <div className="space-y-4 pt-2">
            <h3 className="border-b border-slate-100 dark:border-slate-800/80 pb-3 text-base font-bold text-slate-900 dark:text-white">
              {locale === 'vi' ? 'Liên hệ tuyển dụng' : 'Recruitment contact'}
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('companyPages.websiteLabel', 'Website công ty')}
                </label>
                <input
                  type="url"
                  value={company.website ?? ''}
                  onChange={(e) => setCompany({ ...company, website: e.target.value })}
                  placeholder="https://company.example.com"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-sans"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('companyPages.sizeLabel', 'Quy mô nhân sự')}
                </label>
                <input
                  type="text"
                  value={company.companySize ?? ''}
                  onChange={(e) => setCompany({ ...company, companySize: e.target.value })}
                  placeholder="50-200 nhân viên"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('companyPages.emailLabel', 'Email liên hệ tuyển dụng')}
                </label>
                <input
                  type="email"
                  value={company.contactEmail ?? ''}
                  onChange={(e) => setCompany({ ...company, contactEmail: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-sans"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  {t('companyPages.phoneLabel', 'Số điện thoại liên hệ')}
                </label>
                <input
                  type="text"
                  value={company.contactPhone ?? ''}
                  onChange={(e) => setCompany({ ...company, contactPhone: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-700 text-slate-900 dark:text-white text-xs focus:outline-none focus:ring-2 focus:ring-blue-500 font-sans"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
            {canSubmitVerification ? (
              <button
                type="button"
                onClick={handleSubmitVerification}
                disabled={isSubmittingVerification || isSaving}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-emerald-600 hover:bg-emerald-700 shadow-xs transition active:scale-95 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-4 h-4" />
                <span>
                  {isSubmittingVerification
                    ? (locale === 'vi' ? 'Đang gửi...' : 'Submitting...')
                    : company.verificationStatus === 'CHANGES_REQUESTED'
                    ? (locale === 'vi' ? 'Nộp lại Thẩm định (Resubmit)' : 'Resubmit Verification')
                    : (locale === 'vi' ? 'Gửi Yêu Cầu Thẩm Định Doanh Nghiệp' : 'Submit for Verification')}
                </span>
              </button>
            ) : (
              <div />
            )}

            <button
              type="submit"
              disabled={isSaving}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs text-white bg-blue-600 hover:bg-blue-700 shadow-xs transition active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{isSaving ? (locale === 'vi' ? 'Đang lưu...' : 'Saving...') : t('companyPages.saveButton', 'Lưu Thông Tin Doanh Nghiệp')}</span>
            </button>
          </div>
        </form>
      </main>
    </div>
  );
}
