import React, { FC } from 'react';

interface InputProps {
  type?: 'text' | 'number' | 'email' | 'password' | 'date' | 'time' | string;
  id?: string;
  name?: string;
  list?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  pattern?: string;
  autoComplete?: string;
  placeholder?: string;
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onFocus?: (e: React.FocusEvent<HTMLInputElement>) => void;
  onBlur?: (e: React.FocusEvent<HTMLInputElement>) => void;
  className?: string;
  min?: string;
  max?: string;
  step?: number;
  required?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  success?: boolean;
  error?: boolean;
  hint?: string; // Optional hint text
  /**
   * Opt-in only for inputs known to be mutated by browser extensions
   * (e.g. temp-mail / password managers) before React hydrates.
   */
  suppressHydrationWarning?: boolean;
}

const Input: FC<InputProps> = ({
  type = 'text',
  id,
  name,
  list,
  inputMode,
  pattern,
  autoComplete,
  placeholder,
  value,
  defaultValue,
  onChange,
  onFocus,
  onBlur,
  className = '',
  min,
  max,
  step,
  required = false,
  disabled = false,
  readOnly = false,
  success = false,
  error = false,
  hint,
  suppressHydrationWarning = false,
}) => {
  // Determine input styles based on state (disabled, success, error)
  let inputClasses = `h-11 w-full rounded-lg border appearance-none px-4 py-2.5 text-sm shadow-theme-xs placeholder:text-content-muted focus:outline-hidden focus:ring-3 dark:bg-surface-base dark:text-content-primary dark:placeholder:text-content-muted dark:focus:border-border-focus ${className}`;

  // Add styles for the different states
  if (disabled) {
    inputClasses += ` text-content-muted border-border-default cursor-not-allowed dark:bg-surface-raised dark:text-content-muted dark:border-border-default`;
  } else if (error) {
    inputClasses += ` text-feedback-negative border-feedback-negative focus:ring-3 focus:ring-feedback-negative/10 dark:text-feedback-negative dark:border-feedback-negative`;
  } else if (success) {
    inputClasses += ` text-feedback-positive border-feedback-positive focus:ring-feedback-positive/10 focus:border-feedback-positive dark:text-feedback-positive dark:border-feedback-positive`;
  } else {
    inputClasses += ` bg-surface-base text-content-primary border-border-strong focus:border-border-focus focus:ring-3 focus:ring-brand-primary/10 dark:border-border-default dark:bg-surface-base dark:text-content-primary dark:focus:border-border-focus`;
  }

  return (
    <div className="relative">
      <input
        type={type}
        id={id}
        name={name}
        list={list}
        inputMode={inputMode}
        pattern={pattern}
        autoComplete={autoComplete}
        placeholder={placeholder}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
        onFocus={onFocus}
        onBlur={onBlur}
        min={min}
        max={max}
        step={step}
        required={required}
        disabled={disabled}
        readOnly={readOnly}
        className={inputClasses}
        suppressHydrationWarning={suppressHydrationWarning}
      />

      {/* Optional Hint Text */}
      {hint && (
        <p
          className={`mt-1.5 text-xs ${
            error
              ? 'text-error-500'
              : success
                ? 'text-success-500'
                : 'text-gray-500'
          }`}
        >
          {hint}
        </p>
      )}
    </div>
  );
};

export default Input;
