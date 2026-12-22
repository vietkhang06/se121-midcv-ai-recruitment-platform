'use client';

import React, { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { Job } from '@/types';
import { TAXONOMY_INDUSTRIES } from '@/lib/taxonomyCatalog';
import { fetchCandidateProfile, fetchJobCatalog } from '@/lib/api';
import { isJobExpired } from '@/lib/jobDeadline';
import { JobCard } from '@/components/jobs/JobCard';
import { QuickApplyModal } from '@/components/application/QuickApplyModal';
import { EmptyState } from '@/components/common/EmptyState';
import { useAuth } from '@/context/AuthContext';
import { useLanguage } from '@/context/LanguageContext';
import { SALARY_PERIODS, translateIndustry, translateSeniority, translateWorkMode } from '@/lib/i18n';
import {
  SlidersHorizontal,
  RotateCcw,
  Search,
  MapPin,
  X,
} from 'lucide-react';

const VALID_INDUSTRIES = [
  ...TAXONOMY_INDUSTRIES.filter(({ active }) => active).map(({ id }) => id),
  'Technology', 'Marketing', 'Design', 'Finance', 'HR', 'Sales', 'OTHER',
];

const SALARY_CURRENCIES = ['VND', 'USD', 'EUR', 'GBP', 'JPY', 'CNY', 'KRW', 'SGD', 'AUD', 'CAD'];

function readJobFilters(params: URLSearchParams) {
  const industry = params.getAll('industry');
  const sector = params.get('sector');
  const currency = params.get('salaryCurrency') ?? 'VND';
  const period = params.get('salaryPeriod') ?? 'MONTH';
  const minimum = Number(params.get('minSalary') ?? 0);
  return {
    keyword: params.get('keyword') ?? '',
    location: params.get('location') ?? '',
    sectors: [...new Set([...industry, ...(sector ? [sector] : [])])].filter((value) => VALID_INDUSTRIES.includes(value)),
    modes: params.getAll('mode'),
    levels: params.getAll('level'),
    skill: params.get('skill') ?? '',
    minSalary: Number.isFinite(minimum) && minimum > 0 ? minimum : 0,
    currency: SALARY_CURRENCIES.includes(currency) ? currency : 'VND',
    period: (Object.hasOwn(SALARY_PERIODS, period) ? period : 'MONTH') as keyof typeof SALARY_PERIODS,
    sort: params.get('sort') === 'salary_high' ? 'salary_high' : 'newest',
  };
}

export default function JobsPage() {
  return (
    <Suspense fallback={<div className="min-h-[50vh] bg-[var(--background)]" aria-busy="true" />}>
      <JobsPageContent />
    </Suspense>
  );
}

function JobsPageContent() {
  const { user, isAuthenticated } = useAuth();
  const { locale } = useLanguage();
  const isVi = locale === 'vi';
  const isCandidate = isAuthenticated && user?.role === 'CANDIDATE';
  const searchParams = useSearchParams();

  const [jobs, setJobs] = useState<Job[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [fetchError, setFetchError] = useState(false);
  const [profileFetchError, setProfileFetchError] = useState(false);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isMobileFilterOpen, setIsMobileFilterOpen] = useState(false);

  const urlKey = searchParams.toString();
  const filters = useMemo(() => readJobFilters(new URLSearchParams(urlKey)), [urlKey]);
  const [searchKeyword, setSearchKeyword] = useState(filters.keyword);
  const [locationKeyword, setLocationKeyword] = useState(filters.location);
  const [selectedSectors, setSelectedSectors] = useState(filters.sectors);
  const [selectedModes, setSelectedModes] = useState(filters.modes);
  const [selectedLevels, setSelectedLevels] = useState(filters.levels);
  const [minSalary, setMinSalary] = useState(filters.minSalary);
  const [salaryCurrencyFilter, setSalaryCurrencyFilter] = useState(filters.currency);
  const [salaryPeriodFilter, setSalaryPeriodFilter] = useState(filters.period);
  const [skillFilter, setSkillFilter] = useState(filters.skill);
  const [onlyTargetIndustries, setOnlyTargetIndustries] = useState<boolean>(false);
  const [candidateIndustries, setCandidateIndustries] = useState<string[]>([]);
  const [candidateLocation, setCandidateLocation] = useState<string>('');
  const [prioritizeProfileLocation, setPrioritizeProfileLocation] = useState<boolean>(false);

  const [sortBy, setSortBy] = useState(filters.sort);
  const [applyJob, setApplyJob] = useState<Job | null>(null);

  const [prevUrlKey, setPrevUrlKey] = useState(urlKey);
  if (prevUrlKey !== urlKey) {
    setPrevUrlKey(urlKey);
    setSearchKeyword(filters.keyword);
    setLocationKeyword(filters.location);
    setSelectedSectors(filters.sectors);
    setSelectedModes(filters.modes);
    setSelectedLevels(filters.levels);
    setMinSalary(filters.minSalary);
    setSalaryCurrencyFilter(filters.currency);
    setSalaryPeriodFilter(filters.period);
    setSkillFilter(filters.skill);
    setSortBy(filters.sort);
  }

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      const recognized = ['keyword', 'location', 'industry', 'sector', 'mode', 'level', 'skill', 'minSalary', 'salaryCurrency', 'salaryPeriod', 'sort'];
      for (const key of recognized) params.delete(key);
      if (searchKeyword.trim()) params.set('keyword', searchKeyword.trim());
      if (locationKeyword.trim()) params.set('location', locationKeyword.trim());
      if (skillFilter.trim()) params.set('skill', skillFilter.trim());
      for (const industry of selectedSectors) params.append('industry', industry);
      for (const mode of selectedModes) params.append('mode', mode);
      for (const level of selectedLevels) params.append('level', level);
      if (minSalary > 0) params.set('minSalary', String(minSalary));
      if (salaryCurrencyFilter !== 'VND') params.set('salaryCurrency', salaryCurrencyFilter);
      if (salaryPeriodFilter !== 'MONTH') params.set('salaryPeriod', salaryPeriodFilter);
      if (sortBy !== 'newest') params.set('sort', sortBy);
      if (params.toString() !== new URLSearchParams(window.location.search).toString()) {
        params.delete('page');
        window.history.replaceState(null, '', params.size ? `/jobs?${params}` : '/jobs');
      }
    }, 450);
    return () => window.clearTimeout(timer);
  }, [searchKeyword, locationKeyword, skillFilter, selectedSectors, selectedModes, selectedLevels,
    minSalary, salaryCurrencyFilter, salaryPeriodFilter, sortBy]);

  const [serverSearch, setServerSearch] = useState({ query: searchKeyword, location: locationKeyword });
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setServerSearch((current) =>
        current.query === searchKeyword && current.location === locationKeyword
          ? current
          : { query: searchKeyword, location: locationKeyword },
      );
    }, 300);
    return () => window.clearTimeout(timer);
  }, [searchKeyword, locationKeyword]);

  // Close mobile filter sheet on Escape
  useEffect(() => {
    if (!isMobileFilterOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsMobileFilterOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isMobileFilterOpen]);

  const requestJobs = useCallback(
    () =>
      Promise.allSettled([
        fetchJobCatalog(serverSearch.query, serverSearch.location),
        isCandidate ? fetchCandidateProfile() : Promise.resolve(null),
      ]),
    [isCandidate, serverSearch],
  );

  const applyJobResults = useCallback((requests: Awaited<ReturnType<typeof requestJobs>>) => {
    const [jobsResult, profileResult] = requests;

    if (jobsResult.status === 'fulfilled') {
      setJobs(
        jobsResult.value.filter(
          (job) => job.status === 'PUBLISHED' && !isJobExpired(job.applicationDeadline),
        ),
      );
      setFetchError(false);
    } else {
      setFetchError(true);
    }

    if (profileResult.status === 'fulfilled') {
      const profile = profileResult.value;
      setCandidateIndustries(
        profile?.targetIndustries?.length
          ? profile.targetIndustries
          : profile?.targetIndustry
            ? [profile.targetIndustry]
            : [],
      );
      setCandidateLocation(profile?.location?.trim() ?? '');
      setProfileFetchError(false);
    } else {
      setProfileFetchError(true);
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    let isActive = true;
    void requestJobs().then((requests) => {
      if (isActive) applyJobResults(requests);
    });
    return () => {
      isActive = false;
    };
  }, [applyJobResults, requestJobs, loadAttempt]);

  // Only a submitted home search asks to jump. Typing in filters must retain focus.
  useEffect(() => {
    if (isLoading || window.location.hash !== '#job-results') return;
    const results = document.getElementById('job-results');
    if (!results) return;
    if (window.matchMedia('(max-width: 767px)').matches) {
      results.focus({ preventScroll: true });
      results.scrollIntoView({ block: 'start' });
    }
    window.history.replaceState(window.history.state, '', location.pathname + location.search);
  }, [isLoading]);

  const retryJobs = () => {
    setFetchError(false);
    setIsLoading(true);
    setLoadAttempt((previous) => previous + 1);
  };

  const filteredJobs = useMemo(() => {
    let result = [...jobs];

    if (searchKeyword.trim()) {
      const k = searchKeyword.toLowerCase().trim();
      result = result.filter(
        (j) =>
          (j.title && j.title.toLowerCase().includes(k)) ||
          (j.description && j.description.toLowerCase().includes(k)) ||
          (j.companyName && j.companyName.toLowerCase().includes(k)) ||
          j.requirements?.some((requirement) => requirement.skillName.toLowerCase().includes(k)),
      );
    }

    if (locationKeyword.trim()) {
      const l = locationKeyword.toLowerCase().trim();
      result = result.filter((j) => j.location && j.location.toLowerCase().includes(l));
    }

    if (selectedSectors.length > 0) {
      result = result.filter(
        (j) =>
          j.industry &&
          selectedSectors.some((sec) => sec.toLowerCase() === (j.industryOther ? 'OTHER' : j.industry).toLowerCase()),
      );
    }

    if (onlyTargetIndustries && candidateIndustries.length > 0) {
      result = result.filter((j) =>
        candidateIndustries.some(
          (ci) =>
            j.industry.toLowerCase().includes(ci.toLowerCase()) ||
            ci.toLowerCase().includes(j.industry.toLowerCase()),
        ),
      );
    }

    if (prioritizeProfileLocation && candidateLocation.trim()) {
      const savedLocation = candidateLocation.toLocaleLowerCase();
      result = result.filter((j) =>
        (j.location || '').toLocaleLowerCase().includes(savedLocation),
      );
    }

    if (selectedModes.length > 0) {
      result = result.filter((j) =>
        selectedModes.some((mode) => j.employmentType.toLowerCase().includes(mode.toLowerCase())),
      );
    }

    if (selectedLevels.length > 0) {
      result = result.filter((j) =>
        selectedLevels.some((lvl) => j.seniority.toLowerCase().includes(lvl.toLowerCase())),
      );
    }

    if (minSalary > 0) {
      result = result.filter(
        (j) =>
          (j.salaryCurrency || 'VND') === salaryCurrencyFilter &&
          (j.salaryPeriod || 'MONTH') === salaryPeriodFilter &&
          j.salaryMode !== 'STIPEND' &&
          (j.salaryMax ?? j.salaryMin ?? -1) >= minSalary,
      );
    }

    if (skillFilter.trim()) {
      const sf = skillFilter.toLowerCase().trim();
      result = result.filter(
        (j) =>
          j.requirements &&
          j.requirements.some(
            (req) =>
              req.skillName.toLowerCase().includes(sf) ||
              (req.description && req.description.toLowerCase().includes(sf)),
          ),
      );
    }

    if (sortBy === 'salary_high') {
      const comparableAmount = (job: Job) => (
        (job.salaryCurrency || 'VND') === salaryCurrencyFilter
        && (job.salaryPeriod || 'MONTH') === salaryPeriodFilter
        && job.salaryMode !== 'STIPEND'
      ) ? (job.salaryMax ?? job.salaryMin ?? -1) : -1;
      result.sort((a, b) => comparableAmount(b) - comparableAmount(a));
    }

    return result;
  }, [
    jobs,
    searchKeyword,
    locationKeyword,
    selectedSectors,
    onlyTargetIndustries,
    candidateIndustries,
    prioritizeProfileLocation,
    candidateLocation,
    selectedModes,
    selectedLevels,
    minSalary,
    salaryCurrencyFilter,
    salaryPeriodFilter,
    skillFilter,
    sortBy,
  ]);

  const handleClearAll = () => {
    setSearchKeyword('');
    setLocationKeyword('');
    setSelectedSectors([]);
    setSelectedModes([]);
    setSelectedLevels([]);
    setMinSalary(0);
    setSalaryCurrencyFilter('VND');
    setSalaryPeriodFilter('MONTH');
    setSortBy('newest');
    setSkillFilter('');
    setOnlyTargetIndustries(false);
    setPrioritizeProfileLocation(false);
  };

  const toggleItem = (list: string[], setList: (v: string[]) => void, item: string) => {
    if (list.includes(item)) {
      setList(list.filter((x) => x !== item));
    } else {
      setList([...list, item]);
    }
  };

  const activeFilters = useMemo(() => {
    const chips: { key: string; label: string; onRemove: () => void }[] = [];
    if (searchKeyword.trim()) {
      chips.push({
        key: 'keyword',
        label: `${isVi ? 'Từ khóa' : 'Keyword'}: ${searchKeyword.trim()}`,
        onRemove: () => setSearchKeyword(''),
      });
    }
    if (locationKeyword.trim()) {
      chips.push({
        key: 'location',
        label: `${isVi ? 'Địa điểm' : 'Location'}: ${locationKeyword.trim()}`,
        onRemove: () => setLocationKeyword(''),
      });
    }
    if (skillFilter.trim()) {
      chips.push({
        key: 'skill',
        label: `${isVi ? 'Kỹ năng' : 'Skill'}: ${skillFilter.trim()}`,
        onRemove: () => setSkillFilter(''),
      });
    }
    selectedSectors.forEach((sec) => {
      chips.push({
        key: `sector-${sec}`,
        label: translateIndustry(sec, locale),
        onRemove: () => setSelectedSectors((prev) => prev.filter((x) => x !== sec)),
      });
    });
    selectedModes.forEach((mode) => {
      chips.push({
        key: `mode-${mode}`,
        label: translateWorkMode(mode, locale),
        onRemove: () => setSelectedModes((prev) => prev.filter((x) => x !== mode)),
      });
    });
    selectedLevels.forEach((lvl) => {
      chips.push({
        key: `lvl-${lvl}`,
        label: translateSeniority(lvl, locale),
        onRemove: () => setSelectedLevels((prev) => prev.filter((x) => x !== lvl)),
      });
    });
    if (minSalary > 0) {
      const formatted = new Intl.NumberFormat(isVi ? 'vi-VN' : 'en-US', {
        style: 'currency',
        currency: salaryCurrencyFilter,
      }).format(minSalary);
      chips.push({
        key: 'salary',
        label: `${isVi ? 'Lương từ' : 'Min salary'}: ${formatted}/${SALARY_PERIODS[salaryPeriodFilter][locale]}`,
        onRemove: () => setMinSalary(0),
      });
    }
    if (onlyTargetIndustries) {
      chips.push({
        key: 'target-industries',
        label: isVi ? 'Ngành mục tiêu của tôi' : 'My target industries',
        onRemove: () => setOnlyTargetIndustries(false),
      });
    }
    if (prioritizeProfileLocation) {
      chips.push({
        key: 'profile-location',
        label: isVi ? 'Theo địa điểm hồ sơ' : 'Profile location',
        onRemove: () => setPrioritizeProfileLocation(false),
      });
    }
    return chips;
  }, [
    searchKeyword,
    locationKeyword,
    skillFilter,
    selectedSectors,
    selectedModes,
    selectedLevels,
    minSalary,
    salaryCurrencyFilter,
    salaryPeriodFilter,
    onlyTargetIndustries,
    prioritizeProfileLocation,
    isVi,
    locale,
  ]);

  const activeFiltersCount = activeFilters.length;

  const filterSections = (
    <div className="space-y-5">
      {/* Candidate Target Industries Recommendation Toggle */}
      {candidateIndustries.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--primary-light)]/60 p-3 space-y-1">
          <label className="flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={onlyTargetIndustries}
              onChange={(e) => setOnlyTargetIndustries(e.target.checked)}
              className="rounded"
            />
            <span className="text-xs font-semibold text-[var(--heading)]">
              {isVi ? 'Ưu tiên ngành nghề mục tiêu' : 'My target industries'}
            </span>
          </label>
          <p className="text-[11px] text-[var(--text-secondary)] pl-5">
            {candidateIndustries.map((ind) => translateIndustry(ind, locale)).join(', ')}
          </p>
        </div>
      )}

      {profileFetchError && (
        <p
          role="alert"
          className="rounded-xl border border-[var(--warning)]/30 bg-[var(--warning-bg)] px-3 py-2 text-xs text-[var(--warning)]"
        >
          {isVi ? 'Không tải được gợi ý theo hồ sơ.' : 'Candidate recommendations could not be loaded.'}
        </p>
      )}

      {isCandidate &&
        (candidateLocation ? (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-3">
            <label className="flex cursor-pointer items-start gap-2.5">
              <input
                type="checkbox"
                checked={prioritizeProfileLocation}
                onChange={(event) => setPrioritizeProfileLocation(event.target.checked)}
                className="mt-0.5"
              />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-[var(--heading)]">
                  {isVi ? 'Theo địa điểm hồ sơ' : 'Match profile location'}
                </span>
                <span className="mt-0.5 block text-[11px] text-[var(--text-secondary)]">
                  {candidateLocation}
                </span>
              </span>
            </label>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-secondary)] p-3 text-[11px] leading-5 text-[var(--text-secondary)]">
            {isVi
              ? 'Cập nhật địa điểm trong hồ sơ ứng viên để lọc nhanh theo khu vực của bạn.'
              : 'Add a location to your candidate profile for location suggestions.'}
          </div>
        ))}

      {/* Required Skill Filter */}
      <div className="space-y-1.5">
        <label className="block text-xs font-semibold text-[var(--heading)]">
          {isVi ? 'Kỹ năng yêu cầu' : 'Required skills'}
        </label>
        <input
          type="text"
          placeholder={isVi ? 'Ví dụ: React, TypeScript, Docker...' : 'e.g. React, TypeScript, Docker...'}
          value={skillFilter}
          onChange={(e) => setSkillFilter(e.target.value)}
          className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-xs text-[var(--text-primary)] midcv-search-input focus:border-[var(--input-focus-border)] focus:outline-none"
        />
      </div>

      {/* Industry Sector Filter */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
        <span className="block text-xs font-semibold text-[var(--heading)]">
          {isVi ? 'Ngành nghề' : 'Industry'}
        </span>
        <div className="space-y-2 text-xs text-[var(--text-primary)]">
          {VALID_INDUSTRIES.map((sector) => (
            <label
              key={sector}
              className="flex items-center gap-2 cursor-pointer hover:text-[var(--primary)] select-none"
            >
              <input
                type="checkbox"
                checked={selectedSectors.includes(sector)}
                onChange={() => toggleItem(selectedSectors, setSelectedSectors, sector)}
                className="rounded cursor-pointer"
              />
              <span>{translateIndustry(sector, locale)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Employment Mode */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
        <span className="block text-xs font-semibold text-[var(--heading)]">
          {isVi ? 'Hình thức làm việc' : 'Work mode'}
        </span>
        <div className="space-y-2 text-xs text-[var(--text-primary)]">
          {['Remote', 'Hybrid', 'Full-time', 'Contract'].map((mode) => (
            <label
              key={mode}
              className="flex items-center gap-2 cursor-pointer hover:text-[var(--primary)] select-none"
            >
              <input
                type="checkbox"
                checked={selectedModes.includes(mode)}
                onChange={() => toggleItem(selectedModes, setSelectedModes, mode)}
                className="rounded cursor-pointer"
              />
              <span>{translateWorkMode(mode, locale)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Experience Level */}
      <div className="space-y-2 border-t border-[var(--border-subtle)] pt-4">
        <span className="block text-xs font-semibold text-[var(--heading)]">
          {isVi ? 'Cấp bậc' : 'Seniority'}
        </span>
        <div className="space-y-2 text-xs text-[var(--text-primary)]">
          {['Junior', 'Mid', 'Senior', 'Lead'].map((lvl) => (
            <label
              key={lvl}
              className="flex items-center gap-2 cursor-pointer hover:text-[var(--primary)] select-none"
            >
              <input
                type="checkbox"
                checked={selectedLevels.includes(lvl)}
                onChange={() => toggleItem(selectedLevels, setSelectedLevels, lvl)}
                className="rounded cursor-pointer"
              />
              <span>{translateSeniority(lvl, locale)}</span>
            </label>
          ))}
        </div>
      </div>

      {/* Salary Range Slider */}
      <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-[var(--heading)]">
            {isVi ? 'Mức lương tối thiểu' : 'Minimum salary'}
          </span>
          <span className="font-semibold text-[var(--primary)] dark:text-blue-400">
            {minSalary > 0
              ? `${new Intl.NumberFormat(isVi ? 'vi-VN' : 'en-US', {
                  style: 'currency',
                  currency: salaryCurrencyFilter,
                }).format(minSalary)}${'/' + SALARY_PERIODS[salaryPeriodFilter][locale]}`
              : isVi
                ? 'Tất cả'
                : 'Any'}
          </span>
        </div>
        <label className="block text-xs text-[var(--text-secondary)]">
          {isVi ? 'Đơn vị tiền tệ' : 'Currency'}
          <select
            value={salaryCurrencyFilter}
            onChange={(e) => setSalaryCurrencyFilter(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-xs text-[var(--text-primary)] midcv-search-input focus:border-[var(--input-focus-border)] focus:outline-none"
          >
            {SALARY_CURRENCIES.map(
              (code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ),
            )}
          </select>
        </label>
        <label className="block text-xs text-[var(--text-secondary)]">
          {isVi ? 'Kỳ trả lương' : 'Pay period'}
          <select value={salaryPeriodFilter} onChange={event => setSalaryPeriodFilter(event.target.value as typeof salaryPeriodFilter)}
            className="mt-1 w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-xs">
            {Object.entries(SALARY_PERIODS).map(([code, labels]) => <option key={code} value={code}>{labels[locale]}</option>)}
          </select>
        </label>
        <input type="number" min={0} step="any" inputMode="decimal" value={minSalary || ''}
          onChange={event => setMinSalary(Math.max(0, event.target.valueAsNumber || 0))}
          aria-label={isVi ? 'Mức lương tối thiểu' : 'Minimum salary'}
          className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-xs"
        />
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[var(--background)] py-6 sm:py-8 text-[var(--text-primary)] transition-colors">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 space-y-6">
        {/* Page Header + Inline Quick Search */}
        <section className="rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[var(--heading)] sm:text-3xl">
                {isVi ? 'Danh sách việc làm' : 'Job Listings'}
              </h1>
              <p className="mt-1 text-sm text-[var(--text-secondary)]">
                {isVi
                  ? 'Tìm kiếm theo từ khóa, địa điểm và tiêu chí phù hợp với bạn.'
                  : 'Search by keyword, location, and criteria that fit your profile.'}
              </p>
            </div>

            <div className="flex items-center gap-2.5 self-start sm:self-auto">
              {/* Mobile Filter Trigger */}
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(true)}
                className="lg:hidden inline-flex items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--heading)] hover:bg-[var(--primary-light)] hover:text-[var(--primary-hover)] transition-colors cursor-pointer"
              >
                <SlidersHorizontal className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <span>{isVi ? 'Bộ lọc' : 'Filters'}</span>
                {activeFiltersCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--primary)] px-1.5 text-[11px] font-bold text-white">
                    {activeFiltersCount}
                  </span>
                )}
              </button>

              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                aria-label={isVi ? 'Sắp xếp kết quả' : 'Sort results'}
                className="rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-xs font-medium text-[var(--text-primary)] focus:border-[var(--input-focus-border)] focus:outline-none"
              >
                <option value="newest">{isVi ? 'Mới nhất trước' : 'Newest first'}</option>
                <option value="salary_high">{isVi ? 'Lương cao đến thấp' : 'Highest salary'}</option>
              </select>
            </div>
          </div>

          {/* Keyword & Location Search Bar */}
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="midcv-search-field relative flex items-center rounded-xl">
              <Search className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                type="text"
                value={searchKeyword}
                onChange={(e) => setSearchKeyword(e.target.value)}
                placeholder={isVi ? 'Từ khóa chức danh, kỹ năng, công ty...' : 'Job title, skill, company...'}
                aria-label={isVi ? 'Từ khóa tìm kiếm' : 'Search keyword'}
                className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] py-2.5 pl-9 pr-8 text-sm text-[var(--text-primary)] midcv-search-input"
              />
              {searchKeyword && (
                <button
                  type="button"
                  onClick={() => setSearchKeyword('')}
                  aria-label={isVi ? 'Xóa từ khóa' : 'Clear keyword'}
                  className="absolute right-2.5 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--heading)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            <div className="midcv-search-field relative flex items-center rounded-xl">
              <MapPin className="pointer-events-none absolute left-3 h-4 w-4 text-[var(--text-muted)]" aria-hidden="true" />
              <input
                type="text"
                value={locationKeyword}
                onChange={(e) => setLocationKeyword(e.target.value)}
                placeholder={isVi ? 'Địa điểm (Hà Nội, TP.HCM, Remote...)' : 'Location (City, Remote...)'}
                aria-label={isVi ? 'Địa điểm tìm kiếm' : 'Search location'}
                className="w-full rounded-xl border border-[var(--input-border)] bg-[var(--input-bg)] py-2.5 pl-9 pr-8 text-sm text-[var(--text-primary)] midcv-search-input"
              />
              {locationKeyword && (
                <button
                  type="button"
                  onClick={() => setLocationKeyword('')}
                  aria-label={isVi ? 'Xóa địa điểm' : 'Clear location'}
                  className="absolute right-2.5 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--heading)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>

          {/* Active Filters & Result Count Bar */}
          <div id="job-results" tabIndex={-1} role="region" aria-label={isVi ? 'Kết quả tìm việc' : 'Job results'} className="scroll-mt-24 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border-subtle)] pt-3">
            <p role="status" aria-atomic="true" className="text-xs font-medium text-[var(--text-secondary)]">
              {isLoading ? (
                <span>{isVi ? 'Đang tìm kiếm việc làm...' : 'Searching jobs...'}</span>
              ) : (
                <span>
                  {isVi ? 'Hiển thị' : 'Showing'}{' '}
                  <strong className="font-semibold text-[var(--heading)]">{filteredJobs.length}</strong>{' '}
                  {isVi ? 'trên' : 'of'} {jobs.length} {isVi ? 'việc làm' : 'jobs'}
                </span>
              )}
            </p>

            {activeFiltersCount > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                {activeFilters.map((chip) => (
                  <span
                    key={chip.key}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] bg-[var(--primary-light)] px-2.5 py-1 text-xs font-medium text-[var(--primary-hover)] dark:text-blue-300"
                  >
                    <span>{chip.label}</span>
                    <button
                      type="button"
                      onClick={chip.onRemove}
                      aria-label={`${isVi ? 'Xóa bộ lọc' : 'Remove filter'} ${chip.label}`}
                      className="rounded hover:opacity-75 cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold text-[var(--primary)] dark:text-blue-400 hover:bg-[var(--primary-light)] transition-colors cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{isVi ? 'Xóa tất cả bộ lọc' : 'Clear all'}</span>
                </button>
              </div>
            )}
          </div>
        </section>

        {/* Main 2-Column Layout */}
        <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
          {/* Desktop Sidebar Filters */}
          <aside className="hidden lg:block lg:col-span-4 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xs space-y-5">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] pb-3">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[var(--primary)] dark:text-blue-400" aria-hidden="true" />
                <h2 className="text-sm font-bold text-[var(--heading)]">
                  {isVi ? 'Bộ lọc' : 'Filters'}
                </h2>
                {activeFiltersCount > 0 && (
                  <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--primary)] px-1.5 text-[11px] font-bold text-white">
                    {activeFiltersCount}
                  </span>
                )}
              </div>

              {activeFiltersCount > 0 && (
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] dark:text-blue-400 hover:underline cursor-pointer"
                >
                  <RotateCcw className="h-3 w-3" aria-hidden="true" />
                  <span>{isVi ? 'Xóa tất cả' : 'Reset'}</span>
                </button>
              )}
            </div>

            {filterSections}
          </aside>

          {/* Job Listings Results */}
          <main className="lg:col-span-8 space-y-4">
            {isLoading ? (
              <EmptyState
                type="LOADING"
                title={isVi ? 'Đang tải danh sách việc làm...' : 'Loading jobs...'}
                description={isVi ? 'Vui lòng đợi trong giây lát.' : 'Please wait a moment.'}
              />
            ) : fetchError ? (
              <EmptyState
                type="ERROR"
                title={isVi ? 'Không thể tải danh sách việc làm' : 'Unable to load job listings'}
                description={isVi ? 'Vui lòng thử tải lại.' : 'Please try reloading the job listings.'}
                primaryCtaText={isVi ? 'Thử lại' : 'Retry'}
                onPrimaryCtaClick={retryJobs}
              />
            ) : jobs.length === 0 ? (
              <EmptyState
                type="EMPTY"
                title={isVi ? 'Chưa có việc làm' : 'No jobs available'}
                description={
                  isVi
                    ? 'Hiện tại chưa có vị trí tuyển dụng nào đang mở trên hệ thống.'
                    : 'There are currently no open positions on the platform.'
                }
                primaryCtaText={user?.role === 'RECRUITER' ? (isVi ? 'Tạo tin tuyển dụng' : 'Post a Job') : undefined}
                primaryCtaHref={user?.role === 'RECRUITER' ? '/recruiter/jobs/new' : undefined}
              />
            ) : filteredJobs.length > 0 ? (
              filteredJobs.map((job) => (
                <JobCard
                  key={job.id}
                  job={job}
                  onApplyClick={(selected) => setApplyJob(selected)}
                />
              ))
            ) : (
              <EmptyState
                type="NO_MATCH"
                title={isVi ? 'Không tìm thấy việc làm phù hợp' : 'No matching jobs found'}
                description={
                  isVi
                    ? 'Không có việc làm nào khớp với bộ lọc hiện tại. Hãy thử xóa bớt tiêu chí lọc.'
                    : 'No jobs match your current filters. Try clearing or adjusting some filters.'
                }
                primaryCtaText={isVi ? 'Xóa tất cả bộ lọc' : 'Clear all filters'}
                onPrimaryCtaClick={handleClearAll}
              />
            )}
          </main>
        </div>
      </div>

      {/* Mobile Filter Drawer */}
      {isMobileFilterOpen && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label={isVi ? 'Bộ lọc việc làm' : 'Job filters'}>
          <div
            className="fixed inset-0 bg-[var(--overlay)]"
            onClick={() => setIsMobileFilterOpen(false)}
          />
          <div className="fixed inset-y-0 right-0 flex w-full max-w-sm flex-col bg-[var(--surface)] shadow-xl border-l border-[var(--border)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[var(--primary)]" aria-hidden="true" />
                <h2 className="text-base font-bold text-[var(--heading)]">
                  {isVi ? 'Bộ lọc' : 'Filters'}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                aria-label={isVi ? 'Đóng bộ lọc' : 'Close filters'}
                className="rounded-xl p-1.5 text-[var(--text-secondary)] hover:bg-[var(--primary-light)] hover:text-[var(--heading)] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">{filterSections}</div>

            <div className="flex items-center justify-between gap-3 border-t border-[var(--border)] bg-[var(--surface)] px-5 py-3.5">
              <button
                type="button"
                onClick={handleClearAll}
                className="rounded-xl border border-[var(--border)] px-4 py-2.5 text-xs font-semibold text-[var(--text-primary)] hover:bg-[var(--surface-secondary)] cursor-pointer"
              >
                {isVi ? 'Xóa bộ lọc' : 'Reset'}
              </button>
              <button
                type="button"
                onClick={() => setIsMobileFilterOpen(false)}
                className="flex-1 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-xs font-semibold text-white hover:bg-[var(--primary-hover)] cursor-pointer"
              >
                {isVi
                  ? `Xem ${filteredJobs.length} kết quả`
                  : `Show ${filteredJobs.length} results`}
              </button>
            </div>
          </div>
        </div>
      )}

      {applyJob && (
        <QuickApplyModal
          isOpen={!!applyJob}
          onClose={() => setApplyJob(null)}
          job={applyJob}
        />
      )}
    </div>
  );
}
