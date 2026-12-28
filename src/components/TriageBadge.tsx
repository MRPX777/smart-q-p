import React from 'react';
import { TRIAGE_CONFIG } from '../lib/triage';
import type { TriageLevel } from '../types/sqp';

interface TriageBadgeProps {
  level: TriageLevel;
  size?: 'sm' | 'md' | 'lg' | 'tv';
  short?: boolean;
}

export const TriageBadge: React.FC<TriageBadgeProps> = ({
  level,
  size = 'md',
  short = false,
}) => {
  const meta = TRIAGE_CONFIG[level];
  const sizeClass =
    size === 'sm'
      ? 'px-2.5 py-0.5 text-xs'
      : size === 'tv'
      ? 'px-6 py-2 text-lg xl:text-xl'
      : size === 'lg'
      ? 'px-5 py-1.5 text-base'
      : 'px-3.5 py-1 text-sm';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full font-bold tracking-wide whitespace-nowrap ${meta.badgeClass} ${sizeClass}`}
    >
      {short ? meta.shortTh : `${meta.labelTh} / ${meta.labelEn}`}
    </span>
  );
};
