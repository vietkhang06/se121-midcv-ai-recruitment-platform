'use client';

import { useEffect, useRef } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ChevronDown } from 'lucide-react';
import { useLanguage } from '@/context/LanguageContext';
import { translateIndustry } from '@/lib/i18n';

interface JobNavigationProps {
  active: boolean;
  candidate: boolean;
  mobile?: boolean;
  onNavigate?: () => void;
}

const industries = ['IND_TECH', 'IND_MARKETING', 'IND_DESIGN', 'IND_FINANCE', 'IND_HR', 'IND_SALES', 'IND_LOGISTICS'];

export function JobNavigation({ active, candidate, mobile, onNavigate }: JobNavigationProps) {
  const { locale } = useLanguage();
  const vi = locale === 'vi';
  const disclosure = useRef<HTMLDetailsElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const pathname = usePathname();



  useEffect(() => {
    const element = disclosure.current;
    if (!element) return;
    element.open = false;

    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !element.contains(event.target)) element.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && element.open && element.contains(document.activeElement)) {
        element.open = false;
        trigger.current?.focus();
        event.stopPropagation();
      }
    };
    document.addEventListener('pointerdown', dismiss);
    element.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', dismiss);
      element.removeEventListener('keydown', escape);
    };
  }, [pathname]);

  const sections = [
    {
      label: vi ? 'Tìm và theo dõi' : 'Find and track',
      links: [
        { href: '/jobs', label: vi ? 'Tất cả việc làm' : 'All jobs' },
        ...(candidate ? [
          { href: '/candidate/account?tab=saved', label: vi ? 'Việc làm đã lưu' : 'Saved jobs' },
          { href: '/candidate/applications', label: vi ? 'Việc đã ứng tuyển' : 'My applications' },
          { href: '/candidate/account?tab=jobs', label: vi ? 'Việc theo tiêu chí của bạn' : 'Jobs by your preferences' },
        ] : []),
      ],
    },
    {
      label: vi ? 'Theo vị trí' : 'By role',
      links: ['Backend', 'Frontend', 'Marketing', 'Sales', 'Logistics'].map((label) => ({
        label, href: `/jobs?keyword=${encodeURIComponent(label)}`,
      })),
    },
    {
      label: vi ? 'Theo ngành' : 'By industry',
      links: industries.map((industry) => ({
        href: `/jobs?industry=${industry}`, label: translateIndustry(industry, locale),
      })),
    },
  ];

  return (
    <details ref={disclosure} className="group">
      <summary ref={trigger} className={`flex cursor-pointer list-none items-center gap-1 rounded-xl px-3 py-2 hover:bg-[var(--primary-light)] [&::-webkit-details-marker]:hidden ${active ? 'bg-[var(--primary-light)] font-semibold' : ''}`}>
        {vi ? 'Việc làm' : 'Jobs'}
        <ChevronDown aria-hidden="true" className="size-4 group-open:rotate-180" />
      </summary>
      <div className={mobile
        ? 'grid max-h-[55vh] gap-3 overflow-y-auto p-3'
        : 'absolute inset-x-4 top-full z-50 mx-auto grid w-auto max-w-3xl grid-cols-3 gap-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-5 shadow-xl'}>
        {sections.map(({ label, links }) => (
          <div key={label} className="min-w-0 whitespace-normal">
            <p className="mb-1 px-2 text-xs font-semibold text-[var(--text-secondary)]">{label}</p>
            {links.map((link) => (
              <Link key={link.href} href={link.href}
                onClick={() => {
                  if (disclosure.current) disclosure.current.open = false;
                  onNavigate?.();
                }}
                className="block rounded-lg px-2 py-2 text-sm hover:bg-[var(--primary-light)] focus-visible:outline-2 focus-visible:outline-[var(--primary)]">
                {link.label}
              </Link>
            ))}
          </div>
        ))}
      </div>
    </details>
  );
}
