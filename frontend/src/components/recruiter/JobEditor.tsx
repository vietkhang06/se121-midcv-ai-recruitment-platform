'use client';

import { notifySuccess } from '@/lib/globalFeedback';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Industry, EmploymentType, Job, Company, RequirementType } from '@/types';
import { fetchRecruiterCompany, fetchRecruiterJobById, publishJob, saveJob } from '@/lib/api';
import { RichTextEditor } from '@/components/common/RichTextEditor';
import { richTextPlain, RichTextDisplay } from '@/components/editor/RichText';
import { ConfirmActionDialog } from '@/components/common/ConfirmActionDialog';
import { recruitmentDate, isJobExpired, formatJobDeadline } from '@/lib/jobDeadline';
import { SALARY_PERIODS, formatSalary, translateIndustry, translateSeniority, translateWorkMode } from '@/lib/i18n';
import { RecruiterPageHeader } from '@/components/recruiter/RecruiterPageHeader';
import { SkillCatalogPicker } from '@/components/skills/SkillCatalogPicker';
import { useLanguage } from '@/context/LanguageContext';
import {
  Save,
  Send,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Edit3,
  ArrowLeft
} from 'lucide-react';

interface SkillRequirementItem {
  id: string;
  skillName: string;
  requirementType: RequirementType;
  minYearsExperience: number;
}

const panelClass = 'min-w-0 rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-4 sm:p-6';
const controlClass = 'w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3 py-2 text-sm';

function plainAsRichText(text: string): string {
  const element = document.createElement('div');
  element.textContent = text;
  return element.innerHTML.replace(/\r?\n/g, '<br>');
}

function readSalary(text: string): number | null {
  const amount = text.trim();
  return /^\d{1,10}(?:[.,]\d{1,2})?$/.test(amount) ? Number(amount.replace(',', '.')) : null;
}

export function JobEditor({ jobId }: { jobId?: string }) {
  const router = useRouter();
  const { locale } = useLanguage();
  const isVi = locale === 'vi';
  const submissionInProgress = useRef(false);
  const savedDraftId = useRef<string | undefined>(jobId);
  const [confirmation, setConfirmation] = useState<'publish' | 'update' | 'discard' | null>(null);
  const [originalDeadline, setOriginalDeadline] = useState('');
  const [deadline, setDeadline] = useState('');
  const [vacancies, setVacancies] = useState(jobId ? '' : '1');
  const [descriptionHtml, setDescriptionHtml] = useState('');
  const [responsibilitiesHtml, setResponsibilitiesHtml] = useState('');
  const [salaryMode, setSalaryMode] = useState<NonNullable<Job['salaryMode']>>('UNDISCLOSED');
  const [company, setCompany] = useState<Company | null>(null);
  const [loadedJobId, setLoadedJobId] = useState<string | null>(null);
  const loadingJob = Boolean(jobId && loadedJobId !== jobId);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [originalStatus, setOriginalStatus] = useState<Job['status']>('DRAFT');

  // Form Fields
  const [title, setTitle] = useState<string>('');
  const [industry, setIndustry] = useState<Industry>('Technology');
  const [industryOther, setIndustryOther] = useState('');
  const [seniority, setSeniority] = useState<string>('Mid-Level');
  const [seniorityOther, setSeniorityOther] = useState('');
  const [employmentType, setEmploymentType] = useState<EmploymentType>('FULL_TIME');
  const [employmentTypeOther, setEmploymentTypeOther] = useState('');
  const [location, setLocation] = useState<string>('');
  const [salaryMin, setSalaryMin] = useState<string>('');
  const [salaryMax, setSalaryMax] = useState<string>('');
  const [salaryCurrency, setSalaryCurrency] = useState<NonNullable<Job['salaryCurrency']>>('VND');
  const [salaryPeriod, setSalaryPeriod] = useState<NonNullable<Job['salaryPeriod']>>('MONTH');
  const [salaryBasis, setSalaryBasis] = useState<NonNullable<Job['salaryBasis']>>('UNSPECIFIED');
  const [bonusDescription, setBonusDescription] = useState('');
  const [commissionDescription, setCommissionDescription] = useState('');
  const [allowanceDescription, setAllowanceDescription] = useState('');
  const isSalaryNegotiable = salaryMode === 'NEGOTIABLE';
  const [description, setDescription] = useState<string>('');
  const [responsibilities, setResponsibilities] = useState<string>('');

  // Dynamic Rubric Requirements
  const [requirements, setRequirements] = useState<SkillRequirementItem[]>([]);

  // UI State
  const [activeTab, setActiveTab] = useState<'edit' | 'preview'>('edit');
  const editorTab = useRef<HTMLButtonElement>(null);
  const previewTab = useRef<HTMLButtonElement>(null);
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    fetchRecruiterCompany()
      .then((c) => setCompany(c))
      .catch(() => null);
  }, []);

  useEffect(() => {
    if (!jobId) return;
    let active = true;
    void fetchRecruiterJobById(jobId).then((job) => {
      if (!active) return;
      const amount = (value: number | null | undefined) => value == null ? '' : String(value);
      setTitle(job.title); setIndustry(job.industryOther ? 'OTHER' : job.industry); setIndustryOther(job.industryOther || '');
      setSeniority(job.seniorityOther ? 'OTHER' : job.seniority); setSeniorityOther(job.seniorityOther || '');
      setEmploymentType(job.employmentTypeOther ? 'OTHER' : job.employmentType); setEmploymentTypeOther(job.employmentTypeOther || '');
      setLocation(job.location); setSalaryCurrency(job.salaryCurrency || 'VND');
      setSalaryMin(amount(job.salaryMin)); setSalaryMax(amount(job.salaryMax));
      setSalaryMode(job.salaryMode ?? (job.salaryNegotiable ? 'NEGOTIABLE'
        : job.salaryMin == null ? (job.salaryMax == null ? 'UNDISCLOSED' : 'UP_TO')
        : job.salaryMax == null ? 'FROM' : job.salaryMin === job.salaryMax ? 'FIXED' : 'RANGE'));
      setSalaryPeriod(job.salaryPeriod ?? 'MONTH');
      setSalaryBasis(job.salaryBasis ?? 'UNSPECIFIED');
      setBonusDescription(job.bonusDescription ?? '');
      setCommissionDescription(job.commissionDescription ?? '');
      setAllowanceDescription(job.allowanceDescription ?? '');
      setDescription(job.description || '');
      setDescriptionHtml(job.descriptionHtml ?? plainAsRichText(job.description || ''));
      setResponsibilitiesHtml(job.responsibilitiesHtml ?? plainAsRichText((job.responsibilities || []).join('\n')));
      setVacancies(job.vacancyCount == null ? '' : String(job.vacancyCount));
      setDeadline(job.applicationDeadline ?? '');
      setOriginalDeadline(job.applicationDeadline ?? '');
      setResponsibilities((job.responsibilities || []).join('\n')); setOriginalStatus(job.status);
      setRequirements((job.requirements || []).map((req) => ({ id: req.id, skillName: req.skillName,
        requirementType: req.requirementType, minYearsExperience: req.minYearsExperience ?? req.minExperienceYears ?? 0 })));
    }).catch((error) => { if (active) setLoadError(error instanceof Error ? error.message : 'Không thể tải tin tuyển dụng.'); })
      .finally(() => { if (active) setLoadedJobId(jobId); });
    return () => { active = false; };
  }, [jobId]);

  const handleRemoveSkill = (id: string) => {
    setRequirements((prev) => prev.filter((r) => r.id !== id));
  };

  const isSingleSalary = salaryMode === 'FIXED' || salaryMode === 'STIPEND';
  const hasMinSalary = isSingleSalary || salaryMode === 'RANGE' || salaryMode === 'FROM';
  const hasMaxSalary = salaryMode === 'RANGE' || salaryMode === 'UP_TO';
  const salaryMinValue = hasMinSalary ? readSalary(salaryMin) : null;
  const salaryMaxValue = isSingleSalary ? salaryMinValue : hasMaxSalary ? readSalary(salaryMax) : null;

  const rejectInput = (message: string) => {
    setErrorMessage(message);
    setConfirmation(null);
    setActiveTab('edit');
    editorTab.current?.focus();
  };

  const handleSubmit = async (targetStatus: 'DRAFT' | 'PUBLISHED') => {
    if (submissionInProgress.current) return;
    setErrorMessage(null);
    setSuccessMessage(null);

    if (!title.trim()) {
      rejectInput(locale === 'vi' ? 'Vui lòng nhập tiêu đề vị trí tuyển dụng.' : 'Please enter job title.');
      return;
    }

    if (!description.trim()) {
      rejectInput(locale === 'vi' ? 'Vui lòng nhập mô tả công việc (JD).' : 'Please enter job description.');
      return;
    }
    const customValues = [[industry, industryOther], [seniority, seniorityOther], [employmentType, employmentTypeOther]] as const;
    if (customValues.some(([choice, value]) => choice === 'OTHER' && (!value.trim() || value.trim().length > 80))) {
      rejectInput(locale === 'vi' ? 'Với lựa chọn Khác, hãy nhập nội dung từ 1 đến 80 ký tự.' : 'For Other, enter 1–80 characters.');
      return;
    }

    if ((hasMinSalary && salaryMinValue === null) || (hasMaxSalary && salaryMaxValue === null)) {
      rejectInput(isVi ? 'Nhập một mức lương hợp lệ.' : 'Enter a valid salary amount.');
      return;
    }
    if (salaryMode === 'RANGE' && salaryMinValue !== null && salaryMaxValue !== null && salaryMinValue >= salaryMaxValue) {
      rejectInput(isVi ? 'Mức tối đa phải lớn hơn mức tối thiểu. Chọn lương cố định nếu hai mức bằng nhau.' : 'Maximum must exceed minimum. Choose fixed if the amounts are equal.');
      return;
    }
    const vacancyCount = vacancies === '' ? undefined : Number(vacancies);
    if ((vacancyCount === undefined && (targetStatus === 'PUBLISHED' || !jobId))
        || (vacancyCount !== undefined && (!Number.isInteger(vacancyCount) || vacancyCount < 1 || vacancyCount > 10000))) {
      rejectInput(isVi ? 'Số lượng tuyển phải là số nguyên từ 1 đến 10.000.' : 'Openings must be a whole number from 1 to 10,000.');
      return;
    }
    if ((targetStatus === 'PUBLISHED' && !deadline)
        || (isJobExpired(deadline) && (targetStatus === 'PUBLISHED' || deadline !== originalDeadline))
        || (originalStatus === 'PUBLISHED' && originalDeadline && !deadline)) {
      rejectInput(isVi ? 'Chọn hạn nộp từ hôm nay trở đi. Tin đang đăng đã có hạn nộp cần giữ hoặc gia hạn.' : 'Choose today or a later deadline. Keep or extend an existing deadline on a published job.');
      return;
    }

    if (targetStatus === 'PUBLISHED' && company?.verificationStatus !== 'VERIFIED') {
      setErrorMessage(
        locale === 'vi'
          ? 'Doanh nghiệp cần được xác minh để đăng tin. Bạn vẫn có thể lưu bản nháp.'
          : 'Company is not verified. You can save a draft while awaiting verification.'
      );
      return;
    }

    submissionInProgress.current = true;
    setIsSubmitting(true);
    try {
      const payload: Job = {
        id: savedDraftId.current || `job-temp-${Date.now()}`,
        title: title.trim(),
        companyName: company?.name || 'Doanh nghiệp',
        companyVerified: company?.verificationStatus === 'VERIFIED',
        industry,
        industryOther: industry === 'OTHER' ? industryOther.trim() : undefined,
        employmentType,
        employmentTypeOther: employmentType === 'OTHER' ? employmentTypeOther.trim() : undefined,
        seniority,
        seniorityOther: seniority === 'OTHER' ? seniorityOther.trim() : undefined,
        location: location.trim() || 'Toàn quốc',
        salaryMin: isSalaryNegotiable ? null : salaryMinValue,
        salaryMax: isSalaryNegotiable ? null : salaryMaxValue,
        salaryNegotiable: isSalaryNegotiable,
        salaryCurrency,
        salaryMode,
        salaryPeriod,
        salaryBasis,
        bonusDescription: bonusDescription.trim() || undefined,
        commissionDescription: commissionDescription.trim() || undefined,
        allowanceDescription: allowanceDescription.trim() || undefined,
        publishedDate: new Date().toISOString().split('T')[0],
        description: description.trim(),
        descriptionHtml,
        responsibilitiesHtml,
        applicationDeadline: deadline || undefined,
        vacancyCount,
        responsibilities: responsibilities
          ? responsibilities.split('\n').map((s) => s.trim()).filter(Boolean)
          : undefined,
        requirements: requirements.map((r) => ({
          id: r.id,
          skillName: r.skillName,
          requirementType: r.requirementType,
          minYearsExperience: r.minYearsExperience,
          minExperienceYears: r.minYearsExperience
        })),
        status: 'DRAFT'
      };

      const saved = await saveJob(payload);
      savedDraftId.current = saved.id;
      if (targetStatus === 'PUBLISHED' && saved.status !== 'PUBLISHED') {
        await publishJob(saved.id);
      }
      notifySuccess(targetStatus === 'PUBLISHED' ? (locale === 'vi' ? 'Đã lưu tin tuyển dụng.' : 'Job saved.') : (locale === 'vi' ? 'Đã lưu bản nháp.' : 'Draft saved.'));
      setConfirmation(null);
      setSuccessMessage(
        targetStatus === 'PUBLISHED'
          ? (locale === 'vi' ? 'Đã xuất bản tin tuyển dụng thành công!' : 'Job published successfully!')
          : (locale === 'vi' ? (jobId ? 'Đã lưu thay đổi tin tuyển dụng.' : 'Đã lưu bản nháp tin tuyển dụng thành công!') : 'Job saved successfully!')
      );

      router.push('/recruiter/jobs');
    } catch (error: unknown) {
      setErrorMessage(error instanceof Error ? error.message : 'Lỗi khi lưu tin tuyển dụng.');
    } finally {
      submissionInProgress.current = false;
      setIsSubmitting(false);
    }
  };

  if (loadingJob) return <p role="status" className="p-8">Đang tải tin tuyển dụng…</p>;
  if (loadError) return <div role="alert" className="p-8"><p>{loadError}</p><Link href="/recruiter/jobs">Quay lại danh sách</Link></div>;

  return (
    <div className="w-full max-w-5xl min-w-0 mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <button
        type="button"
        disabled={isSubmitting}
        onClick={() => setConfirmation('discard')}
        className="inline-flex items-center gap-2 text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--primary)] disabled:opacity-50"
      >
        <ArrowLeft size={16} aria-hidden="true" />
        {isVi ? 'Quay lại Quản lý bài đăng' : 'Back to Job Postings'}
      </button>
      <RecruiterPageHeader
        title={jobId ? (isVi ? 'Chỉnh sửa tin tuyển dụng' : 'Edit job') : (isVi ? 'Tạo tin tuyển dụng' : 'Create job')}
        actions={
          <div role="group" aria-label={isVi ? 'Chế độ soạn tin' : 'Job editor view'} className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--surface-secondary)] p-1">
            {([
              { mode: 'edit', ref: editorTab, label: isVi ? 'Soạn thảo' : 'Editor', Icon: Edit3 },
              { mode: 'preview', ref: previewTab, label: isVi ? 'Xem trước' : 'Preview', Icon: Eye },
            ] as const).map(({ mode, ref, label, Icon }) => (
              <button
                key={mode}
                ref={ref}
                type="button"
                aria-pressed={activeTab === mode}
                onClick={() => setActiveTab(mode)}
                className={`inline-flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold ${activeTab === mode
                  ? 'bg-[var(--primary)] text-white'
                  : 'text-[var(--text-secondary)] hover:text-[var(--heading)]'}`}
              >
                <Icon size={16} aria-hidden="true" />
                {label}
              </button>
            ))}
          </div>
        }
      />

      {/* Notifications */}
      {errorMessage && (
        <div role="alert" className="p-4 rounded-xl bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 text-rose-700 dark:text-rose-300 text-xs flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMessage}</span>
        </div>
      )}

      {successMessage && (
        <div role="status" className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/50 text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}

      {/* Verification Warning if not verified */}
      {company && company.verificationStatus !== 'VERIFIED' && (
        <div className="p-4 rounded-xl bg-amber-50 dark:bg-amber-950/20 border border-amber-200 dark:border-amber-900/50 text-amber-800 dark:text-amber-300 text-xs flex items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0" />
          <span>
            {locale === 'vi'
              ? 'Lưu ý: Doanh nghiệp của bạn đang chờ xác minh. Bạn có thể lưu bản nháp, sau khi hoàn tất xác minh bạn sẽ xuất bản được tin tuyển dụng.'
              : 'Note: Company is pending verification. You can save as Draft; publication will be enabled once verified.'}
          </span>
        </div>
      )}

      {/* EDIT TAB */}
      {activeTab === 'edit' && (
        <div className="grid items-start gap-4 lg:grid-cols-[11rem_minmax(0,1fr)]">
          <nav aria-label={isVi ? 'Các phần của tin' : 'Job posting sections'} className="flex flex-wrap gap-1 rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] p-2 lg:sticky lg:top-24 lg:flex-col">
            {[
              ['job-info', isVi ? 'Thông tin vị trí' : 'Job details'],
              ['job-content', isVi ? 'Nội dung JD' : 'Job description'],
              ['job-skills', isVi ? 'Yêu cầu kỹ năng' : 'Skill requirements'],
            ].map(([id, label]) => (
              <a key={id} href={`#${id}`} className="rounded-lg px-3 py-2 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--surface-secondary)] hover:text-[var(--heading)]">
                {label}
              </a>
            ))}
          </nav>
          <div className="min-w-0 space-y-4">
            <section id="job-info" aria-labelledby="job-info-title" tabIndex={-1} className={`${panelClass} scroll-mt-28 space-y-4`}>
              <h2 id="job-info-title" className="text-lg font-bold">{isVi ? 'Thông tin vị trí' : 'Job details'}</h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                <div className="sm:col-span-2">
                  <label htmlFor="job-title" className="block font-semibold text-[var(--heading)] dark:text-slate-300 mb-1">
                    {isVi ? 'Tiêu đề vị trí tuyển dụng' : 'Job title'} <span className="text-rose-500">*</span>
                  </label>
                  <input
                    id="job-title"
                    type="text"
                    placeholder={isVi ? 'Ví dụ: Kỹ sư Java Backend' : 'e.g. Java Backend Engineer'}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[var(--surface)] dark:bg-[var(--surface)] border border-[var(--border-soft)] dark:border-[var(--border)] rounded-xl text-[var(--heading)] dark:text-white focus:outline-none focus:border-[var(--border)]"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="job-industry" className="block font-semibold text-[var(--heading)] dark:text-slate-300 mb-1">
                    {isVi ? 'Ngành nghề' : 'Industry'}
                  </label>
                  <select
                    id="job-industry"
                    value={industry}
                    onChange={(e) => setIndustry(e.target.value as Industry)}
                    className="w-full px-3.5 py-2.5 bg-[var(--surface)] dark:bg-[var(--surface)] border border-[var(--border-soft)] dark:border-[var(--border)] rounded-xl text-[var(--heading)] dark:text-white focus:outline-none focus:border-[var(--border)]"
                  >
                    <option value="Technology">Technology (Công nghệ thông tin)</option>
                    <option value="Marketing">Marketing (Tiếp thị & Truyền thông)</option>
                    <option value="Finance">Finance (Tài chính - Ngân hàng)</option>
                    <option value="Design">Design (Thiết kế đồ họa / UI/UX)</option>
                    <option value="HR">HR (Nhân sự)</option>
                    <option value="Sales">Sales (Kinh doanh)</option>
                    <option value="OTHER">{locale === 'vi' ? 'Khác' : 'Other'}</option>
                  </select>
                  {industry === 'OTHER' && <input aria-label={locale === 'vi' ? 'Lĩnh vực khác' : 'Other industry'} maxLength={80} required value={industryOther} onChange={(e) => setIndustryOther(e.target.value)} placeholder={locale === 'vi' ? 'Nhập lĩnh vực (tối đa 80 ký tự)' : 'Enter industry (up to 80 characters)'} className="mt-2 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-2.5 text-sm dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-white" />}
                </div>

                <div>
                  <label htmlFor="job-seniority" className="block font-semibold text-[var(--heading)] dark:text-slate-300 mb-1">
                    {isVi ? 'Cấp bậc' : 'Seniority'}
                  </label>
                  <select
                    id="job-seniority"
                    value={seniority}
                    onChange={(e) => setSeniority(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[var(--surface)] dark:bg-[var(--surface)] border border-[var(--border-soft)] dark:border-[var(--border)] rounded-xl text-[var(--heading)] dark:text-white focus:outline-none focus:border-[var(--border)]"
                  >
                    <option value="Intern">Intern / Thực tập sinh</option>
                    <option value="Junior">Junior (0 - 2 năm)</option>
                    <option value="Mid-Level">Mid-Level (2 - 5 năm)</option>
                    <option value="Senior">Senior (5+ năm)</option>
                    <option value="Lead / Principal">Lead / Tech Lead / Principal</option>
                    <option value="Manager">Engineering Manager / Director</option>
                    <option value="OTHER">{locale === 'vi' ? 'Khác' : 'Other'}</option>
                  </select>
                  {seniority === 'OTHER' && <input aria-label={locale === 'vi' ? 'Cấp bậc khác' : 'Other seniority'} maxLength={80} required value={seniorityOther} onChange={(e) => setSeniorityOther(e.target.value)} placeholder={locale === 'vi' ? 'Nhập cấp bậc' : 'Enter seniority'} className="mt-2 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-2.5 text-sm dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-white" />}
                </div>

                <div>
                  <label htmlFor="job-work-mode" className="block font-semibold text-[var(--heading)] dark:text-slate-300 mb-1">
                    {isVi ? 'Hình thức làm việc' : 'Employment type'}
                  </label>
                  <select
                    id="job-work-mode"
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value as EmploymentType)}
                    className="w-full px-3.5 py-2.5 bg-[var(--surface)] dark:bg-[var(--surface)] border border-[var(--border-soft)] dark:border-[var(--border)] rounded-xl text-[var(--heading)] dark:text-white focus:outline-none focus:border-[var(--border)]"
                  >
                    <option value="FULL_TIME">Toàn thời gian (Full-time)</option>
                    <option value="PART_TIME">Bán thời gian (Part-time)</option>
                    <option value="REMOTE">Làm việc từ xa (Remote)</option>
                    <option value="HYBRID">Linh hoạt (Hybrid)</option>
                    <option value="OTHER">{locale === 'vi' ? 'Khác' : 'Other'}</option>
                  </select>
                  {employmentType === 'OTHER' && <input aria-label={locale === 'vi' ? 'Hình thức làm việc khác' : 'Other employment type'} maxLength={80} required value={employmentTypeOther} onChange={(e) => setEmploymentTypeOther(e.target.value)} placeholder={locale === 'vi' ? 'Nhập hình thức làm việc' : 'Enter employment type'} className="mt-2 w-full rounded-xl border border-[var(--border-soft)] bg-[var(--surface)] px-3.5 py-2.5 text-sm dark:border-[var(--border)] dark:bg-[var(--surface)] dark:text-white" />}
                </div>

                <div>
                  <label htmlFor="job-location" className="block font-semibold text-[var(--heading)] dark:text-slate-300 mb-1">
                    {isVi ? 'Địa điểm làm việc' : 'Work location'}
                  </label>
                  <input
                    id="job-location"
                    type="text"
                    placeholder={isVi ? 'Ví dụ: Cầu Giấy, Hà Nội' : 'e.g. District 1, Ho Chi Minh City'}
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-[var(--surface)] dark:bg-[var(--surface)] border border-[var(--border-soft)] dark:border-[var(--border)] rounded-xl text-[var(--heading)] dark:text-white focus:outline-none focus:border-[var(--border)]"
                  />
                </div>

                <label className="space-y-1">
                  <span className="block font-semibold">{isVi ? 'Số lượng tuyển' : 'Openings'}</span>
                  <input type="number" min={1} max={10000} step={1} value={vacancies} onChange={e => setVacancies(e.target.value)} className={controlClass} />
                </label>
                <label className="space-y-1">
                  <span className="block font-semibold">{isVi ? 'Hạn nộp hồ sơ' : 'Application deadline'}</span>
                  <input type="date" min={recruitmentDate()} value={deadline} onChange={e => setDeadline(e.target.value)} className={controlClass} />
                  <span className="block text-[var(--text-secondary)]">{isVi ? 'Nhận hồ sơ đến hết ngày đã chọn, giờ Việt Nam.' : 'Applications are accepted through this date, Vietnam time.'}</span>
                </label>
                <fieldset className="sm:col-span-2 grid gap-3 border-t border-[var(--border-soft)] pt-3 sm:grid-cols-3">
                  <legend className="font-semibold">{isVi ? 'Lương và đãi ngộ' : 'Salary and compensation'}</legend>
                  <label className="space-y-1">
                    <span className="block">{isVi ? 'Cách công bố' : 'Display option'}</span>
                    <select value={salaryMode} onChange={event => setSalaryMode(event.target.value as typeof salaryMode)} className={controlClass}>
                      <option value="UNDISCLOSED">{isVi ? 'Không công khai' : 'Undisclosed'}</option>
                      <option value="NEGOTIABLE">{isVi ? 'Thỏa thuận' : 'Negotiable'}</option>
                      <option value="FIXED">{isVi ? 'Cố định' : 'Fixed'}</option>
                      <option value="RANGE">{isVi ? 'Khoảng lương' : 'Range'}</option>
                      <option value="FROM">{isVi ? 'Từ một mức' : 'From'}</option>
                      <option value="UP_TO">{isVi ? 'Tối đa' : 'Up to'}</option>
                      <option value="STIPEND">{isVi ? 'Phụ cấp thực tập' : 'Internship stipend'}</option>
                    </select>
                  </label>
                  {hasMinSalary && <label className="space-y-1">
                    <span className="block">{isSingleSalary ? (isVi ? 'Số tiền' : 'Amount') : (isVi ? 'Mức tối thiểu' : 'Minimum amount')}</span>
                    <input inputMode="decimal" value={salaryMin} onChange={event => setSalaryMin(event.target.value)} className={controlClass} />
                  </label>}
                  {hasMaxSalary && <label className="space-y-1">
                    <span className="block">{isVi ? 'Mức tối đa' : 'Maximum amount'}</span>
                    <input inputMode="decimal" value={salaryMax} onChange={event => setSalaryMax(event.target.value)} className={controlClass} />
                  </label>}
                  {(hasMinSalary || hasMaxSalary) && <>
                    <label className="space-y-1">
                      <span className="block">{isVi ? 'Tiền tệ' : 'Currency'}</span>
                      <select value={salaryCurrency} onChange={event => setSalaryCurrency(event.target.value as typeof salaryCurrency)} className={controlClass}>
                        {['VND', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'KRW', 'SGD', 'AUD', 'CAD'].map(code => <option key={code}>{code}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block">{isVi ? 'Kỳ trả lương' : 'Pay period'}</span>
                      <select value={salaryPeriod} onChange={event => setSalaryPeriod(event.target.value as typeof salaryPeriod)} className={controlClass}>
                        {Object.entries(SALARY_PERIODS).map(([code, labels]) => <option key={code} value={code}>{labels[locale]}</option>)}
                      </select>
                    </label>
                    <label className="space-y-1">
                      <span className="block">{isVi ? 'Cách tính lương' : 'Salary basis'}</span>
                      <select value={salaryBasis} onChange={event => setSalaryBasis(event.target.value as typeof salaryBasis)} className={controlClass}>
                        <option value="UNSPECIFIED">{isVi ? 'Không xác định' : 'Unspecified'}</option>
                        <option value="GROSS">Gross</option>
                        <option value="NET">Net</option>
                      </select>
                    </label>
                  </>}
                  {([
                    [isVi ? 'Thưởng' : 'Bonus', bonusDescription, setBonusDescription],
                    [isVi ? 'Hoa hồng' : 'Commission', commissionDescription, setCommissionDescription],
                    [isVi ? 'Phụ cấp khác' : 'Other allowance', allowanceDescription, setAllowanceDescription],
                  ] as const).map(([label, value, setValue]) => (
                    <label key={label} className="space-y-1">
                      <span className="block">{label}</span>
                      <textarea maxLength={500} value={value} onChange={event => setValue(event.target.value)} className={controlClass} />
                    </label>
                  ))}
                </fieldset>
              </div>
            </section>

            <section id="job-content" aria-labelledby="job-content-title" tabIndex={-1} className={`${panelClass} scroll-mt-28 space-y-4`}>
              <h2 id="job-content-title" className="text-lg font-bold">{isVi ? 'Nội dung JD' : 'Job description'}</h2>
              <RichTextEditor label={isVi ? 'Mô tả công việc' : 'Job description'} value={descriptionHtml} onChange={html => { setDescriptionHtml(html); setDescription(richTextPlain(html)); }} />
              <RichTextEditor label={isVi ? 'Trách nhiệm chính' : 'Key responsibilities'} value={responsibilitiesHtml} onChange={html => { setResponsibilitiesHtml(html); setResponsibilities(richTextPlain(html)); }} />
            </section>


            <section id="job-skills" aria-labelledby="job-skills-title" tabIndex={-1} className={`${panelClass} scroll-mt-28 space-y-3`}>
              <h2 id="job-skills-title" className="text-lg font-bold">{isVi ? 'Yêu cầu kỹ năng' : 'Skill requirements'}</h2>
              <p className="text-sm text-[var(--text-secondary)]">{isVi ? 'Chọn Bắt buộc hoặc Ưu tiên cho từng kỹ năng và đặt số năm kinh nghiệm tối thiểu nếu cần.' : 'Mark each skill as required or preferred and set minimum experience where applicable.'}</p>
              <SkillCatalogPicker
                compact
                placeholder={isVi ? 'Tìm hoặc nhập tên kỹ năng' : 'Find or add a skill'}
                selectedSkills={requirements.map(req => req.skillName)}
                onAddSkill={skillName => setRequirements(current => current.some(req => req.skillName.toLowerCase() === skillName.trim().toLowerCase())
                  ? current : [...current, { id: crypto.randomUUID(), skillName: skillName.trim(), requirementType: 'REQUIRED', minYearsExperience: 0 }])}
              />
              <ul className="divide-y divide-[var(--border-soft)]">
                {requirements.map(req => (
                  <li key={req.id} className="flex flex-wrap items-center gap-2 py-2">
                    <span className="min-w-0 basis-full break-words sm:basis-auto sm:flex-1 text-sm font-medium">{req.skillName}</span>
                    <select aria-label={`${isVi ? 'Loại yêu cầu' : 'Requirement type'} · ${req.skillName}`} value={req.requirementType} onChange={e => {
                      const requirementType = e.target.value as RequirementType;
                      setRequirements(current => current.map(item => item.id === req.id ? { ...item, requirementType } : item));
                    }} className={`${controlClass} !w-auto`}>
                      <option value="REQUIRED">{isVi ? 'Bắt buộc' : 'Required'}</option>
                      <option value="PREFERRED">{isVi ? 'Ưu tiên' : 'Preferred'}</option>
                    </select>
                    <label className="flex items-center gap-1 text-xs">
                      <input type="number" min={0} max={50} aria-label={`${isVi ? 'Số năm tối thiểu' : 'Minimum years'} · ${req.skillName}`} value={req.minYearsExperience} onChange={e => {
                        const minYearsExperience = Math.max(0, Math.min(50, Math.trunc(Number(e.target.value) || 0)));
                        setRequirements(current => current.map(item => item.id === req.id ? { ...item, minYearsExperience } : item));
                      }} className={`${controlClass} !w-16`} />
                      {isVi ? 'năm' : 'years'}
                    </label>
                    <button type="button" aria-label={`${isVi ? 'Xóa' : 'Remove'} ${req.skillName}`} onClick={() => handleRemoveSkill(req.id)} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950">
                      <Trash2 className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          </div>
        </div>
      )}

      <ConfirmActionDialog
        isOpen={confirmation !== null}
        title={confirmation === 'discard' ? (isVi ? 'Rời trình chỉnh sửa?' : 'Leave the editor?')
          : confirmation === 'update' ? (isVi ? 'Cập nhật tin đang đăng?' : 'Update the published job?')
          : (isVi ? 'Đăng tin tuyển dụng?' : 'Publish this job?')}
        description={confirmation === 'discard' ? (isVi ? 'Các thay đổi chưa lưu sẽ bị bỏ.' : 'Unsaved changes will be lost.')
          : (isVi ? 'Nội dung cập nhật sẽ hiển thị cho ứng viên.' : 'The updated content will be visible to applicants.')}
        confirmLabel={isVi ? 'Xác nhận' : 'Confirm'}
        cancelLabel={isVi ? 'Quay lại' : 'Go back'}
        errorMessage={confirmation === 'discard' ? null : errorMessage}
        isLoading={isSubmitting}
        onCancel={() => setConfirmation(null)}
        onConfirm={() => confirmation === 'discard' ? router.push('/recruiter/jobs') : handleSubmit(confirmation === 'publish' ? 'PUBLISHED' : 'DRAFT')}
      />

      {activeTab === 'preview' && (
        <article aria-labelledby="posting-preview-title" className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-[var(--surface-secondary)] px-4 py-3 text-sm">
            <h2 id="posting-preview-title" className="font-semibold">{isVi ? 'Bản xem trước cho ứng viên' : 'Candidate view preview'}</h2>
            <span className="text-[var(--text-secondary)]">{isVi ? 'Dựa trên nội dung đang soạn' : 'Based on the current draft'}</span>
          </div>
          <header className={panelClass}>
            {company?.name && <p className="break-words text-sm font-semibold text-[var(--primary)] dark:text-[var(--retro-sky)]">{company.name}</p>}
            <h3 className="mt-1 break-words text-2xl font-bold sm:text-3xl">
              {title.trim() || (isVi ? 'Chưa nhập tiêu đề' : 'Job title is missing')}
            </h3>
            <p className="mt-2 break-words text-sm text-[var(--text-secondary)]">
              {location.trim() || (isVi ? 'Toàn quốc' : 'Nationwide')}
            </p>
          </header>
          <div className="grid items-start gap-4 md:grid-cols-[minmax(0,1fr)_minmax(14rem,0.52fr)]">
            <section className={`${panelClass} space-y-6`}>
              <div className="space-y-2 break-words">
                <h4 className="text-lg font-bold">{isVi ? 'Mô tả công việc' : 'Job description'}</h4>
                {description.trim()
                  ? <RichTextDisplay html={descriptionHtml} fallback={description} />
                  : <p className="text-sm text-[var(--text-secondary)]">{isVi ? 'Chưa nhập mô tả công việc.' : 'Job description is missing.'}</p>}
              </div>
              {responsibilities.trim() && (
                <div className="space-y-2 break-words border-t border-[var(--border-soft)] pt-4">
                  <h4 className="text-lg font-bold">{isVi ? 'Trách nhiệm chính' : 'Key responsibilities'}</h4>
                  <RichTextDisplay html={responsibilitiesHtml} fallback={responsibilities} />
                </div>
              )}
              {requirements.length > 0 && (
                <div className="space-y-3 border-t border-[var(--border-soft)] pt-4">
                  <h4 className="text-lg font-bold">{isVi ? 'Yêu cầu ứng viên' : 'Candidate requirements'}</h4>
                  {([
                    { type: 'REQUIRED', label: isVi ? 'Bắt buộc' : 'Required', className: 'bg-blue-50 text-blue-900 dark:bg-blue-950 dark:text-blue-200' },
                    { type: 'PREFERRED', label: isVi ? 'Ưu tiên' : 'Preferred', className: 'bg-[var(--surface-secondary)] text-[var(--heading)]' },
                  ] as const).map(({ type, label, className }) => {
                    const skills = requirements.filter(req => req.requirementType === type);
                    if (!skills.length) return null;
                    return (
                      <section key={type} aria-label={label} className="space-y-1.5">
                        <h5 className="text-sm font-semibold">{label}</h5>
                        <ul className="flex flex-wrap gap-2">
                          {skills.map(req => (
                            <li key={req.id} className={`max-w-full break-words rounded-lg px-3 py-1.5 text-sm ${className}`}>
                              {req.skillName}{req.minYearsExperience > 0 && ` · ${req.minYearsExperience}+ ${isVi ? 'năm' : 'years'}`}
                            </li>
                          ))}
                        </ul>
                      </section>
                    );
                  })}
                </div>
              )}
            </section>
            <aside className={`${panelClass} space-y-4`}>
              <h4 className="text-base font-bold">{isVi ? 'Thông tin vị trí' : 'Job details'}</h4>
              <dl className="grid gap-x-4 gap-y-3 min-[420px]:grid-cols-2 md:grid-cols-1">
                {[
                  [isVi ? 'Ngành nghề' : 'Industry', (industry === 'OTHER' && industryOther.trim()) || translateIndustry(industry, locale)],
                  [isVi ? 'Cấp bậc' : 'Seniority', (seniority === 'OTHER' && seniorityOther.trim()) || translateSeniority(seniority, locale)],
                  [isVi ? 'Hình thức làm việc' : 'Employment type', (employmentType === 'OTHER' && employmentTypeOther.trim()) || translateWorkMode(employmentType, locale)],
                  [isVi ? 'Mức lương' : 'Salary', formatSalary(salaryMinValue, salaryMaxValue, undefined, locale, isSalaryNegotiable, salaryCurrency, salaryPeriod, salaryBasis, salaryMode)],
                  [isVi ? 'Số lượng tuyển' : 'Openings', vacancies],
                  [isVi ? 'Hạn nộp hồ sơ' : 'Application deadline', deadline && formatJobDeadline(deadline, locale)],
                ].map(([label, value]) => value && (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-[var(--text-secondary)]">{label}</dt>
                    <dd className="mt-1 break-words text-sm font-semibold">{value}</dd>
                  </div>
                ))}
              </dl>
            </aside>
          </div>
        </article>
      )}

      <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border-soft)] bg-[var(--surface)] p-3 sm:justify-end">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => {
            const next = activeTab === 'edit' ? 'preview' : 'edit';
            setActiveTab(next);
            (next === 'preview' ? previewTab : editorTab).current?.focus();
          }}
          className="w-full sm:w-auto min-h-11 px-4 py-2.5 rounded-xl text-sm font-semibold text-[var(--text-secondary)] dark:text-[var(--text-secondary)] hover:text-[var(--heading)] dark:hover:text-white border border-[var(--border-soft)] dark:border-[var(--border)] bg-white dark:bg-[var(--surface)] text-center transition"
        >
          {activeTab === 'edit' ? (isVi ? 'Xem trước bản tin' : 'Preview posting') : (isVi ? 'Quay lại soạn thảo' : 'Back to editor')}
        </button>

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => { setErrorMessage(null); if (originalStatus === 'PUBLISHED') setConfirmation('update'); else void handleSubmit('DRAFT'); }}
          className="w-full sm:w-auto min-h-11 px-4 py-2.5 rounded-xl text-sm font-semibold bg-[var(--surface)] dark:bg-[var(--surface)] text-[var(--heading)] dark:text-slate-200 border border-[var(--border-soft)] dark:border-[var(--border)] hover:bg-[var(--surface-secondary)] transition flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <Save size={16} aria-hidden="true" />
          <span>{isSubmitting ? (isVi ? 'Đang lưu…' : 'Saving…') : jobId ? (isVi ? 'Lưu thay đổi' : 'Save changes') : (isVi ? 'Lưu bản nháp' : 'Save draft')}</span>
        </button>

        <button
          type="button"
          disabled={isSubmitting || company?.verificationStatus !== 'VERIFIED' || (Boolean(jobId) && originalStatus !== 'DRAFT' && originalStatus !== 'CLOSED')}
          onClick={() => { setErrorMessage(null); setConfirmation('publish'); }}
          title={
            company?.verificationStatus !== 'VERIFIED'
              ? (isVi ? 'Chỉ doanh nghiệp đã xác minh mới được đăng tin' : 'Only verified companies can publish')
              : undefined
          }
          className="w-full sm:w-auto min-h-11 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-[var(--primary)] hover:bg-[var(--primary)] shadow-sm transition active:scale-95 flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          <Send size={16} aria-hidden="true" />
          <span>
            {isSubmitting
              ? (isVi ? 'Đang đăng…' : 'Publishing…')
              : company?.verificationStatus !== 'VERIFIED'
              ? (isVi ? 'Chờ xác minh' : 'Verification required')
              : (isVi ? 'Đăng tin' : 'Publish job')}
          </span>
        </button>
      </div>
    </div>
  );
}
