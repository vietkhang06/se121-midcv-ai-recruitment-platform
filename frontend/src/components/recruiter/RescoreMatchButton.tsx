'use client';

import { requestConfirmation, notifySuccess } from '@/lib/globalFeedback';

import { useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { ApiError, queueMatchingRescore } from '@/lib/api';

type Props = {
  jobId: string;
  applicationId?: string;
  disabled?: boolean;
  settled?: boolean;
  onQueued: (count: number) => void;
};

export function RescoreMatchButton({ jobId, applicationId, disabled, settled, onQueued }: Props) {
  const { locale } = useLanguage();
  const vi = locale === 'vi';
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  async function requestRescore() {
    if (pending.current || disabled) return;
    if (!await requestConfirmation(applicationId ? (vi ? 'Chấm lại hồ sơ này?' : 'Rescore this application?') : vi
      ? 'Chấm lại mọi hồ sơ đủ điều kiện của tin này, kể cả hồ sơ ngoài bộ lọc?'
      : 'Rescore every eligible application for this job, including those outside the current filters?')) return;
    pending.current = true;
    setBusy(true);
    setFeedback(null);
    try {
      const count = await queueMatchingRescore(jobId, applicationId);
      setFeedback({ message: count > 0
        ? (vi ? `Đã xếp hàng chấm lại ${count} hồ sơ.` : `Queued for rescoring: ${count}.`)
        : (vi ? 'Không có hồ sơ mới được xếp hàng. Hồ sơ có thể đang xử lý hoặc chưa đủ điều kiện.'
          : 'No new work was queued. Applications may already be processing or may not be eligible.') });
      if (count > 0) notifySuccess(vi ? `Đã xếp hàng chấm lại ${count} hồ sơ.` : `Queued for rescoring: ${count}.`);
      onQueued(count);
    } catch (error) {
      const forbidden = error instanceof ApiError && error.status === 403;
      setFeedback({
        error: true,
        message: forbidden
          ? (vi ? 'Bạn chưa có quyền chấm lại hồ sơ này.' : 'You do not have permission to rescore.')
          : (vi ? 'Chưa xác nhận được yêu cầu chấm lại. Hãy tải lại báo cáo và thử lại.'
            : 'The rescore request could not be confirmed. Refresh the report and try again.'),
      });
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }

  return (
    <div className="space-y-1.5 print:hidden">
      <button type="button" onClick={requestRescore} disabled={busy || disabled}
        className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-[var(--border)] px-3 text-sm font-semibold text-[var(--heading)] hover:bg-[var(--surface-raised)] disabled:opacity-50">
        <RefreshCw aria-hidden="true" className={`size-4 ${busy ? 'animate-spin motion-reduce:animate-none' : ''}`} />
        {busy ? (vi ? 'Đang gửi yêu cầu…' : 'Sending request…')
          : applicationId ? (vi ? 'Chấm lại hồ sơ này' : 'Rescore this application')
          : (vi ? 'Chấm lại tất cả' : 'Rescore all applications')}
      </button>
      {feedback && !(settled && !feedback.error) && (
        <p role={feedback.error ? 'alert' : 'status'} className="max-w-72 text-xs text-[var(--text-secondary)]">
          {feedback.message}
        </p>
      )}
    </div>
  );
}
