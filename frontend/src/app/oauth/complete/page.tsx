'use client';

import { FormEvent, Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { BASE_URL } from '@/lib/api';
import { useLanguage } from '@/context/LanguageContext';
import { destinationForRole } from '@/lib/navigationIntent';

function OAuthCompletionContent() {
  const params = useSearchParams();
  const { locale } = useLanguage();
  const vi = locale === 'vi';
  const [ticket] = useState(() => params.get('ticket') || '');
  const [requestedNext] = useState(() => params.get('next') || '/candidate');
  const [role, setRole] = useState(() => params.get('next')?.startsWith('/recruiter') ? 'HR' : 'CANDIDATE');
  const [email, setEmail] = useState('');
  const [fullName, setFullName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [verified, setVerified] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    window.history.replaceState(null, '', '/oauth/complete');
    if (!ticket) return;
    void fetch(`${BASE_URL}/api/v1/auth/oauth/registration-profile`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ticket }), cache: 'no-store',
    }).then(async response => {
      const body = await response.json();
      if (!response.ok) throw new Error(body.message);
      if (active) { setEmail(body.data.email); setFullName(body.data.fullName); setVerified(body.data.emailVerified === true); setReady(true); }
    }).catch(e => { if (active) setError(e instanceof Error ? e.message : 'Unable to load registration.'); });
    return () => { active = false; };
  }, [ticket]);
  const submit = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const response = await fetch(`${BASE_URL}/api/v1/auth/oauth/complete`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ticket, email, fullName, role, companyName }), cache: 'no-store',
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.message || 'Could not complete registration.');
      if (body.data.status === 'READY') {
        const next = destinationForRole(role === 'HR' ? 'RECRUITER' : 'CANDIDATE', requestedNext);
        window.location.replace(`/oauth/callback?ticket=${encodeURIComponent(body.data.ticket)}&next=${encodeURIComponent(next)}`);
        return;
      }
      setMessage(vi ? `Hãy xác minh email tại ${body.data.email}, sau đó đăng nhập lại bằng nhà cung cấp.` : `Verify ${body.data.email}, then sign in with the same provider.`);
    } catch (e: unknown) { setError(e instanceof Error ? e.message : 'Could not complete registration.'); }
    finally { setBusy(false); }
  };
  const inputClass = 'mt-1 block w-full rounded-xl border border-slate-300 bg-transparent px-3 py-2.5 dark:border-slate-700';
  return <main className="flex min-h-screen items-center justify-center bg-slate-50 p-5 dark:bg-slate-950">
    <section className="w-full max-w-lg rounded-xl border bg-white p-6 shadow-sm dark:bg-slate-900">
      <h1 className="text-xl font-semibold">{vi ? 'Hoàn tất đăng ký tài khoản' : 'Complete social registration'}</h1>
      <p className="mt-2 text-sm">{vi ? 'Tên và email được lấy từ hồ sơ nhà cung cấp. Kiểm tra thông tin và chọn vai trò; thông tin doanh nghiệp cần tự bổ sung.' : 'Name and email come from your provider profile. Review them and choose your role; supply company details yourself.'}</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        <label className="block">{vi ? 'Vai trò' : 'Role'}<select aria-label={vi ? 'Vai trò' : 'Role'} className={inputClass} value={role} onChange={e => setRole(e.target.value)} disabled={busy || !!message}>
          <option value="CANDIDATE">{vi ? 'Ứng viên' : 'Candidate'}</option><option value="HR">{vi ? 'Nhà tuyển dụng' : 'Recruiter'}</option>
        </select></label>
        <label className="block">Email<input aria-label="Email" type="email" autoComplete="email" required maxLength={255} readOnly={verified} value={email} onChange={e => setEmail(e.target.value)} className={inputClass} /></label>
        {!verified && <p className="text-sm">{vi ? 'Email này sẽ cần xác minh qua thư MidCV.' : 'This email will require MidCV email verification.'}</p>}
        <label className="block">{vi ? 'Họ và tên' : 'Full name'}<input aria-label={vi ? 'Họ và tên' : 'Full name'} autoComplete="name" required maxLength={255} value={fullName} onChange={e => setFullName(e.target.value)} className={inputClass} /></label>
        {role === 'HR' && <label className="block">{vi ? 'Tên doanh nghiệp' : 'Company name'}<input aria-label={vi ? 'Tên doanh nghiệp' : 'Company name'} autoComplete="organization" required maxLength={255} value={companyName} onChange={e => setCompanyName(e.target.value)} className={inputClass} /><span className="text-sm">{vi ? 'Doanh nghiệp cần được xác minh trước khi đăng tin.' : 'Company verification is required before publishing jobs.'}</span></label>}
        <button disabled={!ready || busy || !!message} className="w-full rounded-xl bg-blue-700 px-4 py-2.5 font-semibold text-white disabled:opacity-50">{busy ? (vi ? 'Đang xử lý…' : 'Processing…') : (vi ? 'Hoàn tất đăng ký' : 'Complete registration')}</button>
      </form>
      {(error || !ticket) && <p role="alert" className="mt-4 text-red-700">{error || (vi ? 'Yêu cầu đã hết hạn. Hãy đăng nhập lại.' : 'Request expired. Start sign-in again.')}</p>}
      {message && <p role="status" className="mt-4 text-emerald-700">{message}</p>}
      <a href="/login" className="mt-5 inline-block text-blue-700 underline">{vi ? 'Quay lại đăng nhập' : 'Back to sign in'}</a>
    </section>
  </main>;
}
export default function OAuthCompletionPage() {
  return <Suspense fallback={<main>Loading…</main>}><OAuthCompletionContent /></Suspense>;
}
