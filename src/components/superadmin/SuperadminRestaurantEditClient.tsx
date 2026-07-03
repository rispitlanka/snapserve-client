'use client';

import AppLoader from '@/components/common/AppLoader';
import RestaurantProfileFormFields from '@/components/restaurant/RestaurantProfileFormFields';
import Button from '@/components/ui/button/Button';
import {
  getAuthSession,
  ROLE_DASHBOARD_ROUTE,
  updateRestaurantDetails,
} from '@/lib/auth';
import {
  restaurantToEditForm,
  loadSuperadminRestaurantById,
  type SuperadminRestaurant,
  type SuperadminRestaurantEditForm,
} from '@/lib/superadmin/restaurant-list';
import {
  WEBSITE_VALIDATION_MESSAGE,
  isValidOptionalWebsite,
  normalizeRestaurantType,
  resolveOptionalUrlForSave,
} from '@/lib/restaurant-types';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

const normalizeMobileDigits = (value: string): string =>
  value.replace(/\D/g, '');

type SuperadminRestaurantEditClientProps = {
  restaurantId: string;
};

export default function SuperadminRestaurantEditClient({
  restaurantId,
}: SuperadminRestaurantEditClientProps) {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [restaurant, setRestaurant] = useState<SuperadminRestaurant | null>(
    null,
  );
  const [form, setForm] = useState<SuperadminRestaurantEditForm | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoObjectUrl, setLogoObjectUrl] = useState<string | null>(null);

  useEffect(() => {
    return () => {
      if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
    };
  }, [logoObjectUrl]);

  useEffect(() => {
    const init = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }
      if (session.user.role !== 'superadmin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setReady(true);
      setLoading(true);

      try {
        const loaded = await loadSuperadminRestaurantById(
          session.accessToken,
          restaurantId,
        );
        if (!loaded) {
          toast.error('Restaurant not found.');
          router.replace('/manage-restaurent');
          return;
        }

        setRestaurant(loaded);
        setForm(restaurantToEditForm(loaded));
      } catch (err) {
        toast.error(
          err instanceof Error ? err.message : 'Failed to load restaurant.',
        );
        router.replace('/manage-restaurent');
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [restaurantId, router]);

  const logoPreviewSrc = useMemo(
    () => logoObjectUrl ?? (form?.logoUrl.trim() || null),
    [form?.logoUrl, logoObjectUrl],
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
    if (saving || !form || !restaurant) return;

    const trimmedDisplayName = form.displayName.trim();
    const trimmedRestaurantType = form.restaurantType.trim();
    const trimmedWebsite = form.website.trim();
    const normalizedMobileNumber = normalizeMobileDigits(form.mobileNumber);

    if (!trimmedDisplayName) {
      toast.error('Display name is required.');
      return;
    }

    if (
      normalizedMobileNumber.length < 10 ||
      normalizedMobileNumber.length > 15
    ) {
      toast.error('Mobile number must contain 10 to 15 digits.');
      return;
    }

    if (!isValidOptionalWebsite(trimmedWebsite)) {
      toast.error(WEBSITE_VALIDATION_MESSAGE);
      return;
    }

    setSaving(true);
    try {
      const session = getAuthSession();
      if (!session) throw new Error('Session not found');

      await updateRestaurantDetails(
        session.accessToken,
        restaurant.restaurantId,
        {
          displayName: trimmedDisplayName,
          restaurantType: normalizeRestaurantType(trimmedRestaurantType),
          addressLine1: form.addressLine1.trim(),
          addressLine2: form.addressLine2.trim(),
          city: form.city.trim(),
          province: form.province.trim(),
          postalCode: form.postalCode.trim(),
          country: form.country.trim(),
          mobileNumber: normalizedMobileNumber,
          email: form.email.trim(),
          website: resolveOptionalUrlForSave(trimmedWebsite),
          businessRegistrationNumber: form.businessRegistrationNumber.trim(),
          taxId: form.taxId.trim(),
          isActive: form.isActive,
          brandColor: form.brandColor.trim() || null,
          imagePreviewOnPosScreen: form.imagePreviewOnPosScreen,
          serviceChargeEnabled: form.serviceChargeEnabled,
          serviceChargeType: form.serviceChargeType,
          serviceChargeValue: form.serviceChargeValue,
          ...(logoFile
            ? {}
            : { logoUrl: resolveOptionalUrlForSave(form.logoUrl.trim()) }),
        },
        logoFile ?? undefined,
      );

      toast.success('Restaurant updated successfully.');
      router.push('/manage-restaurent');
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : 'Failed to update restaurant.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!ready || loading || !form) {
    return <AppLoader message="Loading restaurant..." />;
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-4 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 dark:border-gray-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Edit Restaurant
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Update restaurant profile details for POS and reports.
          </p>
        </div>
        <Button
          type="submit"
          form="superadmin-restaurant-edit-form"
          size="sm"
          disabled={saving}
          className="shrink-0"
        >
          {saving ? 'Saving...' : 'Save Restaurant'}
        </Button>
      </div>

      <form
        id="superadmin-restaurant-edit-form"
        className="p-5 sm:p-6"
        onSubmit={onSave}
      >
        <RestaurantProfileFormFields
          layout="flat"
          values={form}
          onChange={(patch) =>
            setForm((prev) => (prev ? { ...prev, ...patch } : prev))
          }
          logoPreviewSrc={logoPreviewSrc}
          onLogoFileSelect={applyLogoFile}
          restaurantTypeAccess="editable"
          businessRegistrationNumberAccess="editable"
          taxIdAccess="editable"
          isActive={form.isActive}
          onIsActiveChange={(value) =>
            setForm((prev) => (prev ? { ...prev, isActive: value } : prev))
          }
          showPosSettings
        />
      </form>
    </div>
  );
}
