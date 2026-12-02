'use client';

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Job } from '@/types';
import { fetchJobs } from '@/lib/api';
import { isJobExpired } from '@/lib/jobDeadline';
import { JobCard } from '@/components/jobs/JobCard';
import { QuickApplyModal } from '@/components/application/QuickApplyModal';
import { EmptyState } from '@/components/common/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { Search, MapPin, BriefcaseBusiness, ChevronRight, ArrowRight, FileText, Building2 } from 'lucide-react';

const POPULAR_KEYWORDS = ['Java', 'ReactJS', 'NodeJS', 'Frontend', 'Backend', 'DevOps'];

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

  const loadJobs = () => {
    setIsLoading(true);
    setFetchError(null);
    fetchJobs()
      .then((result) => {
        setJobs(result);
      })
      .catch((error: unknown) => {
        setFetchError(
          error instanceof Error
            ? error.message
            : isVi
              ? 'Không thể tải danh sách việc làm.'
              : 'Could not load job listings.',
        );
      })
      .finally(() => {
        setIsLoading(false);
      });
  };

  useEffect(() => {
    let active = true;
    fetchJobs()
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
  }, [isVi]);

  const activeJobs = useMemo(
    () => jobs.filter((job) => job.status === 'PUBLISHED' && !isJobExpired(job.applicationDeadline)),
    [jobs],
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
    router.push(qs ? `/jobs?${qs}` : '/jobs');
  };

  const isRecruiter = isAuthenticated && user?.role === 'RECRUITER';

  return (
    <div className="min-h-screen bg-[var(--background)] text-[var(--text-primary)] transition-colors">
      {/* Search & Short Intro */}
      <section className="border-b border-[var(--border)] bg-[var(--surface)] px-4 py-10 sm:px-6 sm:py-12 lg:px-8">
        <div className="mx-auto max-w-5xl space-y-6">
          <div className="max-w-2xl space-y-2">
            <h1 className="text-2xl font-bold tracking-tight text-[var(--heading)] sm:text-3xl lg:text-4xl">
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

          <form
            onSubmit={handleSearchSubmit}
            className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-2.5 shadow-sm flex flex-col gap-2.5 lg:flex-row lg:items-center"
          >
            <label className="flex flex-1 items-center gap-2.5 rounded-lg px-3 py-2 focus-within:bg-[var(--primary-light)]/40">
              <Search className="h-4 w-4 shrink-0 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <span className="sr-only">{isVi ? 'Từ khóa việc làm' : 'Job keyword'}</span>
              <input
                type="text"
                placeholder={isVi ? 'Vị trí tuyển dụng, kỹ năng, công ty...' : 'Job title, skill, company...'}
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                className="w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
              />
            </label>

            <div className="hidden h-7 w-px bg-[var(--border)] lg:block" aria-hidden="true" />

            <label className="flex items-center gap-2 rounded-lg px-3 py-2 lg:w-52 focus-within:bg-[var(--primary-light)]/40">
              <MapPin className="h-4 w-4 shrink-0 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
              <span className="sr-only">{isVi ? 'Địa điểm làm việc' : 'Work location'}</span>
              <input
                type="text"
                list="midcv-home-locations"
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                placeholder={isVi ? 'Địa điểm (Hà Nội, TP.HCM...)' : 'Location (City, Remote...)'}
                className="w-full min-w-0 bg-transparent text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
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

            <div className="hidden h-7 w-px bg-[var(--border)] lg:block" aria-hidden="true" />

            <label className="flex items-center gap-2 rounded-lg px-3 py-2 lg:w-52 focus-within:bg-[var(--primary-light)]/40">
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
                <option value="Technology" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Công nghệ thông tin' : 'Technology'}
                </option>
                <option value="Marketing" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  Marketing
                </option>
                <option value="Design" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Thiết kế' : 'Design'}
                </option>
                <option value="Finance" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Tài chính' : 'Finance'}
                </option>
                <option value="HR" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Nhân sự' : 'Human Resources'}
                </option>
                <option value="Sales" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Kinh doanh' : 'Sales'}
                </option>
                <option value="OTHER" className="bg-[var(--surface)] text-[var(--text-primary)]">
                  {isVi ? 'Ngành nghề khác' : 'Other'}
                </option>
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

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="font-medium text-[var(--text-secondary)]">
              {isVi ? 'Tìm nhanh:' : 'Popular:'}
            </span>
            {POPULAR_KEYWORDS.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => router.push(`/jobs?keyword=${encodeURIComponent(tag)}`)}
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
            href="/jobs"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--primary)] dark:text-blue-400 hover:underline"
          >
            <span>
              {isVi
                ? `Xem tất cả${activeJobs.length > 0 ? ` (${activeJobs.length})` : ''}`
                : `View all${activeJobs.length > 0 ? ` (${activeJobs.length})` : ''}`}
            </span>
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </Link>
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
                href="/candidate/cvs"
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
                href="/recruiter"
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
