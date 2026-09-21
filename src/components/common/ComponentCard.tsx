import React from 'react';

interface ComponentCardProps {
  title: string;
  children: React.ReactNode;
  className?: string; // Additional custom classes for styling
  desc?: string; // Description text
}

const ComponentCard: React.FC<ComponentCardProps> = ({
  title,
  children,
  className = '',
  desc = '',
}) => {
  return (
    <div
      className={`rounded-2xl border border-border-default bg-surface-base ${className}`}
    >
      {/* Card Header */}
      <div className="px-6 py-5">
        <h3 className="text-base font-medium text-content-primary">{title}</h3>
        {desc && <p className="mt-1 text-sm text-content-tertiary">{desc}</p>}
      </div>

      {/* Card Body */}
      <div className="border-t border-border-subtle p-4 sm:p-6">
        <div className="space-y-6">{children}</div>
      </div>
    </div>
  );
};

export default ComponentCard;
