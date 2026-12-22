'use client';

import { confirmChange, requestConfirmation, notifySuccess } from '@/lib/globalFeedback';

import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowLeft, Plus, Save, Trash2, Download, GripVertical } from 'lucide-react';
import { jobReturnPath, resumeAfterCv, cvLibraryPath, rememberCvChoice } from '@/lib/navigationIntent';
import { CV, CVQuota, CreateCVRequest } from '@/types';
import { confirmCandidateCV, getAuthUser, fetchCVDraft, fetchCandidateCVs, fetchCandidateProfile, fetchCVQuota, saveCandidateCV, updateCVDraft } from '@/lib/api';
import { SkillAutocomplete } from '@/components/common/SkillAutocomplete';
import { useLanguage } from '@/context/LanguageContext';
import { useAuth } from '@/context/AuthContext';
import { asText, buildCVBuilderPayload, CVBuilderDraft as Draft, emptyCVBuilderDraft, mapCVBuilderDraft, readCVBuilderTemplate } from '@/lib/cvBuilderDraft';

const inputClass = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none focus:ring-2 focus:ring-blue-600/20 dark:border-slate-700 dark:bg-slate-900 dark:text-white';
const labelClass = 'mb-1.5 block text-sm font-medium text-slate-700 dark:text-slate-200';

export default function CVBuilderPage() {
  return <Suspense fallback={<p role="status">Loading CV editor…</p>}><CVBuilderRoute /></Suspense>;
}

function CVBuilderRoute() {
  const searchParams = useSearchParams();
  const { user } = useAuth();
  const editId = searchParams.get('edit');
  return <CVBuilderContent key={JSON.stringify([user?.id, editId])} editId={editId} requestedReturnTo={searchParams.get('returnTo')} />;
}

function CVBuilderContent({ editId, requestedReturnTo }: { editId: string | null; requestedReturnTo: string | null }) {
  const { locale } = useLanguage();
  const router = useRouter();
  const jobReturn = jobReturnPath(requestedReturnTo);
  const returnTo = resumeAfterCv(jobReturn) ?? '/candidate/cvs';
  const vi = locale === 'vi';
  const [title, setTitle] = useState(vi ? 'Hồ sơ chuyên môn' : 'Professional CV');
  const [draft, setDraft] = useState<Draft>(emptyCVBuilderDraft);
  const [cv, setCv] = useState<CV | null>(null);
  const [quota, setQuota] = useState<CVQuota | null>(null);
  const [quotaLoaded, setQuotaLoaded] = useState(false);
  const [template, setTemplate] = useState<'simple' | 'editorial'>('simple');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const editRevision = useRef(0);
  const [editorWidth, setEditorWidth] = useState(50);
  const editorLayoutRef = useRef<HTMLDivElement>(null);
  const setEditorWidthFromPointer = (clientX: number) => {
    const bounds = editorLayoutRef.current?.getBoundingClientRect();
    if (!bounds || bounds.width <= 0) return;
    const next = Math.round(((clientX - bounds.left) / bounds.width) * 100);
    setEditorWidth(Math.max(35, Math.min(65, next)));
  };

  const patchDraft = useCallback((key: keyof Draft, value: Draft[keyof Draft]) => { editRevision.current += 1; setDraft((current) => ({ ...current, [key]: value })); setDirty(true); setNotice(''); }, []);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      try {
        if (!editId) {
          const currentQuota = await fetchCVQuota();
          if (!active) return;
          setQuota(currentQuota);
          setQuotaLoaded(true);
          if (!currentQuota.canUpload) {
            setError('Bạn đã đạt hạn mức tạo CV. / CV creation limit reached.');
            return;
          }
        } else {
          setQuotaLoaded(true);
        }
        if (editId) {
          const cvs = await fetchCandidateCVs();
          const selected = cvs.find((item) => item.id === editId);
          if (!selected) throw new Error('CV not found or access is denied. / Không tìm thấy hồ sơ hoặc bạn không có quyền truy cập.');
          const data = await fetchCVDraft(editId);
          if (!active) return;
          setCv(selected); setTitle(data.title || selected.title); setDraft(mapCVBuilderDraft(data)); setTemplate(readCVBuilderTemplate(data));
        } else {
          const profile = await fetchCandidateProfile().catch(() => null);
          if (!active) return;
          setDraft((value) => ({ ...value, fullName: profile?.fullName || '', email: profile?.email || '', phone: profile?.phone || '', headline: profile?.headline || '', location: profile?.location || '', summary: profile?.bio || '', github: profile?.githubUrl || '', portfolio: profile?.portfolioUrl || '', skills: profile?.skills || [] }));
        }
      } catch (error: unknown) { if (active) { setQuotaLoaded(true); setError(error instanceof Error ? error.message : 'Could not load the CV. / Không tải được hồ sơ.'); } }
      finally { if (active) setLoading(false); }
    };
    void load(); return () => { active = false; };
  }, [editId]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const saveDraft = async () => {
    if (saving || loading || !await confirmChange(vi ? 'Lưu bản nháp CV?' : 'Save CV draft?')) return;
    const savedRevision = editRevision.current;
    setSaving(true); setError(''); setNotice('');
    try {
      if (draft.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(draft.email)) throw new Error(vi ? 'Email chưa đúng định dạng.' : 'Enter a valid email address.');
      for (const [label, value] of [[vi ? 'GitHub' : 'GitHub', draft.github], ['LinkedIn', draft.linkedin], [vi ? 'Trang cá nhân' : 'Portfolio', draft.portfolio]] as const) {
        if (value) { const url = new URL(value); if (!['http:', 'https:'].includes(url.protocol)) throw new Error(`${label}: ${vi ? 'chỉ chấp nhận liên kết HTTP hoặc HTTPS.' : 'only HTTP or HTTPS links are supported.'}`); }
      }
      let target = cv;
      if (!target) {
        const currentQuota = await fetchCVQuota();
        setQuota(currentQuota);
        setQuotaLoaded(true);
        if (!currentQuota.canUpload) throw new Error(vi ? 'Bạn đã đạt hạn mức tạo CV. Hãy xóa một CV cũ hoặc nâng cấp gói để tiếp tục.' : 'You have reached your CV creation limit. Delete an existing CV or upgrade your plan to continue.');
        const createRequest: CreateCVRequest = { title, creationPath: 'BUILDER', targetIndustry: 'Technology', isDefault: true };
        target = await saveCandidateCV(createRequest);
        setCv(target);
      }
      const payload = buildCVBuilderPayload(draft, title, template);
      await updateCVDraft(target.id, payload);
      if (editRevision.current === savedRevision) {
        setDirty(false);
        setNotice(vi ? 'Bản nháp đã được lưu.' : 'Draft saved.');
      notifySuccess(vi ? 'Bản nháp đã được lưu.' : 'Draft saved.');
      } else {
        setNotice(vi ? 'Đã lưu bản nháp trước đó; thay đổi mới vẫn chưa lưu.' : 'The earlier draft was saved; newer edits are still unsaved.');
      }
    } catch (error: unknown) { setError(error instanceof Error ? error.message : (vi ? 'Không lưu được. Các chỉnh sửa vẫn còn trên trang.' : 'Save failed. Your edits are still on this page.')); }
    finally { setSaving(false); }
  };

  const confirmDraft = async () => {
    if (confirming || saving || loading) return;
    if (!cv || dirty || !draft.fullName.trim()) { setError(vi ? 'Hãy lưu bản nháp và nhập họ tên trước khi xác nhận.' : 'Save the draft and enter a name before confirming.'); return; }
    if (!await requestConfirmation({ title: vi ? 'Xác nhận phiên bản CV này?' : 'Confirm this CV version?', variant: 'warning' })) return;
    setConfirming(true); setError('');
    try {
      const userId = getAuthUser()?.id;
      await confirmCandidateCV(cv.id);
      if (!userId || getAuthUser()?.id !== userId) return;
      notifySuccess(vi ? 'Đã xác nhận CV.' : 'CV confirmed.');
      rememberCvChoice(userId, jobReturn, cv.id);
      router.push(returnTo);
    }
    catch (error: unknown) { setError(error instanceof Error ? error.message : (vi ? 'Không thể xác nhận hồ sơ.' : 'Could not confirm the CV.')); setConfirming(false); }
  };

  const changeItem = (section: 'experience' | 'projects' | 'education' | 'certifications' | 'languages', index: number, key: string, value: string) => {
    const items = [...draft[section]]; items[index] = { ...items[index], [key]: value }; patchDraft(section, items);
  };
  const addItem = (section: 'experience' | 'projects' | 'education' | 'certifications' | 'languages') => patchDraft(section, [...draft[section], {}]);
  const removeItem = (section: 'experience' | 'projects' | 'education' | 'certifications' | 'languages', index: number) => patchDraft(section, draft[section].filter((_, i) => i !== index));
  const sectionLabels = { experience: vi ? 'Kinh nghiệm' : 'Experience', projects: vi ? 'Dự án' : 'Projects', education: vi ? 'Học vấn' : 'Education', certifications: vi ? 'Chứng chỉ' : 'Certifications', languages: vi ? 'Ngôn ngữ' : 'Languages' };
  const fields: Record<keyof typeof sectionLabels, [string, string][]> = {
    experience: [['company', vi ? 'Công ty' : 'Company'], ['title', vi ? 'Chức danh' : 'Job title'], ['dates', vi ? 'Thời gian' : 'Dates'], ['description', vi ? 'Mô tả và kết quả' : 'Description and outcomes']],
    projects: [['name', vi ? 'Tên dự án' : 'Project name'], ['role', vi ? 'Vai trò' : 'Role'], ['dates', vi ? 'Thời gian' : 'Dates'], ['description', vi ? 'Mô tả' : 'Description'], ['technologies', vi ? 'Công nghệ' : 'Technologies']],
    education: [['school', vi ? 'Trường' : 'School'], ['degree', vi ? 'Bằng cấp' : 'Degree'], ['field', vi ? 'Chuyên ngành' : 'Field of study'], ['dates', vi ? 'Thời gian' : 'Dates']],
    certifications: [['name', vi ? 'Tên chứng chỉ' : 'Certification'], ['issuer', vi ? 'Đơn vị cấp' : 'Issuer'], ['date', vi ? 'Ngày cấp' : 'Date']],
    languages: [['language', vi ? 'Ngôn ngữ' : 'Language'], ['proficiency', vi ? 'Trình độ' : 'Proficiency']],
  };
  const field = (key: keyof Draft, label: string, multiline = false, type = 'text') => <label className="block" key={key}><span className={labelClass}>{label}</span>{multiline ? <textarea className={inputClass} rows={4} value={draft[key] as string} onChange={(e) => patchDraft(key, e.target.value as never)} /> : <input className={inputClass} type={type} value={draft[key] as string} onChange={(e) => patchDraft(key, e.target.value as never)} />}</label>;

  if (!editId && quotaLoaded && quota?.canUpload !== true) return <main className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center"><div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-950 shadow-sm dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100"><h1 className="text-lg font-semibold">{quota ? (vi ? 'Đã đạt hạn mức tạo CV' : 'CV creation limit reached') : (vi ? 'Không kiểm tra được hạn mức CV' : 'Could not check CV quota')}</h1><p className="mt-2 text-sm">{quota ? (vi ? 'Bạn có thể tiếp tục khi còn hạn mức, hoặc xóa một CV hiện có để giải phóng lượt tạo.' : 'You can create a CV when you have an available slot, or delete an existing CV to free one.') : (vi ? 'Vui lòng quay lại thư viện CV và thử lại sau.' : 'Return to your CV library and try again later.')}</p></div><Link href={cvLibraryPath(jobReturn)} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600">{vi ? 'Về thư viện CV' : 'Back to CV library'}</Link></main>;

  return <main className="min-h-screen bg-[var(--background)] text-[var(--text-primary)]">
    <header data-retro-editor-toolbar="true" className="sticky top-0 z-20 border-b border-[var(--border)] bg-[var(--surface)]/95 px-4 py-3 backdrop-blur"><div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3"><div className="flex items-center gap-3"><Link aria-label={vi ? 'Quay lại danh sách hồ sơ' : 'Back to CV list'} onClick={async (event) => { if (!dirty) return; event.preventDefault(); if (await requestConfirmation(vi ? 'Bạn có thay đổi chưa lưu. Rời trang?' : 'You have unsaved edits. Leave this page?')) router.push(cvLibraryPath(jobReturn)); }} href={cvLibraryPath(jobReturn)} className="rounded-xl p-2 hover:bg-[var(--primary-light)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"><ArrowLeft size={18}/></Link><label className="flex items-center gap-2 text-sm"><span className="hidden sm:inline font-medium text-[var(--heading)]">{vi ? 'Tiêu đề hồ sơ' : 'CV title'}</span><input aria-label={vi ? 'Tiêu đề hồ sơ' : 'CV title'} className={`${inputClass} w-44 sm:w-64`} value={title} onChange={(e) => { editRevision.current += 1; setTitle(e.target.value); setDirty(true); }} /></label></div><div className="flex min-w-0 flex-wrap items-center gap-2"><label className="sr-only" htmlFor="cv-template">{vi ? 'Mẫu CV' : 'CV template'}</label><select id="cv-template" value={template} onChange={(e) => setTemplate(e.target.value as 'simple' | 'editorial')} className={`${inputClass} w-auto`}><option value="simple">{vi ? 'Một cột rõ ràng' : 'Simple single column'}</option><option value="editorial">{vi ? 'Tiêu đề nhấn mạnh' : 'Editorial heading'}</option></select><button type="button" onClick={() => window.print()} aria-label={vi ? 'In hoặc lưu CV thành PDF' : 'Print or save CV as PDF'} title={vi ? 'In hoặc lưu CV thành PDF' : 'Print or save CV as PDF'} className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium text-[var(--heading)] hover:bg-[var(--primary-light)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]"><Download size={16}/><span className="hidden sm:inline">PDF</span></button>{cv && <button type="button" onClick={confirmDraft} disabled={confirming || saving || loading || dirty || !draft.fullName.trim()} className="rounded-xl border border-[var(--success)] px-3 py-2 text-sm font-semibold text-[var(--success)] hover:bg-[var(--success-bg)] disabled:opacity-50">{confirming ? (vi ? 'Đang xác nhận…' : 'Confirming…') : (vi ? 'Xác nhận hồ sơ' : 'Confirm CV')}</button>}<button type="button" onClick={saveDraft} disabled={saving || loading || !title.trim() || (!editId && quotaLoaded && quota?.canUpload === false)} className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[var(--primary-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--primary)] disabled:cursor-not-allowed disabled:opacity-50"><Save size={15}/>{saving ? (vi ? 'Đang lưu…' : 'Saving…') : (vi ? 'Lưu' : 'Save')}</button></div></div></header>
    <div className="mx-auto max-w-[1600px] px-4 py-4">
      <div className="mb-4 hidden lg:flex items-center justify-between gap-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 shadow-xs">
        <label htmlFor="cv-editor-width-range" className="flex items-center gap-3 text-xs font-semibold text-[var(--heading)]">
          <span>{vi ? 'Độ rộng khung chỉnh sửa' : 'Editor width'}</span>
          <input
            id="cv-editor-width-range"
            aria-label={vi ? 'Độ rộng khung chỉnh sửa' : 'Editor width'}
            type="range"
            min={35}
            max={65}
            step={1}
            value={editorWidth}
            onChange={(e) => setEditorWidth(Number(e.target.value))}
            className="h-2 w-52 cursor-pointer appearance-none rounded-full bg-[var(--border)] accent-[var(--primary)]"
          />
          <span className="inline-flex min-w-12 items-center justify-center rounded-lg bg-[var(--primary-light)] px-2 py-0.5 text-xs font-bold tabular-nums text-[var(--primary-hover)] dark:text-blue-300">
            {editorWidth}%
          </span>
        </label>
        <span className="text-xs text-[var(--text-secondary)] tabular-nums">
          {vi ? `Khung xem trước: ${100 - editorWidth}%` : `Preview pane: ${100 - editorWidth}%`}
        </span>
      </div>
      <div
        ref={editorLayoutRef}
        id="cv-editor-layout"
        className="grid min-w-0 grid-cols-1 gap-6 lg:gap-2"
        style={{ '--editor-cols': `minmax(0, ${editorWidth}fr) 16px minmax(0, ${100 - editorWidth}fr)` } as React.CSSProperties}
      >
      <section className="space-y-6" aria-label={vi ? 'Chỉnh sửa hồ sơ' : 'CV editor'}>
        {loading && <p role="status" className="rounded-xl bg-blue-50 p-3 text-sm text-blue-800">{vi ? 'Đang tải bản nháp…' : 'Loading draft…'}</p>}
        {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-sm text-rose-800 dark:bg-rose-950/40 dark:text-rose-200">{error}</p>}{notice && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200">{notice}</p>}{dirty && !saving && <p role="status" className="text-xs font-medium text-amber-700 dark:text-amber-300">{vi ? 'Có thay đổi chưa lưu.' : 'Unsaved changes.'}</p>}
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"><h1 className="mb-4 text-lg font-semibold">{vi ? 'Thông tin cá nhân' : 'Personal information'}</h1><div className="grid gap-4 sm:grid-cols-2">{field('fullName', vi ? 'Họ và tên' : 'Full name')}{field('headline', vi ? 'Chức danh / tiêu đề' : 'Headline')}{field('email', 'Email', false, 'email')}{field('phone', vi ? 'Số điện thoại' : 'Phone', false, 'tel')}{field('location', vi ? 'Địa điểm' : 'Location')}{field('github', 'GitHub URL', false, 'url')}{field('linkedin', 'LinkedIn URL', false, 'url')}{field('portfolio', vi ? 'Trang cá nhân' : 'Portfolio URL', false, 'url')}</div><div className="mt-4">{field('summary', vi ? 'Tóm tắt nghề nghiệp' : 'Professional summary', true)}</div></section>
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"><h2 className="mb-3 text-lg font-semibold">{vi ? 'Kỹ năng' : 'Skills'}</h2><SkillAutocomplete skills={draft.skills} onSkillsChange={(value) => patchDraft('skills', value)} placeholder={vi ? 'Tìm và thêm kỹ năng…' : 'Find and add skills…'} /></section>
        {(Object.keys(sectionLabels) as Array<keyof typeof sectionLabels>).map((section) => <section key={section} className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"><div className="mb-4 flex items-center justify-between"><h2 className="text-lg font-semibold">{sectionLabels[section]}</h2><button type="button" onClick={() => addItem(section)} className="inline-flex items-center gap-1 rounded-xl border border-slate-300 px-3 py-2 text-sm hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-blue-600"><Plus size={16}/>{vi ? 'Thêm mục' : 'Add item'}</button></div>{draft[section].length === 0 && <p className="text-sm text-slate-500">{vi ? 'Chưa có mục nào. Bạn có thể để trống hoặc thêm mục.' : 'No entries yet. You can leave this section empty or add an item.'}</p>}<div className="space-y-4">{draft[section].map((item, index) => <div key={index} className="rounded-xl border border-slate-200 p-4 dark:border-slate-700"><div className="mb-3 flex justify-end"><button type="button" aria-label={`${vi ? 'Xóa' : 'Remove'} ${sectionLabels[section]} ${index + 1}`} onClick={() => removeItem(section, index)} className="rounded-xl p-2 text-rose-700 hover:bg-rose-50 focus-visible:outline-2 focus-visible:outline-rose-600"><Trash2 size={16}/></button></div><div className="grid gap-3 sm:grid-cols-2">{fields[section].map(([key, label]) => <label className={`block ${key === 'description' || key === 'technologies' ? 'sm:col-span-2' : ''}`} key={key}><span className={labelClass}>{label}</span>{key === 'description' ? <textarea className={inputClass} rows={3} value={asText(item[key])} onChange={(e) => changeItem(section, index, key, e.target.value)} /> : <input className={inputClass} value={asText(item[key])} onChange={(e) => changeItem(section, index, key, e.target.value)} />}</label>)}</div></div>)}</div></section>)}
      </section>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={vi ? 'Kéo để đổi độ rộng khung chỉnh sửa và xem trước' : 'Drag to resize the editor and preview panes'}
        aria-valuemin={35}
        aria-valuemax={65}
        aria-valuenow={editorWidth}
        tabIndex={0}
        className="hidden touch-none cursor-col-resize select-none items-center justify-center rounded-xl border border-transparent outline-none hover:border-[var(--border)] hover:bg-[var(--primary-light)] focus-visible:border-[var(--primary)] focus-visible:bg-[var(--primary-light)] lg:flex"
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setEditorWidthFromPointer(event.clientX);
        }}
        onPointerMove={(event) => {
          if (event.buttons === 1) setEditorWidthFromPointer(event.clientX);
        }}
        onKeyDown={(event) => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            setEditorWidth((width) => Math.max(35, Math.min(65, width + (event.key === 'ArrowRight' ? 2 : -2))));
          }
          if (event.key === 'Home') {
            event.preventDefault();
            setEditorWidth(35);
          }
          if (event.key === 'End') {
            event.preventDefault();
            setEditorWidth(65);
          }
        }}
      >
        <GripVertical className="h-5 w-5 text-[var(--text-muted)]" aria-hidden="true" />
      </div>      <aside className="min-w-0 lg:sticky lg:top-24 lg:self-start"><p className="mb-2 text-sm text-slate-600 dark:text-slate-400">{vi ? 'Bản xem trước' : 'Preview'}</p><article id="printable-cv" className={`min-h-[700px] rounded-xl border border-slate-200 bg-white p-8 shadow-lg dark:border-slate-800 dark:bg-white dark:text-slate-900 ${template === 'editorial' ? 'font-sans' : ''}`}><header className={`border-b border-slate-200 pb-5 ${template === 'editorial' ? 'text-center' : ''}`}><h2 className="break-words text-3xl font-bold">{draft.fullName || (vi ? 'Họ và tên' : 'Full name')}</h2>{draft.headline && <p className="mt-1 text-lg text-slate-700">{draft.headline}</p>}<p className="mt-2 break-words text-sm text-slate-600">{[draft.email, draft.phone, draft.location].filter(Boolean).join(' · ')}</p><p className="mt-1 break-all text-xs text-blue-800">{[draft.github, draft.linkedin, draft.portfolio].filter(Boolean).join(' · ')}</p></header>{draft.summary && <section className="mt-5"><h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">{vi ? 'Tóm tắt' : 'Summary'}</h3><p className="whitespace-pre-wrap break-words text-sm leading-relaxed">{draft.summary}</p></section>}{draft.skills.length > 0 && <section className="mt-5"><h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">{vi ? 'Kỹ năng' : 'Skills'}</h3><p className="break-words text-sm">{draft.skills.join(' · ')}</p></section>}{(Object.keys(sectionLabels) as Array<keyof typeof sectionLabels>).map((section) => draft[section].length > 0 && <section key={section} className="mt-5"><h3 className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-600">{sectionLabels[section]}</h3><div className="space-y-3">{draft[section].map((item, i) => <div key={i} className="break-words"><p className="font-semibold">{asText(item.company || item.name || item.school || item.language || item.title || item.degree || item.certification)}</p><p className="text-sm text-slate-700">{[item.title, item.role, item.degree, item.field, item.issuer, item.proficiency, item.dates, item.date, item.technologies].map(asText).filter(Boolean).join(' · ')}</p>{asText(item.description) && <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed">{asText(item.description)}</p>}</div>)}</div></section>)}</article></aside>
      </div>
    </div>
    <style jsx global>{`@media (min-width: 1024px) { #cv-editor-layout { grid-template-columns: var(--editor-cols); } } @media (max-width: 1023px) { #cv-editor-layout { grid-template-columns: minmax(0, 1fr) !important; } } #cv-editor-width-range::-webkit-slider-thumb { -webkit-appearance: none; appearance: none; width: 18px; height: 18px; border-radius: 999px; background: var(--primary); border: 2px solid #ffffff; box-shadow: 0 1px 3px rgba(16, 42, 67, 0.25); cursor: pointer; } #cv-editor-width-range::-moz-range-thumb { width: 18px; height: 18px; border-radius: 999px; background: var(--primary); border: 2px solid #ffffff; box-shadow: 0 1px 3px rgba(16, 42, 67, 0.25); cursor: pointer; } @media print { body * { visibility: hidden; } #printable-cv, #printable-cv * { visibility: visible; } #printable-cv { position: absolute; inset: 0; width: 100%; border: 0; box-shadow: none; } @page { size: A4; margin: 16mm; } }`}</style>
  </main>;
}
