import React from 'react';

type BadgeVariant = 'light' | 'solid';
type BadgeSize = 'sm' | 'md';
type BadgeColor =
  'primary' | 'success' | 'error' | 'warning' | 'info' | 'light' | 'dark';

interface BadgeProps {
  variant?: BadgeVariant; // Light or solid variant
  size?: BadgeSize; // Badge size
  color?: BadgeColor; // Badge color
  startIcon?: React.ReactNode; // Icon at the start
  endIcon?: React.ReactNode; // Icon at the end
  children: React.ReactNode; // Badge content
}

const Badge: React.FC<BadgeProps> = ({
  variant = 'light',
  color = 'primary',
  size = 'md',
  startIcon,
  endIcon,
  children,
}) => {
  const baseStyles =
    'inline-flex items-center px-2.5 py-0.5 justify-center gap-1 rounded-full font-medium';

  // Define size styles
  const sizeStyles = {
    sm: 'text-theme-xs', // Smaller padding and font size
    md: 'text-sm', // Default padding and font size
  };

  // Define color styles for variants
  const variants = {
    light: {
      primary:
        'bg-brand-primary-soft text-brand-primary dark:bg-brand-primary/15 dark:text-brand-primary',
      success: 'bg-feedback-positive-surface text-feedback-positive',
      error: 'bg-feedback-negative-surface text-feedback-negative',
      warning: 'bg-feedback-caution-surface text-feedback-caution',
      info: 'bg-feedback-informative-surface text-feedback-informative',
      light: 'bg-surface-subtle text-content-secondary',
      dark: 'bg-content-tertiary text-content-on-brand dark:bg-white/5 dark:text-content-primary',
    },
    solid: {
      primary: 'bg-brand-primary text-content-on-brand',
      success: 'bg-feedback-positive text-content-on-brand',
      error: 'bg-feedback-negative text-content-on-brand',
      warning: 'bg-feedback-caution text-content-on-brand',
      info: 'bg-feedback-informative text-content-on-brand',
      light:
        'bg-state-inactive text-content-on-brand dark:bg-white/5 dark:text-content-secondary',
      dark: 'bg-content-secondary text-content-on-brand dark:bg-content-primary dark:text-surface-app',
    },
  };

  // Get styles based on size and color variant
  const sizeClass = sizeStyles[size];
  const colorStyles = variants[variant][color];

  return (
    <span className={`${baseStyles} ${sizeClass} ${colorStyles}`}>
      {startIcon && <span className="mr-1">{startIcon}</span>}
      {children}
      {endIcon && <span className="ml-1">{endIcon}</span>}
    </span>
  );
};

export default Badge;
