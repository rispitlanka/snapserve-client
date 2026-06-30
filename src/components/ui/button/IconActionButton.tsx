'use client';

import {
  DocsIcon,
  DownloadIcon,
  EyeIcon,
  PencilIcon,
  PlusIcon,
  TrashBinIcon,
} from '@/icons';
import type { ComponentType } from 'react';

type ActionKind =
  'add' | 'view' | 'edit' | 'delete' | 'print' | 'download' | 'neutral';

type ButtonProps = {
  action: ActionKind;
  label: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: 'button' | 'submit' | 'reset';
  form?: string;
  className?: string;
  styleType?: 'minimal' | 'filled';
};

const iconByAction: Record<
  ActionKind,
  ComponentType<{ className?: string }>
> = {
  add: PlusIcon,
  view: EyeIcon,
  edit: PencilIcon,
  delete: TrashBinIcon,
  print: DocsIcon,
  download: DownloadIcon,
  neutral: EyeIcon,
};

const styleByAction: Record<ActionKind, string> = {
  add: 'text-success-600 dark:text-success-400',
  view: 'text-brand-600 dark:text-brand-400',
  edit: 'text-warning-600 dark:text-warning-400',
  delete: 'text-error-600 dark:text-error-400',
  print: 'text-indigo-600 dark:text-indigo-400',
  download: 'text-cyan-600 dark:text-cyan-400',
  neutral: 'text-gray-600 dark:text-gray-300',
};

export default function IconActionButton({
  action,
  label,
  onClick,
  disabled = false,
  type = 'button',
  form,
  className = '',
  styleType = 'minimal',
}: ButtonProps) {
  const Icon = iconByAction[action];
  const baseStyle =
    styleType === 'filled'
      ? 'inline-flex h-10 w-10 items-center justify-center rounded-lg bg-gray-100 ring-1 ring-black/5 transition-transform duration-150 hover:scale-105 hover:bg-gray-200 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-300/60 dark:bg-white/10 dark:ring-white/10 dark:hover:bg-white/15 dark:focus-visible:ring-brand-500/60'
      : 'inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-200 bg-transparent transition-transform duration-150 hover:scale-105 hover:bg-gray-100 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-brand-300/60 dark:border-gray-700 dark:hover:bg-white/5 dark:focus-visible:ring-brand-500/60';

  return (
    <button
      type={type}
      form={form}
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={`${baseStyle} disabled:cursor-not-allowed disabled:opacity-50 ${styleByAction[action]} ${className}`}
    >
      <Icon className="size-5" />
    </button>
  );
}
