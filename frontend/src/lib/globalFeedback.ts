export type FeedbackKind = 'success' | 'error' | 'info' | 'warning';
export type FeedbackMessage = { kind: FeedbackKind; message: string };
export type Confirmation = {
  title: string; description?: string; confirmLabel?: string; cancelLabel?: string;
  variant?: 'info' | 'warning' | 'danger';
};
type Host = {
  notify: (message: FeedbackMessage) => void;
  confirm: (options: Confirmation) => Promise<boolean>;
};
let host: Host | null = null;

export function mountFeedbackHost(next: Host) {
  host = next;
  return () => { if (host === next) host = null; };
}

export function notifySuccess(message: string) { host?.notify({ kind: 'success', message }); }
export function notifyError(message: string) { host?.notify({ kind: 'error', message }); }
export function notifyInfo(message: string) { host?.notify({ kind: 'info', message }); }
export function notifyWarning(message: string) { host?.notify({ kind: 'warning', message }); }

// No host / an overlapping confirmation must never authorize a mutation.
export function requestConfirmation(options: Confirmation | string): Promise<boolean> {
  return host?.confirm(typeof options === 'string' ? { title: options } : options) ?? Promise.resolve(false);
}
export function confirmChange(title: string, description?: string) {
  return requestConfirmation({ title, description, variant: 'info' });
}

// Only a fixed, non-sensitive marker survives the existing login redirect.
const loginMarker = 'midcv-login-toast';
export function rememberLoginSuccess() {
  try { sessionStorage.setItem(loginMarker, String(Date.now())); } catch { /* Optional feedback only. */ }
}
export function consumeLoginSuccess() {
  try {
    const value = sessionStorage.getItem(loginMarker);
    sessionStorage.removeItem(loginMarker);
    const age = Date.now() - Number(value);
    return !!value && age >= 0 && age < 30000;
  } catch { return false; }
}
