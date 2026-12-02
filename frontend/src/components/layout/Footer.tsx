'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrandLogo } from '@/components/common/BrandLogo';
import { useLanguage } from '@/context/LanguageContext';

export const Footer: React.FC = () => {
  const pathname = usePathname();
  const { locale } = useLanguage();
  if (pathname === '/login' || pathname === '/register' || pathname?.startsWith('/recruiter') || pathname?.startsWith('/admin')) return null;
  const vi = locale === 'vi';
  return <footer className="mt-auto border-t border-[var(--border)] bg-[var(--surface)] py-10 text-[var(--text-primary)]">
    <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4 lg:px-8">
      <div className="space-y-3">
        <BrandLogo size="md" />
        <p className="max-w-sm text-sm leading-6 text-[var(--text-secondary)]">
          {vi ? 'Nền tảng kết nối ứng viên và nhà tuyển dụng minh bạch theo năng lực.' : 'A platform connecting candidates and recruiters transparently.'}
        </p>
      </div>
      <nav aria-label={vi ? 'Liên kết việc làm' : 'Job links'}>
        <h2 className="mb-3 text-sm font-semibold text-[var(--heading)]">{vi ? 'Việc làm' : 'Jobs'}</h2>
        <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
          <li><Link className="hover:text-[var(--primary)] transition-colors" href="/jobs">{vi ? 'Tìm việc làm' : 'Search jobs'}</Link></li>
          <li><Link className="hover:text-[var(--primary)] transition-colors" href="/help">{vi ? 'Cẩm nang & Trợ giúp' : 'Help & Guides'}</Link></li>
        </ul>
      </nav>
      <nav aria-label={vi ? 'Liên kết ứng viên' : 'Candidate links'}>
        <h2 className="mb-3 text-sm font-semibold text-[var(--heading)]">{vi ? 'Ứng viên' : 'Candidates'}</h2>
        <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
          <li><Link className="hover:text-[var(--primary)] transition-colors" href="/candidate/cvs">{vi ? 'Quản lý CV' : 'CV library'}</Link></li>
          <li><Link className="hover:text-[var(--primary)] transition-colors" href="/candidate/profile">{vi ? 'Hồ sơ cá nhân' : 'Profile'}</Link></li>
        </ul>
      </nav>
      <nav aria-label={vi ? 'Liên kết nhà tuyển dụng' : 'Recruiter links'}>
        <h2 className="mb-3 text-sm font-semibold text-[var(--heading)]">{vi ? 'Nhà tuyển dụng' : 'Recruiters'}</h2>
        <ul className="space-y-2 text-sm text-[var(--text-secondary)]">
          <li><Link className="hover:text-[var(--primary)] transition-colors" href="/recruiter/jobs">{vi ? 'Tin tuyển dụng' : 'Job listings'}</Link></li>
          <li><Link className="hover:text-[var(--primary)] transition-colors" href="/recruiter/company">{vi ? 'Doanh nghiệp' : 'Company'}</Link></li>
        </ul>
      </nav>
    </div>
    <div className="mx-auto mt-8 max-w-7xl border-t border-[var(--border-subtle)] px-4 pt-5 text-xs text-[var(--text-secondary)] sm:px-6 lg:px-8">© {new Date().getFullYear()} midCV</div>
  </footer>;
};
