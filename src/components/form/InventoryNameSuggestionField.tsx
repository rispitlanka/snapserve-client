'use client';

import Input from '@/components/form/input/InputField';
import { useMemo, useState } from 'react';

export type InventoryNameSuggestion = {
  id: string;
  name: string;
  hint?: string;
};

type InventoryNameSuggestionFieldProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  suggestions: InventoryNameSuggestion[];
  placeholder?: string;
  className?: string;
  required?: boolean;
  emptyMessage?: string;
  duplicateMessage?: string;
  maxSuggestions?: number;
  compact?: boolean;
  excludeName?: string;
};

export default function InventoryNameSuggestionField({
  id,
  value,
  onChange,
  suggestions,
  placeholder,
  className,
  required = false,
  emptyMessage = 'No matching names found.',
  duplicateMessage = 'A record with this name already exists.',
  maxSuggestions = 8,
  compact = false,
  excludeName,
}: InventoryNameSuggestionFieldProps) {
  const [isOpen, setIsOpen] = useState(false);

  const filteredSuggestions = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (!query) return [];
    return suggestions
      .filter((item) => item.name.trim().toLowerCase().includes(query))
      .slice(0, maxSuggestions);
  }, [maxSuggestions, suggestions, value]);

  const hasExactMatch = useMemo(() => {
    const query = value.trim().toLowerCase();
    if (!query) return false;
    if (excludeName && excludeName.trim().toLowerCase() === query) return false;
    return suggestions.some((item) => item.name.trim().toLowerCase() === query);
  }, [excludeName, suggestions, value]);

  return (
    <div>
      <div className="relative">
        <Input
          id={id}
          type="text"
          autoComplete="off"
          value={value}
          onFocus={() => setIsOpen(true)}
          onBlur={() => {
            window.setTimeout(() => setIsOpen(false), 120);
          }}
          onChange={(event) => {
            onChange(event.target.value);
            setIsOpen(true);
          }}
          placeholder={placeholder}
          className={className}
          required={required}
        />
        {isOpen && value.trim() ? (
          <div className="absolute z-30 mt-2 w-full overflow-hidden rounded-xl border border-gray-200 bg-white shadow-lg dark:border-gray-700 dark:bg-gray-900">
            {filteredSuggestions.length > 0 ? (
              <div
                className={`overflow-y-auto py-1 ${compact ? 'max-h-36' : 'max-h-64'}`}
              >
                {filteredSuggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className="flex w-full items-center justify-between px-3 py-2 text-left text-sm text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
                    onMouseDown={(event) => {
                      event.preventDefault();
                      onChange(item.name);
                      setIsOpen(false);
                    }}
                  >
                    <span className="truncate">{item.name}</span>
                    {item.hint ? (
                      <span className="ml-3 shrink-0 text-xs text-gray-400">
                        {item.hint}
                      </span>
                    ) : null}
                  </button>
                ))}
              </div>
            ) : (
              <div className="px-3 py-2 text-sm text-gray-500 dark:text-gray-400">
                {emptyMessage}
              </div>
            )}
          </div>
        ) : null}
      </div>
      {hasExactMatch ? (
        <p className="mt-1 text-sm text-amber-600 dark:text-amber-400">
          {duplicateMessage}
        </p>
      ) : null}
    </div>
  );
}
