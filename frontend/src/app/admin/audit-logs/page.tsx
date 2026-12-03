'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import {
  FileText,
  ArrowLeft,
  Loader2,
  RefreshCw,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Shield,
  Clock,
  X
} from 'lucide-react';
import { adminApi } from '@/lib/api';
import { AdminAuditLogDto } from '@/types';
import { statusLabel } from '@/lib/statusLabels';
import { AnimatedModalShell } from '@/components/motion/AnimatedModalShell';

function getErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AdminAuditLogDto[]>([]);
  const [totalPages, setTotalPages] = useState(0);
  const [totalElements, setTotalElements] = useState(0);
  const [currentPage, setCurrentPage] = useState(0);
  const [targetTypeFilter, setTargetTypeFilter] = useState<string>('ALL');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedLog, setSelectedLog] = useState<AdminAuditLogDto | null>(null);
  const requestId = useRef(0);

  const getLogs = useCallback(() => adminApi.getAuditLogs({
    targetType: targetTypeFilter === 'ALL' ? undefined : targetTypeFilter,
    page: currentPage,
    size: 15
  }), [currentPage, targetTypeFilter]);

  const fetchLogs = useCallback(async () => {
    const activeRequestId = ++requestId.current;
    setLoading(true);
    setError(null);
    try {
      const res = await getLogs();
      if (activeRequestId !== requestId.current) return;
      setLogs(res.content || []);
      setTotalPages(res.totalPages || 0);
      setTotalElements(res.totalElements || 0);
    } catch (error: unknown) {
      if (activeRequestId === requestId.current) {
        setError(getErrorMessage(error, 'Không thể tải nhật ký quản trị.'));
      }
    } finally {
      if (activeRequestId === requestId.current) {
        setLoading(false);
      }
    }
  }, [getLogs]);

  useEffect(() => {
    const activeRequestId = ++requestId.current;
    void getLogs()
      .then((res) => {
        if (activeRequestId !== requestId.current) return;
        setLogs(res.content || []);
        setTotalPages(res.totalPages || 0);
        setTotalElements(res.totalElements || 0);
      })
      .catch((error: unknown) => {
        if (activeRequestId === requestId.current) {
          setError(getErrorMessage(error, 'Không thể tải nhật ký quản trị.'));
        }
      })
      .finally(() => {
        if (activeRequestId === requestId.current) {
          setLoading(false);
        }
      });
    return () => {
      if (activeRequestId === requestId.current) {
        requestId.current += 1;
      }
    };
  }, [getLogs]);

  return (
    <div className="min-h-screen bg-[var(--surface)] dark:bg-[var(--surface)] text-slate-800 dark:text-slate-100 transition-colors">
      <main className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-6">

        {/* Breadcrumb */}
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
                <FileText className="w-6 h-6" />
              </div>
              <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                Nhật Ký Quản Trị Hệ Thống (Audit Logs)
              </h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1.5 leading-relaxed">
              Lưu vết bất biến toàn bộ hành vi thẩm định, thay đổi trạng thái và can thiệp bảo mật của Quản trị viên.
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs font-semibold px-3 py-1.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-900/50 shrink-0">
            <Shield className="w-4 h-4 text-rose-500" />
            <span>Bất biến & Chỉ đọc</span>
          </div>
        </div>

        {/* Filters */}
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-slate-500">Đối tượng tác động:</span>
            {(['ALL', 'COMPANY', 'USER', 'JOB', 'REPORT', 'TAXONOMY'] as const).map((t) => (
              <button
                key={t}
                onClick={() => {
                  if (targetTypeFilter !== t || currentPage !== 0) {
                    setLoading(true);
                    setError(null);
                  }
                  setTargetTypeFilter(t);
                  setCurrentPage(0);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition cursor-pointer ${
                  targetTypeFilter === t
                    ? 'bg-[var(--primary)] text-white shadow-xs'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                }`}
              >
                {t === 'ALL' ? 'Tất cả' : t}
              </button>
            ))}
          </div>

          <button
            onClick={fetchLogs}
            className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-slate-800 flex items-center gap-1.5 transition"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Làm mới
          </button>
        </div>

        {/* Loading */}
        {loading && (
          <div className="flex flex-col items-center justify-center p-12 bg-white dark:bg-[var(--surface)] rounded-xl border border-slate-200 dark:border-slate-800">
            <Loader2 className="w-8 h-8 text-[var(--primary)] animate-spin mb-3" />
            <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Đang tải nhật ký quản trị...</p>
          </div>
        )}

        {/* Error */}
        {!loading && error && (
          <div className="p-8 rounded-xl bg-white dark:bg-[var(--surface)] border border-rose-200 dark:border-rose-900/50 text-center space-y-4">
            <AlertTriangle className="w-10 h-10 text-rose-500 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Lỗi tải dữ liệu</h3>
            <p className="text-xs text-rose-600 dark:text-rose-400 max-w-md mx-auto">{error}</p>
            <button
              onClick={fetchLogs}
              className="px-4 py-2 rounded-xl bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold inline-flex items-center gap-1.5 transition"
            >
              <RefreshCw className="w-3.5 h-3.5" /> Thử lại
            </button>
          </div>
        )}

        {/* Empty */}
        {!loading && !error && logs.length === 0 && (
          <div className="p-12 rounded-xl bg-white dark:bg-[var(--surface)] border border-slate-200 dark:border-slate-800 text-center space-y-3">
            <FileText className="w-10 h-10 text-slate-400 mx-auto" />
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">Không có bản ghi nhật ký</h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
              Chưa có thao tác quản trị nào được ghi lại đối với bộ lọc này.
            </p>
          </div>
        )}

        {/* Log Table */}
        {!loading && !error && logs.length > 0 && (
          <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-[var(--surface)] shadow-xs">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 dark:bg-[var(--surface)] text-slate-500 dark:text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-800 uppercase tracking-wider">
                <tr>
                  <th className="py-3.5 px-4">Thời Gian</th>
                  <th className="py-3.5 px-4">Người Thực Hiện</th>
                  <th className="py-3.5 px-4">Hành Động</th>
                  <th className="py-3.5 px-4">Mục Tiêu</th>
                  <th className="py-3.5 px-4">Lý Do / Ghi Chú</th>
                  <th className="py-3.5 px-4 text-right">Chi Tiết</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-slate-50/60 dark:hover:bg-slate-800/40 transition">
                    <td className="py-4 px-4 font-sans text-slate-500 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <Clock className="w-3.5 h-3.5 text-slate-400" />
                        <span>{new Date(l.createdAt).toLocaleString('vi-VN')}</span>
                      </div>
                    </td>
                    <td className="py-4 px-4 font-sans font-medium text-slate-900 dark:text-white">
                      {l.adminEmail || l.adminId}
                    </td>
                    <td className="py-4 px-4">
                      <span title={l.action} className="px-2 py-0.5 rounded-xl text-[10px] font-bold bg-[var(--primary-light)] text-[var(--primary)] border border-[var(--border)]">
                        {statusLabel(l.action, 'vi') !== 'Chưa xác định' ? statusLabel(l.action, 'vi') : l.action}
                      </span>
                    </td>
                    <td className="py-4 px-4 font-sans text-slate-600 dark:text-slate-300">
                      <span title={l.targetType} className="font-semibold text-slate-800 dark:text-slate-200 mr-1.5">
                        {statusLabel(l.targetType, 'vi') !== 'Chưa xác định' ? statusLabel(l.targetType, 'vi') : l.targetType}:
                      </span>
                      <span className="text-[11px] text-slate-400" title={l.targetId}>{l.targetId ? `${l.targetId.slice(0, 8)}…` : '—'}</span>
                    </td>
                    <td className="py-4 px-4 max-w-xs truncate text-slate-600 dark:text-slate-300">
                      {l.reason || '—'}
                    </td>
                    <td className="py-4 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(l)}
                        className="text-xs font-semibold text-[var(--primary)] hover:underline"
                      >
                        Xem chi tiết
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="p-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between">
                <span className="text-xs text-slate-500">
                  Trang {currentPage + 1} / {totalPages} (Tổng {totalElements} bản ghi)
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => {
                      const nextPage = Math.max(0, currentPage - 1);
                      if (nextPage !== currentPage) {
                        setLoading(true);
                        setError(null);
                        setCurrentPage(nextPage);
                      }
                    }}
                    disabled={currentPage === 0}
                    className="p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 text-slate-600 disabled:opacity-40"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => {
                      const nextPage = Math.min(totalPages - 1, currentPage + 1);
                      if (nextPage !== currentPage) {
                        setLoading(true);
                        setError(null);
                        setCurrentPage(nextPage);
                      }
                    }}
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

        {/* Audit Log Detail Modal */}
        <AnimatedModalShell
          isOpen={Boolean(selectedLog)}
          onRequestClose={() => setSelectedLog(null)}
          titleId="audit-log-detail-title"
          panelClassName="w-full max-w-lg max-h-[calc(100dvh-2rem)] flex flex-col overflow-hidden rounded-2xl bg-[var(--surface)] border border-[var(--border)] shadow-xl"
        >
          {selectedLog && (
            <>
              <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[var(--border-soft)] px-6 py-4">
                <h3 id="audit-log-detail-title" className="text-base font-bold text-[var(--heading)]">
                  Chi tiết nhật ký thao tác
                </h3>
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  aria-label="Đóng hộp thoại"
                  className="rounded-lg p-1.5 text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--heading)]"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 py-4 space-y-3 text-xs">
                <dl className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                  <div>
                    <dt className="font-semibold text-[var(--text-secondary)]">Thời gian</dt>
                    <dd className="mt-0.5 text-[var(--heading)]">{new Date(selectedLog.createdAt).toLocaleString('vi-VN')}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[var(--text-secondary)]">Người thực hiện</dt>
                    <dd className="mt-0.5 break-all text-[var(--heading)]">{selectedLog.adminEmail || selectedLog.adminId}</dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[var(--text-secondary)]">Hành động</dt>
                    <dd className="mt-0.5 text-[var(--heading)]">
                      {statusLabel(selectedLog.action, 'vi') !== 'Chưa xác định' ? statusLabel(selectedLog.action, 'vi') : selectedLog.action}{' '}
                      <span className="font-mono text-[11px] text-[var(--text-secondary)]">({selectedLog.action})</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="font-semibold text-[var(--text-secondary)]">Đối tượng</dt>
                    <dd className="mt-0.5 break-all text-[var(--heading)]">
                      {statusLabel(selectedLog.targetType, 'vi') !== 'Chưa xác định' ? statusLabel(selectedLog.targetType, 'vi') : selectedLog.targetType} ·{' '}
                      <span className="font-mono text-[11px]">{selectedLog.targetId}</span>
                    </dd>
                  </div>
                </dl>
                <div>
                  <dt className="font-semibold text-[var(--text-secondary)]">Lý do / ghi chú đầy đủ</dt>
                  <dd className="mt-1 whitespace-pre-wrap break-words rounded-lg border border-[var(--border-soft)] bg-[var(--surface-secondary)] p-3 text-[var(--heading)]">
                    {selectedLog.reason || '—'}
                  </dd>
                </div>
              </div>
              <div className="shrink-0 flex justify-end border-t border-[var(--border-soft)] px-6 py-3.5">
                <button
                  type="button"
                  onClick={() => setSelectedLog(null)}
                  className="min-h-10 rounded-lg border border-[var(--border)] px-4 py-2 text-xs font-semibold text-[var(--heading)] hover:bg-[var(--surface-secondary)]"
                >
                  Đóng
                </button>
              </div>
            </>
          )}
        </AnimatedModalShell>
      </main>
    </div>
  );
}
