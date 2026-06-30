'use client';

import type { ChangeEvent } from 'react';

export const statusBadgeClass = (active: boolean) =>
  active
    ? 'bg-success-50 text-success-700 dark:bg-success-500/10 dark:text-success-400'
    : 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-300';

export const statusToggleTrackClass = (active: boolean) =>
  `relative inline-block h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ease-in-out peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500/40 peer-disabled:opacity-50 ${
    active ? 'bg-brand-500' : 'bg-gray-200 dark:bg-white/15'
  }`;

export const statusToggleKnobClass = (active: boolean) =>
  `pointer-events-none absolute left-0.5 top-0.5 h-5 w-5 rounded-full bg-white shadow transition duration-200 ease-in-out ${
    active ? 'translate-x-5' : 'translate-x-0'
  }`;

export const statusToggleButtonClass = (active: boolean, disabled?: boolean) =>
  `relative inline-flex h-6 w-11 shrink-0 rounded-full transition-colors duration-200 ease-in-out focus:outline-hidden focus:ring-2 focus:ring-brand-500/40 focus:ring-offset-2 dark:focus:ring-offset-gray-900 ${
    active ? 'bg-brand-500' : 'bg-gray-200 dark:bg-white/15'
  } ${disabled ? 'cursor-not-allowed opacity-50' : 'cursor-pointer'}`;

export const statusToggleButtonKnobClass = (active: boolean) =>
  `pointer-events-none inline-block h-5 w-5 translate-y-0.5 rounded-full bg-white shadow transition duration-200 ease-in-out ${
    active ? 'translate-x-5' : 'translate-x-0.5'
  }`;

type StatusToggleControlProps = {
  checked: boolean;
  disabled?: boolean;
  busy?: boolean;
  onChange: (checked: boolean) => void;
  showBadge?: boolean;
  showOnOffLabel?: boolean;
  ariaLabel?: string;
};

export default function StatusToggleControl({
  checked,
  disabled = false,
  busy = false,
  onChange,
  showBadge = true,
  showOnOffLabel = true,
  ariaLabel,
}: StatusToggleControlProps) {
  const isDisabled = disabled || busy;

  const handleChange = (event: ChangeEvent<HTMLInputElement>) => {
    onChange(event.target.checked);
  };

  return (
    <div className="inline-flex flex-wrap items-center gap-3">
      {showBadge ? (
        <span
          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${statusBadgeClass(checked)}`}
        >
          {checked ? 'Active' : 'Inactive'}
        </span>
      ) : null}
      <label
        className={`inline-flex items-center gap-2 ${isDisabled ? 'cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <input
          type="checkbox"
          className="peer sr-only"
          checked={checked}
          disabled={isDisabled}
          onChange={handleChange}
          aria-label={ariaLabel ?? (checked ? 'Active' : 'Inactive')}
        />
        <span className={statusToggleTrackClass(checked)}>
          <span className={statusToggleKnobClass(checked)} />
        </span>
        {showOnOffLabel ? (
          <span className="text-xs text-gray-600 dark:text-gray-400">
            {busy ? 'Updating...' : checked ? 'On' : 'Off'}
          </span>
        ) : null}
      </label>
    </div>
  );
}
