'use client';

import React from 'react';
import Link from 'next/link';

interface BrandLogoProps {
  href?: string;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  showIcon?: boolean;
  tagline?: string;
  className?: string;
  onClick?: () => void;
}

export const BrandLogo: React.FC<BrandLogoProps> = ({
  href = '/',
  size = 'md',
  tagline,
  className = '',
  onClick,
}) => {
  const sizeClasses = {
    sm: 'text-lg',
    md: 'text-2xl',
    lg: 'text-3xl',
    xl: 'text-4xl',
  };

  const noWrapStyle: React.CSSProperties = {
    whiteSpace: 'nowrap',
    overflowWrap: 'normal',
    wordBreak: 'normal',
    flexShrink: 0,
  };

  const content = (
    <div
      data-retro-brand="true"
      className={`inline-flex shrink-0 items-center font-bold tracking-tight select-none cursor-pointer ${className}`}
      onClick={onClick}
    >
      <div className="flex shrink-0 flex-col">
        <span
          className={`inline-flex shrink-0 flex-nowrap items-baseline whitespace-nowrap font-sans font-extrabold ${sizeClasses[size]} tracking-[-0.04em] leading-none`}
          style={{
            ...noWrapStyle,
            width: 'max-content',
            maxWidth: 'none',
          }}
        >
          <span
            className="shrink-0 whitespace-nowrap text-[var(--heading)] transition-colors duration-200"
            style={noWrapStyle}
          >
            mid
          </span>
          <span
            className="shrink-0 whitespace-nowrap text-[var(--primary)] dark:text-blue-400 transition-colors duration-200"
            style={noWrapStyle}
          >
            CV
          </span>
        </span>

        {tagline && (
          <span className="mt-1 block text-[11px] font-normal tracking-tight leading-tight text-[var(--text-secondary)]">
            {tagline}
          </span>
        )}
      </div>
    </div>
  );

  if (href) {
    return (
      <Link
        href={href}
        className="inline-flex shrink-0 rounded-xl focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--border)]"
      >
        {content}
      </Link>
    );
  }

  return content;
};