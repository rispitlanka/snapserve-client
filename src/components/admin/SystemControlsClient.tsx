'use client';

import AppLoader from '@/components/common/AppLoader';
import {
  statusToggleButtonClass,
  statusToggleButtonKnobClass,
} from '@/components/common/StatusToggleControl';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import {
  getAuthSession,
  getLoyaltySettings,
  ROLE_DASHBOARD_ROUTE,
  updateLoyaltySettings,
} from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

const DECIMAL_INPUT_RE = /^\d*\.?\d{0,2}$/;

export default function SystemControlsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [margin, setMargin] = useState('0');
  const [percentage, setPercentage] = useState('0');

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setReady(true);
      setLoading(true);
      try {
        const settings = await getLoyaltySettings(session.accessToken);
        setEnabled(settings.enabled);
        setMargin(String(settings.margin));
        setPercentage(String(settings.percentage));
      } catch (err) {
        toast.error(
          err instanceof Error
            ? err.message
            : 'Failed to load loyalty settings.',
        );
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();

    const marginNum = Number(margin);
    const percentageNum = Number(percentage);

    if (enabled) {
      if (!Number.isFinite(marginNum) || marginNum < 0) {
        toast.error('Enter a valid loyalty margin.');
        return;
      }
      if (!Number.isFinite(percentageNum) || percentageNum < 0) {
        toast.error('Enter a valid loyalty percentage.');
        return;
      }
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    setSaving(true);
    try {
      const updated = await updateLoyaltySettings(session.accessToken, {
        loyaltyEnabled: enabled,
        loyaltyMargin: marginNum,
        loyaltyPercentage: percentageNum,
      });
      setEnabled(updated.enabled);
      setMargin(String(updated.margin));
      setPercentage(String(updated.percentage));
      toast.success('Loyalty settings updated.');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to update loyalty settings.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return <AppLoader message="Loading settings..." />;

  const showInitialSettingsLoader =
    loading && margin === '0' && percentage === '0';
  if (showInitialSettingsLoader) {
    return <AppLoader message="Loading settings..." />;
  }

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
        Loyality
      </h1>

      <form className="mt-6 space-y-5" onSubmit={onSave} noValidate>
        <div className="max-w-md">
          <div className="flex flex-col gap-1.5">
            <Label>Enable Loyalty</Label>
            <div className="flex h-[42px] items-center justify-between rounded-lg border border-gray-200 px-3 dark:border-gray-700">
              <span className="text-sm font-medium text-gray-800 dark:text-white/90">
                Status
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={enabled}
                onClick={() => setEnabled((prev) => !prev)}
                className={statusToggleButtonClass(enabled)}
              >
                <span className={statusToggleButtonKnobClass(enabled)} />
              </button>
            </div>
          </div>
        </div>

        {enabled ? (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <Label>Loyalty Margin</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={margin}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === '' || DECIMAL_INPUT_RE.test(next))
                    setMargin(next);
                }}
                placeholder="0.00"
                disabled={loading || saving}
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <Label>Loyalty Percentage</Label>
              <Input
                type="text"
                inputMode="decimal"
                value={percentage}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next === '' || DECIMAL_INPUT_RE.test(next))
                    setPercentage(next);
                }}
                placeholder="0.00"
                disabled={loading || saving}
              />
            </div>
          </div>
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={loading || saving}>
            {saving ? 'Saving...' : 'Save settings'}
          </Button>
        </div>
      </form>
    </div>
  );
}
