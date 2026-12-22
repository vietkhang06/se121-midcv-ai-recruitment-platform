'use client';

import { notifySuccess } from '@/lib/globalFeedback';

import { useLanguage } from '@/context/LanguageContext';
import { statusLabel } from '@/lib/statusLabels';
import React, { useState, useEffect, useCallback } from 'react';
import Link from 'next/link';
import {
  Building2,
  ArrowLeft,
  ShieldCheck,
  CheckCircle2,
  XCircle,
  Clock,
  Search,
  ShieldAlert,
  Loader2,
  RefreshCw,
  AlertTriangle,
  RotateCcw,
  Ban,
  FileEdit,
  Eye,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';
import { AnimatedModalShell } from '@/components/motion/AnimatedModalShell';
import { adminApi } from '@/lib/api';
import { CompanyAdminDto, CompanyVerificationState, CompanyReviewAction } from '@/types';

type CompanyStatusFilter = 'ALL' | CompanyVerificationState;

const COMPANY_STATUS_FILTERS: { id: CompanyStatusFilter; label: string }[] = [
  { id: 'ALL', label: 'Tất cả' },
  { id: 'PENDING', label: 'Chờ duyệt' },
  { id: 'UNDER_REVIEW', label: 'Đang thẩm định' },
  { id: 'VERIFIED', label: 'Đã xác minh' },
  { id: 'CHANGES_REQUESTED', label: 'Yêu cầu sửa đổi' },
  { id: 'REJECTED', label: 'Từ chối' },
  { id: 'SUSPENDED', label: 'Đình chỉ' }
];

const actionLabels: Record<CompanyReviewAction, readonly [string, string]> = {
  START_REVIEW: ['Bắt đầu thẩm định', 'Start review'],
  VERIFY: ['Xác minh doanh nghiệp', 'Verify company'],
  REQUEST_CHANGES: ['Yêu cầu bổ sung', 'Request changes'],
  REJECT: ['Từ chối xác minh', 'Reject verification'],
  SUSPEND: ['Đình chỉ doanh nghiệp', 'Suspend company'],
  RESTORE: ['Khôi phục hoạt động', 'Restore operations'],
};

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function AdminCompaniesPage() {
  const { locale } = useLanguage();
  const vi = locale === 'vi';

  const [companies, setCompanies] = useState<CompanyAdminDto[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<CompanyStatusFilter>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Modal State for Review Actions
  const [selectedCompany, setSelectedCompany] = useState<CompanyAdminDto | null>(null);
  const [actionType, setActionType] = useState<CompanyReviewAction | null>(null);
  const [actionNotes, setActionNotes] = useState('');
  const [submittingAction, setSubmittingAction] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const fetchCompanies = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const res = await adminApi.getCompanies({
        status: filterStatus === 'ALL' ? undefined : filterStatus,
        search: searchTerm.trim() || undefined,
        page: currentPage,
        size: 10
      });

      setCompanies(res.content || []);
      setTotalPages(res.totalPages || 0);
      setTotalElements(res.totalElements || 0);
    } catch (error: unknown) {
      setError(errorMessage(error, 'Không thể tải danh sách doanh nghiệp.'));
    } finally {
      setLoading(false);
    }
  }, [currentPage, filterStatus, searchTerm]);

  useEffect(() => {
    let active = true;

    const loadCompanies = () => {
      if (active) void fetchCompanies();
    };

    void Promise.resolve().then(loadCompanies);

    return () => {
      active = false;
    };
  }, [fetchCompanies]);

  const handleOpenActionModal = (
    company: CompanyAdminDto,
    action: CompanyReviewAction
  ) => {
    setSelectedCompany(company);
    setActionType(action);
    setActionNotes('');
    setFeedback(null);
  };

  const handleExecuteAction = async () => {
    if (!selectedCompany || !actionType) return;

    // Check mandatory notes for rejection, change request, suspension
    if (
      ['REQUEST_CHANGES', 'REJECT', 'SUSPEND'].includes(actionType) &&
      !actionNotes.trim()
    ) {
      setFeedback({
        type: 'error',
        text: vi
          ? 'Vui lòng nhập lý do cụ thể cho thao tác này.'
          : 'Enter a reason for this decision.'
      });
      return;
    }

    setSubmittingAction(true);
    setFeedback(null);

    try {
      await adminApi.transitionCompanyVerification(selectedCompany.id, {
        action: actionType,
        notes: actionNotes.trim() || undefined
      });

      notifySuccess(vi ? 'Đã cập nhật trạng thái doanh nghiệp.' : 'Company status updated.');
      setFeedback({
        type: 'success',
        text: `${actionLabels[actionType][vi ? 0 : 1]} · ${selectedCompany.name}`
      });

      setSelectedCompany(null);
      setActionType(null);
      fetchCompanies();
    } catch (error: unknown) {
      setFeedback({
        type: 'error',
        text: errorMessage(error, 'Lỗi khi cập nhật trạng thái doanh nghiệp.')
      });
    } finally {
      setSubmittingAction(false);
    }
  };

  const renderStatusBadge = (status: CompanyVerificationState) => {
    switch (status) {
      case 'VERIFIED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[10px] font-bold bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
            <CheckCircle2 className="w-3 h-3" />
            {statusLabel(status, locale)}
          </span>
        );

      case 'UNDER_REVIEW':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[10px] font-bold bg-blue-100 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
            <Eye className="w-3 h-3" />
            {statusLabel(status, locale)}
          </span>
        );

      case 'CHANGES_REQUESTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[10px] font-bold bg-[var(--primary-light)] text-[var(--primary)] border border-[var(--border)]">
            <FileEdit className="w-3 h-3" />
            {statusLabel(status, locale)}
          </span>
        );

      case 'PENDING':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[10px] font-bold bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
            <Clock className="w-3 h-3" />
            {statusLabel(status, locale)}
          </span>
        );

      case 'REJECTED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[10px] font-bold bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            <XCircle className="w-3 h-3" />
            {statusLabel(status, locale)}
          </span>
        );

      case 'SUSPENDED':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-xl text-[10px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-300 dark:border-slate-700">
            <Ban className="w-3 h-3" />
            {statusLabel(status, locale)}
          </span>
        );

      default:
        return <span>{statusLabel(status, locale)}</span>;
    }
  };

  return (
    <div className="min-h-screen bg-[var(--surface)] dark:bg-[var(--surface)] text-slate-800 dark:text-slate-100 transition-colors">
      <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">

        {/* Breadcrumb Navigation */}
        <div className="flex items-center gap-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
          <Link
            href="/admin"
            className="hover:text-[var(--primary)] transition flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Quay lại Trang Quản trị</span>
          </Link>
        </div>

        {/* Page Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-slate-200 dark:border-slate-800">
          <div>
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-[var(--primary)] text-white shadow-sm">
                <Building2 className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Thẩm Định & Xác Thực Doanh Nghiệp
              </h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Kiểm tra hồ sơ pháp lý, phê duyệt quyền đăng tin tuyển dụng và quản lý trạng thái doanh nghiệp.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 shrink-0">
            <ShieldAlert className="w-4 h-4 text-rose-500" />
            <span>Khu vực Độc quyền Admin</span>
          </div>
        </div>

        {/* Feedback Alert */}
        {feedback && !selectedCompany && (
          <div
            className={`p-4 rounded-xl flex items-center gap-3 text-sm font-medium transition-all ${
              feedback.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                : 'bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800'
            }`}
          >
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : (
              <XCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span>{feedback.text}</span>
          </div>
        )}

        {/* Search & Filter Bar */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(0);
              }}
              placeholder="Tìm theo tên công ty hoặc MST..."
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-[var(--primary)]"
            />
          </div>

          <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-2 sm:pb-0">
            {COMPANY_STATUS_FILTERS.map((st) => (
              <button
                key={st.id}
                onClick={() => {
                  setFilterStatus(st.id);
                  setCurrentPage(0);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer whitespace-nowrap ${
                  filterStatus === st.id
                    ? 'bg-[var(--primary)] text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>
        </div>

        {/* Loading State */}
        {loading && (
          <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-[var(--surface)] rounded-xl border border-slate-200 dark:border-slate-800">
            <Loader2 className="w-8 h-8 text-[var(--primary)] animate-spin mb-3" />
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">
              Đang tải danh sách thẩm định doanh nghiệp...
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-8 rounded-xl bg-white dark:bg-[var(--surface)] border border-rose-200 dark:border-rose-900/50 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Lỗi tải dữ liệu
            </h3>
            <p className="text-xs text-rose-600 dark:text-rose-400 max-w-md mx-auto">
              {error}
            </p>
            <button
              onClick={fetchCompanies}
              className="px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Thử lại
            </button>
          </div>
        )}

        {/* Empty State */}
        {!loading && !error && companies.length === 0 && (
          <div className="p-12 rounded-xl bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 text-center space-y-3">
            <Building2 className="w-10 h-10 text-slate-400 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Không có doanh nghiệp nào
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Không tìm thấy hồ sơ doanh nghiệp nào phù hợp với bộ lọc hoặc từ khóa hiện tại.
            </p>
          </div>
        )}

        {/* Company Table */}
        {!loading && !error && companies.length > 0 && (
          <div className="min-w-0 overflow-x-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-xs">
            <table className="block w-full text-left text-xs md:table">
              <thead className="hidden border-b border-[var(--border)] bg-[var(--surface-secondary)] text-[var(--heading)] md:table-header-group">
                <tr>
                  <th className="py-3.5 px-4">
                    {vi ? 'Doanh nghiệp' : 'Company'}
                  </th>
                  <th className="py-3.5 px-4">
                    {vi ? 'Mã số thuế' : 'Tax ID'}
                  </th>
                  <th className="py-3.5 px-4">
                    {vi ? 'Lĩnh vực' : 'Industry'}
                  </th>
                  <th className="py-3.5 px-4">
                    {vi ? 'Trạng thái' : 'Status'}
                  </th>
                  <th className="py-3.5 px-4">
                    {vi ? 'Ghi chú xét duyệt' : 'Review note'}
                  </th>
                  <th className="py-3.5 px-4 text-right">
                    {vi ? 'Thao tác' : 'Actions'}
                  </th>
                </tr>
              </thead>

              <tbody className="block divide-y divide-[var(--border)] md:table-row-group">
                {companies.map((c) => (
                  <tr
                    key={c.id}
                    className="block px-2 py-3 transition hover:bg-[var(--surface-secondary)] md:table-row md:p-0"
                  >
                    <td className="block px-3 py-2 font-bold text-[var(--heading)] md:table-cell md:px-4 md:py-4">
                      <div className="flex items-center gap-2">
                        <Building2 className="w-4 h-4 text-[var(--primary)] shrink-0" />
                        <span>{c.name}</span>
                      </div>
                      <span className="text-[11px] font-normal text-slate-500 dark:text-slate-400 block ml-6">
                        {c.website && (
                          <span className="break-all">{c.website}</span>
                        )}
                      </span>
                    </td>

                    <td className={`px-3 py-1.5 text-[var(--text-secondary)] md:table-cell md:px-4 md:py-4 ${c.taxCode ? 'block' : 'hidden'}`}>
                      <span className="font-semibold md:hidden">
                        {vi ? 'Mã số thuế' : 'Tax ID'} ·
                      </span>
                      {c.taxCode || '—'}
                    </td>

                    <td title={c.industry || undefined} className={`px-3 py-1.5 text-[var(--text-secondary)] md:table-cell md:px-4 md:py-4 ${c.industry ? 'block' : 'hidden'}`}>
                      <span className="font-semibold md:hidden">
                        {vi ? 'Lĩnh vực' : 'Industry'} ·
                      </span>
                      {c.industry ? (statusLabel(c.industry, locale) !== 'Chưa xác định' && statusLabel(c.industry, locale) !== 'Unknown' ? statusLabel(c.industry, locale) : c.industry) : '—'}
                    </td>

                    <td className="block px-3 py-2 md:table-cell md:px-4 md:py-4">
                      {renderStatusBadge(c.verificationStatus)}
                    </td>

                    <td className={`break-words px-3 py-1.5 text-xs text-[var(--text-secondary)] md:table-cell md:max-w-xs md:px-4 md:py-4 ${c.reviewNotes ? 'block' : 'hidden'}`}>
                      <span className="font-semibold md:hidden">
                        {vi ? 'Ghi chú' : 'Review note'} ·
                      </span>
                      {c.reviewNotes || '—'}
                    </td>

                    <td className="block px-3 py-2 md:table-cell md:px-4 md:py-4">
                      <div className="flex flex-wrap items-center gap-1.5 md:justify-end">
                        {c.verificationStatus === 'PENDING' && (
                          <button
                            onClick={() => handleOpenActionModal(c, 'START_REVIEW')}
                            className="px-2.5 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>Bắt đầu duyệt</span>
                          </button>
                        )}

                        {['PENDING', 'UNDER_REVIEW'].includes(c.verificationStatus) && (
                          <>
                            <button
                              onClick={() => handleOpenActionModal(c, 'VERIFY')}
                              className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                            >
                              <ShieldCheck className="w-3.5 h-3.5" />
                              <span>Xác minh</span>
                            </button>

                            <button
                              onClick={() => handleOpenActionModal(c, 'REQUEST_CHANGES')}
                              className="px-2.5 py-1.5 rounded-xl border border-purple-300 dark:border-purple-800 text-purple-600 dark:text-purple-400 hover:bg-purple-50 dark:hover:bg-purple-950/40 font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                            >
                              <FileEdit className="w-3.5 h-3.5" />
                              <span>Yêu cầu sửa</span>
                            </button>

                            <button
                              onClick={() => handleOpenActionModal(c, 'REJECT')}
                              className="px-2.5 py-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 dark:text-rose-400 font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Từ chối</span>
                            </button>
                          </>
                        )}

                        {c.verificationStatus === 'VERIFIED' && (
                          <button
                            onClick={() => handleOpenActionModal(c, 'SUSPEND')}
                            className="px-2.5 py-1.5 rounded-xl border border-amber-300 dark:border-amber-800 text-amber-600 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/40 font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                          >
                            <Ban className="w-3.5 h-3.5" />
                            <span>Đình chỉ</span>
                          </button>
                        )}

                        {c.verificationStatus === 'SUSPENDED' && (
                          <button
                            onClick={() => handleOpenActionModal(c, 'RESTORE')}
                            className="px-2.5 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] transition flex items-center gap-1 cursor-pointer"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>Khôi phục</span>
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Trang {currentPage + 1} / {totalPages} (Tổng {totalElements} doanh nghiệp)
                </span>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setCurrentPage((p) => Math.max(0, p - 1))}
                    disabled={currentPage === 0}
                    className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>

                  <button
                    onClick={() => setCurrentPage((p) => Math.min(totalPages - 1, p + 1))}
                    disabled={currentPage >= totalPages - 1}
                    className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 disabled:opacity-40"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Action Confirmation Modal */}
        <AnimatedModalShell
          isOpen={Boolean(selectedCompany && actionType)}
          titleId="company-action-title"
          onRequestClose={() => {
            if (!submittingAction) {
              setSelectedCompany(null);
              setActionType(null);
            }
          }}
          panelClassName="w-full max-w-md max-h-[90dvh] overflow-y-auto rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 sm:p-6 shadow-xl space-y-4"
        >
          {selectedCompany && actionType && (
            <>
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-[var(--primary)]">
                  <ShieldCheck className="w-6 h-6" />
                </div>

                <div>
                  <h3
                    id="company-action-title"
                    className="text-base font-bold text-[var(--heading)]"
                  >
                    {actionLabels[actionType][vi ? 0 : 1]}
                  </h3>

                  <p className="text-xs text-slate-500">
                    {vi ? 'Doanh nghiệp' : 'Company'} ·{' '}
                    <span className="font-semibold text-slate-800 dark:text-slate-200">
                      {selectedCompany.name}
                    </span>
                  </p>
                </div>
              </div>

              <div>
                <label
                  htmlFor="company-action-reason"
                  className="mb-1 block text-sm font-semibold text-[var(--heading)]"
                >
                  {vi
                    ? 'Lý do hoặc ghi chú thẩm định'
                    : 'Reason or review note'}{' '}
                  {['REQUEST_CHANGES', 'REJECT', 'SUSPEND'].includes(actionType) && (
                    <span className="text-rose-500">*</span>
                  )}
                </label>

                <textarea
                  id="company-action-reason"
                  data-autofocus="true"
                  aria-required={['REQUEST_CHANGES', 'REJECT', 'SUSPEND'].includes(actionType)}
                  aria-invalid={feedback?.type === 'error' && !actionNotes.trim()}
                  rows={3}
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  placeholder={
                    ['REQUEST_CHANGES', 'REJECT', 'SUSPEND'].includes(actionType)
                      ? (vi ? 'Nhập lý do' : 'Enter the reason')
                      : (vi ? 'Ghi chú tùy chọn' : 'Optional note')
                  }
                  className="w-full rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-2.5 text-sm text-[var(--heading)] focus-visible:outline-2 focus-visible:outline-[var(--primary)] aria-invalid:border-[var(--danger)]"
                />
              </div>

              {feedback?.type === 'error' && (
                <p role="alert" className="text-sm text-[var(--danger)]">
                  {feedback.text}
                </p>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-2">
                <button
                  onClick={() => {
                    setSelectedCompany(null);
                    setActionType(null);
                  }}
                  disabled={submittingAction}
                  className="px-3 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800 transition"
                >
                  {vi ? 'Hủy' : 'Cancel'}
                </button>

                <button
                  onClick={handleExecuteAction}
                  disabled={submittingAction}
                  className="px-4 py-2 rounded-xl bg-[var(--primary)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] text-white text-xs font-bold transition flex items-center gap-1.5"
                >
                  {submittingAction && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  )}
                  {vi ? 'Xác nhận' : 'Confirm'}
                </button>
              </div>
            </>
          )}
        </AnimatedModalShell>

      </main>
    </div>
  );
}