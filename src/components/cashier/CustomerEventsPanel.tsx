'use client';

import FlatpickrDateInput from '@/components/form/FlatpickrDateInput';
import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import {
  createCustomerEvent,
  deleteCustomerEvent,
  listCustomerEvents,
  type CustomerEvent,
} from '@/lib/customers';
import { formatDateForDisplay } from '@/lib/format';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const EVENT_PRESETS = ['Birthday', 'Anniversary', 'Party'] as const;

type EventStatusKind = 'today' | 'upcoming' | 'past';

type CustomerEventsPanelProps = {
  customerId: string;
  accessToken: string;
  compact?: boolean;
  initialEvents?: CustomerEvent[];
  onChanged?: () => void;
};

const todayYmd = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const daysBetween = (fromYmd: string, toYmd: string) => {
  const from = new Date(`${fromYmd}T12:00:00`);
  const to = new Date(`${toYmd}T12:00:00`);
  return Math.round((to.getTime() - from.getTime()) / 86_400_000);
};

const eventStatus = (eventDate: string) => {
  const days = daysBetween(todayYmd(), eventDate.slice(0, 10));
  if (days === 0) return { kind: 'today' as const, label: 'Today' };
  if (days === 1) return { kind: 'upcoming' as const, label: 'Tomorrow' };
  if (days > 1) return { kind: 'upcoming' as const, label: `In ${days} days` };
  if (days === -1) return { kind: 'past' as const, label: 'Yesterday' };
  return { kind: 'past' as const, label: `${Math.abs(days)} days ago` };
};

const statusClass: Record<EventStatusKind, string> = {
  today: 'bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-300',
  upcoming:
    'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  past: 'bg-gray-100 text-gray-600 dark:bg-white/10 dark:text-gray-400',
};

export function parseCustomerEvents(value: unknown): CustomerEvent[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((row) => {
      if (!row || typeof row !== 'object' || Array.isArray(row)) return null;
      const obj = row as Record<string, unknown>;
      const id = typeof obj.id === 'string' ? obj.id : '';
      const name = typeof obj.name === 'string' ? obj.name.trim() : '';
      const eventDate =
        typeof obj.eventDate === 'string' ? obj.eventDate.slice(0, 10) : '';
      if (!id || !name || !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) return null;
      return { ...obj, id, name, eventDate } as CustomerEvent;
    })
    .filter((row): row is CustomerEvent => row !== null);
}

export function nextUpcomingEvent(
  events: CustomerEvent[],
): CustomerEvent | null {
  const today = todayYmd();
  const upcoming = events
    .filter((event) => event.eventDate >= today)
    .sort((a, b) => a.eventDate.localeCompare(b.eventDate));
  return upcoming[0] ?? null;
}

export function previewCustomerEvent(
  events: CustomerEvent[],
): CustomerEvent | null {
  return (
    nextUpcomingEvent(events) ??
    [...events].sort((a, b) => b.eventDate.localeCompare(a.eventDate))[0] ??
    null
  );
}

export default function CustomerEventsPanel({
  customerId,
  accessToken,
  compact = false,
  initialEvents,
  onChanged,
}: CustomerEventsPanelProps) {
  const [events, setEvents] = useState<CustomerEvent[]>(initialEvents ?? []);
  const [isLoading, setIsLoading] = useState(!initialEvents);
  const [isSaving, setIsSaving] = useState(false);
  const [deletingId, setDeletingId] = useState('');
  const [eventName, setEventName] = useState('');
  const [eventDate, setEventDate] = useState('');

  useEffect(() => {
    let cancelled = false;
    void listCustomerEvents(accessToken, customerId)
      .then((rows) => {
        if (!cancelled) setEvents(rows);
      })
      .catch((err) => {
        if (cancelled) return;
        toast.error(
          err instanceof Error
            ? err.message
            : 'Failed to load customer events.',
        );
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accessToken, customerId]);

  const selectedPreset = EVENT_PRESETS.find(
    (preset) => preset.toLowerCase() === eventName.trim().toLowerCase(),
  );

  const groupedEvents = useMemo(() => {
    const upcoming: CustomerEvent[] = [];
    const past: CustomerEvent[] = [];
    for (const event of events) {
      if (eventStatus(event.eventDate).kind === 'past') past.push(event);
      else upcoming.push(event);
    }
    upcoming.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
    past.sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    return { upcoming, past };
  }, [events]);

  const handleAddEvent = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const name = eventName.trim();
    const date = eventDate.trim();
    if (!name) {
      toast.error(
        'Enter an event name, or pick Birthday, Anniversary, or Party.',
      );
      return;
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      toast.error('Pick the date of the event.');
      return;
    }

    setIsSaving(true);
    try {
      const created = await createCustomerEvent(accessToken, customerId, {
        name,
        eventDate: date,
      });
      setEvents((prev) => [...prev, created]);
      setEventName('');
      setEventDate('');
      toast.success(`${name} added.`);
      onChanged?.();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to add customer event.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (row: CustomerEvent) => {
    if (
      !window.confirm(
        `Remove ${row.name} on ${formatDateForDisplay(row.eventDate)}?`,
      )
    ) {
      return;
    }
    setDeletingId(row.id);
    try {
      await deleteCustomerEvent(accessToken, customerId, row.id);
      setEvents((prev) => prev.filter((item) => item.id !== row.id));
      toast.success('Event removed.');
      onChanged?.();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to remove event.',
      );
    } finally {
      setDeletingId('');
    }
  };

  const renderEventRow = (row: CustomerEvent) => {
    const status = eventStatus(row.eventDate);
    const createdByName =
      row.createdBy && typeof row.createdBy === 'object'
        ? row.createdBy.name
        : '';
    return (
      <li
        key={row.id}
        className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50/70 px-3 py-3 dark:border-gray-800 dark:bg-white/3"
      >
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-semibold text-gray-800 dark:text-white/90">
              {row.name}
            </p>
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${statusClass[status.kind]}`}
            >
              {status.label}
            </span>
          </div>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            {formatDateForDisplay(row.eventDate)}
            {createdByName ? ` · added by ${createdByName}` : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleDelete(row)}
          disabled={deletingId === row.id}
          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-white disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
        >
          {deletingId === row.id ? 'Removing...' : 'Remove'}
        </button>
      </li>
    );
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {!compact ? (
        <div>
          <h2 className="text-lg font-semibold text-gray-800 dark:text-white/90">
            Occasions & events
          </h2>
          <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
            Save birthdays, anniversaries, parties, or any custom date for this
            customer. Use the next occurrence date.
          </p>
        </div>
      ) : null}

      <form className="space-y-4" onSubmit={handleAddEvent}>
        <div>
          <p className="mb-2 text-xs font-medium uppercase tracking-wide text-gray-500 dark:text-gray-400">
            Quick add
          </p>
          <div className="flex flex-wrap gap-2">
            {EVENT_PRESETS.map((preset) => {
              const isActive = selectedPreset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => setEventName(preset)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium transition ${
                    isActive
                      ? 'bg-brand-500 text-white shadow-theme-xs'
                      : 'border border-gray-300 bg-white text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-300 dark:hover:bg-gray-800'
                  }`}
                >
                  {preset}
                </button>
              );
            })}
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4">
          <div>
            <Label>Event name</Label>
            <Input
              type="text"
              value={eventName}
              onChange={(changeEvent) => setEventName(changeEvent.target.value)}
              placeholder="Birthday, Anniversary, Party..."
            />
          </div>
          <FlatpickrDateInput
            label="Event date"
            value={eventDate}
            onChange={setEventDate}
            overlay
          />
        </div>

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={isSaving}>
            {isSaving ? 'Adding...' : 'Add event'}
          </Button>
        </div>
      </form>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Loading events...
        </p>
      ) : events.length === 0 ? (
        <div className="rounded-xl border border-dashed border-gray-300 px-4 py-6 text-center text-sm text-gray-500 dark:border-gray-700 dark:text-gray-400">
          No events yet. Pick a type above and add the date.
        </div>
      ) : (
        <div className="space-y-4">
          {groupedEvents.upcoming.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                Upcoming
              </h3>
              <ul className="space-y-2">
                {groupedEvents.upcoming.map(renderEventRow)}
              </ul>
            </div>
          ) : null}
          {groupedEvents.past.length > 0 ? (
            <div className="space-y-2">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-gray-100">
                Past
              </h3>
              <ul className="space-y-2">
                {groupedEvents.past.map(renderEventRow)}
              </ul>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
