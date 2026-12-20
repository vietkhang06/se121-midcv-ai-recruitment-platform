'use client';

import React, { useState, useEffect, useMemo, useSyncExternalStore } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { useRouter } from 'next/navigation';
import { Job } from '@/types';
import { fetchJobPreview } from '@/lib/api';
import { TAXONOMY_INDUSTRIES } from '@/lib/taxonomyCatalog';
import { translateIndustry } from '@/lib/i18n';
import { isJobExpired } from '@/lib/jobDeadline';
import { JobCard } from '@/components/jobs/JobCard';
import { QuickApplyModal } from '@/components/application/QuickApplyModal';
import { EmptyState } from '@/components/common/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { Search, MapPin, BriefcaseBusiness, ChevronRight, ArrowRight, FileText, Building2, Bookmark, RotateCcw, X } from 'lucide-react';

const DISCOVERY_INDUSTRIES = TAXONOMY_INDUSTRIES.filter(({ active }) => active);
const LEGACY_INDUSTRIES = ['Technology', 'Marketing', 'Finance', 'Design', 'Sales', 'HR', 'OTHER'];
const SAVED_SEARCH_KEY = 'midcv.home-search';
const POPULAR_KEYWORDS = ['Java', 'ReactJS', 'NodeJS', 'Frontend', 'Backend', 'DevOps'];

function savedSearchSnapshot() {
  try { return sessionStorage.getItem(SAVED_SEARCH_KEY); } catch { return null; }
}

function subscribeSearch(listener: () => void) {
  window.addEventListener('midcv:search-saved', listener);
  return () => window.removeEventListener('midcv:search-saved', listener);
}

function readSearch(raw: string | null): [string, string, string] | null {
  try {
    const data: unknown = raw ? JSON.parse(raw) : null;
    return Array.isArray(data) && data.length === 3 && data.every(value => typeof value === 'string')
      ? [data[0], data[1], data[2]] : null;
  } catch { return null; }
}

export default function HomePage() {
  const { locale } = useLanguage();
  const { user, isAuthenticated } = useAuth();
  const router = useRouter();
  const isVi = locale === 'vi';

  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const [applyJob, setApplyJob] = useState<Job | null>(null);
  const [searchKeyword, setSearchKeyword] = useState<string>('');
  const [selectedLocation, setSelectedLocation] = useState<string>('');
  const [selectedIndustry, setSelectedIndustry] = useState<string>('');

  const [locationFilter, setLocationFilter] = useState('');
  const [industryFilter, setIndustryFilter] = useState('');
  const [presetStatus, setPresetStatus] = useState<{ text: string; error?: boolean } | null>(null);
  const saved = readSearch(useSyncExternalStore(subscribeSearch, savedSearchSnapshot, () => null));
  const hasFilters = Boolean(searchKeyword.trim() || selectedLocation.trim() || selectedIndustry);
  useEffect(() => {
    if (!presetStatus) return;
    const timer = window.setTimeout(() => setPresetStatus(null), 3000);
    return () => window.clearTimeout(timer);
  }, [presetStatus]);
  const discoveryQuery = new URLSearchParams();
  if (locationFilter) discoveryQuery.set('location', locationFilter);
  if (industryFilter) discoveryQuery.set('industry', industryFilter);
  const [revision, setRevision] = useState(0);

  const loadJobs = () => {
    setIsLoading(true);
    setFetchError(null);
    setRevision((current) => current + 1);
  };

  useEffect(() => {
    let active = true;
    fetchJobPreview(industryFilter, locationFilter)
      .then((result) => {
        if (active) {
          setJobs(result);
          setFetchError(null);
        }
      })
      .catch((error: unknown) => {
        if (active) {
          setFetchError(
            error instanceof Error
              ? error.message
              : isVi
                ? 'Không thể tải danh sách việc làm.'
                : 'Could not load job listings.',
          );
        }
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isVi, industryFilter, locationFilter, revision]);

  const activeJobs = useMemo(
    () => jobs.filter((job) => job.status === 'PUBLISHED' && !isJobExpired(job.applicationDeadline)
      && (!industryFilter || (job.industryOther ? 'OTHER' : job.industry).toLowerCase() === industryFilter.toLowerCase())),
    [jobs, industryFilter],
  );

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (searchKeyword.trim()) params.set('keyword', searchKeyword.trim());
    if (selectedLocation.trim() && selectedLocation !== 'Toàn quốc') {
      params.set('location', selectedLocation.trim());
    }
    if (selectedIndustry) params.set('industry', selectedIndustry);
    const qs = params.toString();
    router.push(qs ? `/jobs?${qs}#job-results` : '/jobs#job-results');
  };

  const isRecruiter = isAuthenticated && user?.role === 'RECRUITER';

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text-primary)] transition-colors">
      {/* Search & Short Intro */}
      <section className="border-b border-[var(--border)] bg-[#eef5ff] px-4 py-10 dark:bg-[var(--surface)] sm:px-6 sm:py-14 lg:px-8">
        <div className="mx-auto max-w-7xl space-y-6">
          <div className="grid items-center gap-6 md:grid-cols-[1fr_0.72fr]">
          <div className="max-w-2xl space-y-2">
            <h1 className="text-4xl font-bold leading-tight tracking-tight text-[var(--heading)] sm:text-5xl lg:text-6xl">
              {isVi
                ? 'Tìm việc làm phù hợp với năng lực của bạn'
                : 'Find jobs that match your skills'}
            </h1>
            <p className="text-sm leading-relaxed text-[var(--text-secondary)] sm:text-base">
              {isVi
                ? 'Tìm kiếm vị trí tuyển dụng minh bạch, đối chiếu CV và nộp hồ sơ trực tiếp đến doanh nghiệp.'
                : 'Search transparent job openings, compare your CV requirements, and apply directly.'}
            </p>
          </div>
            <Image src="/midcv-job-search.svg" width={560} height={256} preload
              alt={isVi ? 'Minh họa tìm việc và chuẩn bị hồ sơ ứng tuyển' : 'Finding jobs and preparing an application'}
              className="mx-auto h-auto w-full max-w-[380px] md:max-w-none"
            />
          </div>

          <form
            onSubmit={handleSearchSubmit}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-sm grid gap-2.5 md:grid-cols-2 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)_minmax(0,1fr)_auto] xl:items-center"
          >
            <label className="flex flex-1 items-center gap-2.5 rounded-lg px-3 py-2 midcv-search-field">
              <Search className="h-4 w-4 shrink-0 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <span className="sr-only">{isVi ? 'Từ khóa việc làm' : 'Job keyword'}</span>
              <input
                type="text"
                placeholder={isVi ? 'Vị trí tuyển dụng, kỹ năng, công ty...' : 'Job title, skill, company...'}
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] midcv-search-input focus:outline-none"
              />
            </label>

            <label className="flex items-center gap-2 rounded-lg px-3 py-2 min-w-0 midcv-search-field">
              <MapPin className="h-4 w-4 shrink-0 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <span className="sr-only">{isVi ? 'Địa điểm làm việc' : 'Work location'}</span>
              <input
                type="text"
                list="midcv-home-locations"
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                placeholder={isVi ? 'Địa điểm (Hà Nội, TP.HCM...)' : 'Location (City, Remote...)'}
                className="w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] midcv-search-input focus:outline-none"
              />
              <datalist id="midcv-home-locations">
                <option value="Hà Nội" />
                <option value="TP. Hồ Chí Minh" />
                <option value="Đà Nẵng" />
                <option value="Cần Thơ" />
                <option value="Hải Phòng" />
                <option value="Remote" />
              </datalist>
            </label>

            <label className="flex items-center gap-2 rounded-lg px-3 py-2 min-w-0 midcv-search-field">
              <BriefcaseBusiness className="h-4 w-4 shrink-0 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <span className="sr-only">{isVi ? 'Ngành nghề' : 'Industry'}</span>
              <select
                value={selectedIndustry}
                onChange={(e) => setSelectedIndustry(e.target.value)}
                className="w-full min-w-0 cursor-pointer bg-transparent text-sm text-[var(--text-primary)] focus:outline-none"
              >
                <option value="" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Tất cả ngành nghề' : 'All industries'}
                </option>
                <optgroup label={isVi ? 'Danh mục nghề nghiệp' : 'Career taxonomy'}>
                  {DISCOVERY_INDUSTRIES.map(({ id }) => <option key={id} value={id}>{translateIndustry(id, locale)}</option>)}
                </optgroup>
                <optgroup label={isVi ? 'Danh mục tin đã đăng' : 'Existing posting categories'}>
                  {LEGACY_INDUSTRIES.map((industry) => <option key={industry} value={industry}>{translateIndustry(industry, locale)}</option>)}
                </optgroup>
              </select>
            </label>

            <button
              type="submit"
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--primary)] px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-[var(--primary-hover)] cursor-pointer shrink-0 whitespace-nowrap"
            >
              <Search className="h-4 w-4" aria-hidden="true" />
              <span>{isVi ? 'Tìm việc làm' : 'Find jobs'}</span>
            </button>
          </form>

          <div className="relative flex flex-wrap items-center gap-2" role="group" aria-label={isVi ? 'Bộ lọc tìm việc' : 'Job search filters'}>
            <button type="button" disabled={!hasFilters} aria-describedby="preset-scope"
              className="inline-flex items-center gap-1.5 rounded-full bg-[var(--primary)] px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
              onClick={() => {
                try {
                  sessionStorage.setItem(SAVED_SEARCH_KEY, JSON.stringify([searchKeyword, selectedLocation, selectedIndustry]));
                  window.dispatchEvent(new Event('midcv:search-saved'));
                  setPresetStatus({ text: isVi ? 'Đã lưu bộ lọc.' : 'Filters saved.' });
                } catch {
                  setPresetStatus({ error: true, text: isVi ? 'Không thể lưu bộ lọc.' : 'Could not save filters.' });
                }
              }}><Bookmark size={14} aria-hidden="true" />{isVi ? 'Lưu bộ lọc' : 'Save filters'}</button>
            {saved && <button type="button"
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-1.5 text-xs hover:bg-[var(--primary-light)]"
              onClick={() => {
                const filters = readSearch(savedSearchSnapshot());
                if (!filters) {
                  setPresetStatus({ error: true, text: isVi ? 'Không thể khôi phục bộ lọc.' : 'Could not restore filters.' });
                  return;
                }
                setSearchKeyword(filters[0]);
                setSelectedLocation(filters[1]);
                setSelectedIndustry(filters[2]);
                setPresetStatus({ text: isVi ? 'Đã khôi phục bộ lọc.' : 'Filters restored.' });
              }}><RotateCcw size={14} aria-hidden="true" />{isVi ? 'Khôi phục' : 'Restore'}</button>}
            {hasFilters && <button type="button" className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-xs hover:bg-[var(--surface)]"
              onClick={() => { setSearchKeyword(''); setSelectedLocation(''); setSelectedIndustry(''); setPresetStatus(null); }}>
              <X size={14} aria-hidden="true" />{isVi ? 'Xóa bộ lọc' : 'Clear filters'}
            </button>}
            <span id="preset-scope" className="text-xs text-[var(--text-secondary)]">{isVi ? 'Lưu trong thẻ này' : 'Saved in this tab'}</span>
            <div role="status" aria-atomic="true"
              className={presetStatus ? `pointer-events-none absolute bottom-full left-0 z-10 mb-2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-xs shadow-sm ${presetStatus.error ? 'text-red-700 dark:text-red-300' : 'text-[var(--heading)]'}` : 'sr-only'}>
              {presetStatus?.text}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">
              {isVi ? 'Tìm nhanh:' : 'Popular:'}
            </span>
            {POPULAR_KEYWORDS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  const params = new URLSearchParams({ keyword: tag });
                  if (selectedLocation.trim()) params.set('location', selectedLocation.trim());
                  if (selectedIndustry) params.set('industry', selectedIndustry);
                  router.push(`/jobs?${params}#job-results`);
                }}
                className="rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--primary)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] dark:hover:text-blue-300 cursor-pointer"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Latest Jobs Section */}
      <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-[var(--heading)] sm:text-2xl">
              {isVi ? 'Việc làm mới nhất' : 'Latest job openings'}
            </h2>
            <p className="mt-1 text-sm text-[var(--text-secondary)]">
              {isVi
                ? 'Danh sách tin tuyển dụng đang mở nhận hồ sơ từ doanh nghiệp.'
                : 'Currently open positions accepting candidate applications.'}
            </p>
          </div>
          <Link
            href={discoveryQuery.size ? `/jobs?${discoveryQuery}` : "/jobs"}
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)] dark:text-blue-400 hover:underline"
          >
            <span>
              {isVi
                ? 'Xem tất cả'
                : 'View all'}
            </span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
        </div>

        <div className="mb-3 flex flex-wrap gap-2" role="group" aria-label={isVi ? 'Khám phá theo nhóm ngành' : 'Explore by industry'}>
          {['', 'IND_TECH', 'IND_MARKETING', 'IND_FINANCE'].map((industry) => (
            <button type="button" key={industry} aria-pressed={industryFilter === industry}
              onClick={() => {
                if (industryFilter === industry) return;
                setFetchError(null);
                setIsLoading(true);
                setIndustryFilter(industry);
              }}
              className="rounded-lg border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm font-medium aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--primary-light)]">
              {industry ? translateIndustry(industry, locale) : (isVi ? 'Mọi nhóm ngành' : 'All groups')}
            </button>
          ))}
        </div>
        <div className="mb-5 flex flex-wrap gap-2">
          {['', 'Hà Nội', 'Hồ Chí Minh', 'Đà Nẵng'].map((location) => (
            <button key={location} type="button" aria-pressed={locationFilter === location}
              onClick={() => {
                if (locationFilter === location) return;
                setFetchError(null);
                setIsLoading(true);
                setLocationFilter(location);
              }}
              className="rounded-full border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm aria-pressed:border-[var(--primary)] aria-pressed:bg-[var(--primary-light)]">
              {location || (isVi ? 'Mọi địa điểm' : 'All locations')}
            </button>
          ))}
          <select aria-label={isVi ? 'Lọc theo ngành' : 'Filter by industry'} value={industryFilter}
            onChange={(event) => {
              setFetchError(null);
              setIsLoading(true);
              setIndustryFilter(event.target.value);
            }}
            className="max-w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 py-2 text-sm">
            <option value="">{isVi ? 'Mọi ngành nghề' : 'All industries'}</option>
            <optgroup label={isVi ? 'Danh mục nghề nghiệp' : 'Career taxonomy'}>
              {DISCOVERY_INDUSTRIES.map(({ id }) => <option key={id} value={id}>{translateIndustry(id, locale)}</option>)}
            </optgroup>
            <optgroup label={isVi ? 'Danh mục tin đã đăng' : 'Existing posting categories'}>
              {LEGACY_INDUSTRIES.map((industry) => <option key={industry} value={industry}>{translateIndustry(industry, locale)}</option>)}
            </optgroup>
          </select>
        </div>
        {isLoading ? (
          <EmptyState
            type="LOADING"
            title={isVi ? 'Đang tải danh sách việc làm...' : 'Loading job listings...'}
            description={isVi ? 'Vui lòng đợi trong giây lát.' : 'Please wait a moment.'}
          />
        ) : fetchError ? (
          <EmptyState
            type="ERROR"
            title={isVi ? 'Không thể tải danh sách việc làm' : 'Unable to load jobs'}
            description={fetchError}
            primaryCtaText={isVi ? 'Thử lại' : 'Retry'}
            onPrimaryCtaClick={loadJobs}
          />
        ) : activeJobs.length > 0 ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
            {activeJobs.slice(0, 6).map((job) => (
              <JobCard
                key={job.id}
                job={job}
                onApplyClick={(selected) => setApplyJob(selected)}
              />
            ))}
          </div>
        ) : (
          <EmptyState
            type="EMPTY"
            title={isVi ? 'Chưa có tin tuyển dụng đang mở' : 'No open jobs available'}
            description={
              isVi
                ? 'Hiện chưa có vị trí nào đang nhận hồ sơ.'
                : 'There are currently no open positions.'
            }
            primaryCtaText={isRecruiter ? (isVi ? 'Đăng tin tuyển dụng' : 'Post a job') : (isVi ? 'Đến danh sách việc làm' : 'Browse jobs')}
            primaryCtaHref={isRecruiter ? '/recruiter/jobs/new' : '/jobs'}
          />
        )}
      </section>

      {/* Role Next-Step Cards */}
      <section className="mx-auto max-w-7xl px-4 pb-12 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-light)] text-[var(--primary)] dark:text-blue-400">
                <FileText className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-bold text-[var(--heading)]">
                {isVi ? 'Dành cho Ứng viên' : 'For Candidates'}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {isVi
                  ? 'Tải lên hoặc tạo CV chuẩn hóa để ứng tuyển nhanh và theo dõi trạng thái hồ sơ.'
                  : 'Upload or build a structured CV to apply faster and track your applications.'}
              </p>
            </div>
            <div>
              <Link
                href={isAuthenticated ? '/candidate/cvs' : '/jobseekers/login'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--heading)] transition-colors hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] dark:hover:text-blue-300"
              >
                <span>{isVi ? 'Quản lý CV của tôi' : 'Manage my CVs'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-6 shadow-xs flex flex-col justify-between gap-4">
            <div className="space-y-2">
              <div className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--primary-light)] text-[var(--primary)] dark:text-blue-400">
                <Building2 className="h-5 w-5" aria-hidden="true" />
              </div>
              <h2 className="text-lg font-bold text-[var(--heading)]">
                {isVi ? 'Dành cho Nhà tuyển dụng' : 'For Recruiters'}
              </h2>
              <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
                {isVi
                  ? 'Đăng tin tuyển dụng, quản lý hồ sơ ứng tuyển và đánh giá ứng viên trên một quy trình thống nhất.'
                  : 'Post job openings, manage candidate applications, and review structured evidence.'}
              </p>
            </div>
            <div>
              <Link
                href={isAuthenticated ? '/recruiter' : '/employers/login'}
                className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-4 py-2.5 text-xs font-semibold text-[var(--heading)] transition-colors hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] dark:hover:text-blue-300"
              >
                <span>{isVi ? 'Vào Cổng Nhà tuyển dụng' : 'Open Recruiter Portal'}</span>
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>

      {applyJob && (
        <QuickApplyModal
          job={applyJob}
          isOpen={true}
          onClose={() => setApplyJob(null)}
        />
      )}
    </div>
  );
}
