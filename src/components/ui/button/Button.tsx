import React, { ReactNode } from 'react';

interface ButtonProps {
  children: ReactNode; // Button text or content
  size?: 'sm' | 'md'; // Button size
  variant?: 'primary' | 'outline'; // Button variant
  startIcon?: ReactNode; // Icon before the text
  endIcon?: ReactNode; // Icon after the text
  onClick?: React.MouseEventHandler<HTMLButtonElement>;
  disabled?: boolean; // Disabled state
  className?: string; // Disabled state
  type?: 'button' | 'submit' | 'reset';
  form?: string;
}

const Button: React.FC<ButtonProps> = ({
  children,
  size = 'md',
  variant = 'primary',
  startIcon,
  endIcon,
  onClick,
  className = '',
  disabled = false,
  type = 'button',
  form,
}) => {
  const isDisabled = Boolean(disabled);

  // Size Classes
  const sizeClasses = {
    sm: 'px-4 py-3 text-sm',
    md: 'px-5 py-3.5 text-sm',
  };

  // Variant Classes
  const variantClasses = {
    primary:
      'bg-brand-primary text-content-on-brand shadow-theme-xs hover:bg-brand-primary-hover disabled:bg-state-disabled disabled:text-content-muted',
    outline:
      'bg-surface-base text-content-secondary ring-1 ring-inset ring-border-strong hover:bg-surface-subtle dark:bg-surface-raised dark:text-content-secondary dark:ring-border-default dark:hover:bg-white/5 dark:hover:text-content-primary',
  };

  return (
    <button
      type={type}
      form={form}
      className={`inline-flex items-center justify-center font-medium gap-2 rounded-lg transition ${className} ${
        sizeClasses[size]
      } ${variantClasses[variant]} ${
        isDisabled ? 'cursor-not-allowed opacity-50' : ''
      }`}
      onClick={onClick}
      disabled={isDisabled}
      suppressHydrationWarning
    >
      {startIcon && <span className="flex items-center">{startIcon}</span>}
      {children}
      {endIcon && <span className="flex items-center">{endIcon}</span>}
    </button>
  );
};

export default Button;
