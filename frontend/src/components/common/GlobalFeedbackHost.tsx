'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { mountFeedbackHost, consumeLoginSuccess, type Confirmation, type FeedbackMessage } from '@/lib/globalFeedback';
import { ConfirmActionDialog } from './ConfirmActionDialog';
import { AnimatedStatusIcon } from './AnimatedStatusIcon';

type Toast = FeedbackMessage & { id: number };
type Pending = { options: Confirmation; resolve: (yes: boolean) => void };

export function GlobalFeedbackHost() {
  const { locale } = useLanguage();
  const { user } = useAuth();
  const pathname = usePathname();
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [dialog, setDialog] = useState<Confirmation | null>(null);
  const pending = useRef<Pending | null>(null);
  const sequence = useRef(0);
  const identity = useRef(user?.id);
  const route = useRef(pathname);
  const finish = useCallback((yes: boolean) => {
    const item = pending.current;
    pending.current = null;
    setDialog(null);
    item?.resolve(yes);
  }, []);
  const notify = useCallback((message: FeedbackMessage) => {
    const id = ++sequence.current;
    setToasts(old => [...old.filter(t => t.message !== message.message), { ...message, id }].slice(-4));
  }, []);
  useEffect(() => {
    const unmount = mountFeedbackHost({
      notify,
      confirm: options => new Promise<boolean>(resolve => {
        if (pending.current) { resolve(false); return; }
        pending.current = { options, resolve };
        setDialog(options);
      }),
    });
    return () => { unmount(); pending.current?.resolve(false); pending.current = null; };
  }, [notify]);
  useEffect(() => {
    if (identity.current !== user?.id || route.current !== pathname) {
      if (identity.current !== user?.id) setToasts([]);
      identity.current = user?.id;
      route.current = pathname;
      finish(false);
    }
    if (user && consumeLoginSuccess()) notify({ kind: 'success', message: locale === 'vi' ? 'Đăng nhập thành công!' : 'Signed in successfully!' });
  }, [user, pathname, locale, finish, notify]);
  const dismiss = useCallback((id: number) => setToasts(old => old.filter(t => t.id !== id)), []);

  return <>
    {toasts.length > 0 && createPortal(<div className="midcv-toast-stack" aria-label={locale === 'vi' ? 'Thông báo' : 'Notifications'}>
      {toasts.map(toast => <ToastCard key={toast.id} toast={toast} dismiss={dismiss} vi={locale === 'vi'} />)}
    </div>, document.body)}
    <ConfirmActionDialog isOpen={dialog !== null} title={dialog?.title ?? ''} description={dialog?.description}
      variant={dialog?.variant} confirmLabel={dialog?.confirmLabel ?? (locale === 'vi' ? 'Xác nhận' : 'Confirm')}
      cancelLabel={dialog?.cancelLabel ?? (locale === 'vi' ? 'Hủy bỏ' : 'Cancel')}
      onConfirm={() => finish(true)} onCancel={() => finish(false)} />
  </>;
}

function ToastCard({ toast, dismiss, vi }: { toast: Toast; dismiss: (id: number) => void; vi: boolean }) {
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (paused || toast.kind === 'error') return;
    const timer = window.setTimeout(() => dismiss(toast.id), 5000);
    return () => window.clearTimeout(timer);
  }, [paused, dismiss, toast.id, toast.kind]);
  return <div className="midcv-toast" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
    onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
    <AnimatedStatusIcon kind={toast.kind} />
    <div className="min-w-0 flex-1 break-words text-sm font-semibold" role={toast.kind === 'error' ? 'alert' : 'status'}>{toast.message}</div>
    <button type="button" onClick={() => dismiss(toast.id)} aria-label={vi ? 'Đóng thông báo' : 'Dismiss notification'} className="midcv-toast-close">×</button>
  </div>;
}
