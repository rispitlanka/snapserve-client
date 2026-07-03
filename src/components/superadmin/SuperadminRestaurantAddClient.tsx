'use client';

import AppLoader from '@/components/common/AppLoader';
import RestaurantProfileFormFields from '@/components/restaurant/RestaurantProfileFormFields';
import Button from '@/components/ui/button/Button';
import {
  createRestaurant,
  getAuthSession,
  ROLE_DASHBOARD_ROUTE,
} from '@/lib/auth';
import {
  WEBSITE_VALIDATION_MESSAGE,
  isValidOptionalWebsite,
  normalizeRestaurantType,
  resolveOptionalUrlForSave,
} from '@/lib/restaurant-types';
import {
  DEFAULT_RESTAURANT_ADD_FORM,
  type SuperadminRestaurantEditForm,
} from '@/lib/superadmin/restaurant-list';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const normalizeMobileDigits = (value: string): string =>
  value.replace(/\D/g, '');

const isValidEmail = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

export default function SuperadminRestaurantAddClient() {
  const router = useRouter();
  const session = getAuthSession();
  const isAuthorized = session?.user.role === 'superadmin';
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<SuperadminRestaurantEditForm>(
    DEFAULT_RESTAURANT_ADD_FORM,
  );
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoObjectUrl, setLogoObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    if (!session) {
      router.replace('/signin');
      return;
    }
    if (session.user.role !== 'superadmin') {
      router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
    }
  }, [router, session]);

  useEffect(() => {
    return () => {
      if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
    };
  }, [logoObjectUrl]);

  const logoPreviewSrc = useMemo(
    () => logoObjectUrl ?? (form.logoUrl.trim() || null),
    [form.logoUrl, logoObjectUrl],
  );

  const applyLogoFile = useCallback(
    (file: File) => {
      if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
      setLogoFile(file);
      setLogoObjectUrl(URL.createObjectURL(file));
    },
    [logoObjectUrl],
  );

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const trimmedId = form.businessId.trim();
    const trimmedName = form.displayName.trim();
    const trimmedRestaurantType = form.restaurantType.trim();
    const trimmedAddress = form.addressLine1.trim();
    const trimmedEmail = form.email.trim();
    const trimmedWebsite = form.website.trim();
    const trimmedBrn = form.businessRegistrationNumber.trim();
    const trimmedTaxId = form.taxId.trim();
    const normalizedMobileNumber = normalizeMobileDigits(form.mobileNumber);

    if (!trimmedId) {
      toast.error('Business ID is required.');
      return;
    }

    if (!trimmedName) {
      toast.error('Display name is required.');
      return;
    }

    if (!trimmedRestaurantType) {
      toast.error('Restaurant type is required.');
      return;
    }

    if (!trimmedAddress) {
      toast.error('Address is required.');
      return;
    }

    if (normalizedMobileNumber && normalizedMobileNumber.length !== 10) {
      toast.error('Mobile number must contain exactly 10 digits.');
      return;
    }

    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      toast.error('Please enter a valid email address.');
      return;
    }

    if (trimmedWebsite && !isValidOptionalWebsite(trimmedWebsite)) {
      toast.error(WEBSITE_VALIDATION_MESSAGE);
      return;
    }

    setSaving(true);
    try {
      const session = getAuthSession();
      if (!session) throw new Error('Session not found');

      await createRestaurant(
        session.accessToken,
        {
          id: trimmedId,
          displayName: trimmedName,
          restaurantType: normalizeRestaurantType(trimmedRestaurantType),
          addressLine1: trimmedAddress,
          addressLine2: form.addressLine2.trim(),
          city: form.city.trim(),
          province: form.province.trim(),
          postalCode: form.postalCode.trim(),
          country: form.country.trim(),
          mobileNumber: normalizedMobileNumber,
          email: trimmedEmail || undefined,
          website: resolveOptionalUrlForSave(trimmedWebsite) ?? undefined,
          businessRegistrationNumber: trimmedBrn || undefined,
          taxId: trimmedTaxId || undefined,
          isActive: form.isActive,
          brandColor: form.brandColor.trim() || null,
          imagePreviewOnPosScreen: form.imagePreviewOnPosScreen,
          serviceChargeEnabled: form.serviceChargeEnabled,
          serviceChargeType: form.serviceChargeType,
          serviceChargeValue: form.serviceChargeValue,
        },
        logoFile ?? undefined,
      );

      toast.success('Restaurant created successfully.');
      router.push('/manage-restaurent');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to create restaurant.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!isAuthorized) {
    return <AppLoader message="Loading..." />;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-4 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 dark:border-gray-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Add Restaurant
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Create a new restaurant profile for POS and reports. Fields marked
            with <span className="text-error-500">*</span> are required.
          </p>
        </div>
        <Button
          type="submit"
          form="superadmin-restaurant-add-form"
          size="sm"
          disabled={saving}
          className="shrink-0"
        >
          {saving ? 'Saving...' : 'Save Restaurant'}
        </Button>
      </div>

      <form
        id="superadmin-restaurant-add-form"
        className="p-5 sm:p-6"
        onSubmit={onSave}
      >
        <RestaurantProfileFormFields
          layout="flat"
          values={form}
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          logoPreviewSrc={logoPreviewSrc}
          onLogoFileSelect={applyLogoFile}
          businessIdAccess="editable"
          restaurantTypeAccess="editable"
          businessRegistrationNumberAccess="editable"
          taxIdAccess="editable"
          isActive={form.isActive}
          onIsActiveChange={(value) =>
            setForm((prev) => ({ ...prev, isActive: value }))
          }
          showRequiredMarks
          showPosSettings
        />
      </form>
    </div>
  );
}
