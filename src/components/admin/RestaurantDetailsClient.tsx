'use client';

import AppLoader from '@/components/common/AppLoader';
import Button from '@/components/ui/button/Button';
import RestaurantProfileFormFields, {
  type RestaurantProfileFormValues,
} from '@/components/restaurant/RestaurantProfileFormFields';
import {
  getAuthSession,
  getRestaurantDetails,
  ROLE_DASHBOARD_ROUTE,
  updateMyRestaurantProfile,
  type RestaurantDetails,
} from '@/lib/auth';
import {
  isValidOptionalWebsite,
  resolveOptionalUrlForSave,
  WEBSITE_VALIDATION_MESSAGE,
} from '@/lib/restaurant-types';
import {
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from '@/lib/print-templates/restaurant-branding-storage';
import {
  restaurantDetailsToPosSettings,
  saveRestaurantPosSettingsCache,
} from '@/lib/restaurant/restaurant-pos-settings-storage';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type RestaurantFormState = RestaurantProfileFormValues;

const DEFAULT_DETAILS: RestaurantFormState = {
  businessId: 'rispit-downtown-01',
  restaurantType: 'Food Stall',
  businessRegistrationNumber: '—',
  taxId: '—',
  displayName: 'Rispit Downtown',
  logoUrl: '',
  addressLine1: '123 Main Street',
  addressLine2: 'Near Central Market',
  city: 'Colombo',
  province: 'Western',
  postalCode: '00100',
  country: 'Sri Lanka',
  mobileNumber: '+94 775 921 581',
  email: 'contact@rispitdowntown.lk',
  website: 'https://www.rispitdowntown.lk',
  brandColor: '',
  imagePreviewOnPosScreen: true,
  serviceChargeEnabled: false,
  serviceChargeType: 'PERCENTAGE',
  serviceChargeValue: 0,
};

const mapToForm = (
  details: RestaurantDetails | null,
  fallbackId: string,
): RestaurantFormState => {
  if (!details) {
    return {
      ...DEFAULT_DETAILS,
      businessId: fallbackId || DEFAULT_DETAILS.businessId,
    };
  }

  return {
    businessId: details.id || fallbackId || DEFAULT_DETAILS.businessId,
    restaurantType: details.restaurantType || DEFAULT_DETAILS.restaurantType,
    businessRegistrationNumber:
      details.businessRegistrationNumber ||
      details.brn ||
      DEFAULT_DETAILS.businessRegistrationNumber,
    taxId: details.taxId || DEFAULT_DETAILS.taxId,
    displayName: details.displayName || DEFAULT_DETAILS.displayName,
    logoUrl: details.logoUrl || DEFAULT_DETAILS.logoUrl,
    addressLine1: details.addressLine1 || DEFAULT_DETAILS.addressLine1,
    addressLine2: details.addressLine2 || DEFAULT_DETAILS.addressLine2,
    city: details.city || DEFAULT_DETAILS.city,
    province: details.province || DEFAULT_DETAILS.province,
    postalCode: details.postalCode || DEFAULT_DETAILS.postalCode,
    country: details.country || DEFAULT_DETAILS.country,
    mobileNumber: details.mobileNumber || DEFAULT_DETAILS.mobileNumber,
    email: details.email || DEFAULT_DETAILS.email,
    website: details.website || DEFAULT_DETAILS.website,
    brandColor: details.brandColor || '',
    imagePreviewOnPosScreen: details.imagePreviewOnPosScreen ?? true,
    serviceChargeEnabled: details.serviceChargeEnabled ?? false,
    serviceChargeType: details.serviceChargeType || 'PERCENTAGE',
    serviceChargeValue:
      details.serviceChargeValue !== undefined
        ? Number(details.serviceChargeValue)
        : 0,
  };
};

const normalizeMobileDigits = (value: string): string =>
  value.replace(/\D/g, '');

export default function RestaurantDetailsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<RestaurantFormState>(DEFAULT_DETAILS);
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
      if (session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      const restaurantId =
        session.user.restaurantId || DEFAULT_DETAILS.businessId;
      setReady(true);
      setLoading(true);

      try {
        const details = await getRestaurantDetails(session.accessToken);
        setForm(mapToForm(details, restaurantId));
        const branding = restaurantDetailsToBranding(restaurantId, details);
        if (branding) {
          saveRestaurantBrandingCache(branding);
        }
      } catch {
        setForm({ ...DEFAULT_DETAILS, businessId: restaurantId });
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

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

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found.');
      return;
    }

    const trimmedWebsite = form.website.trim();

    if (!isValidOptionalWebsite(trimmedWebsite)) {
      toast.error(WEBSITE_VALIDATION_MESSAGE);
      return;
    }

    const normalizedMobileNumber = normalizeMobileDigits(form.mobileNumber);
    if (
      normalizedMobileNumber.length < 10 ||
      normalizedMobileNumber.length > 15
    ) {
      toast.error('Mobile number must contain 10 to 15 digits.');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        displayName: form.displayName.trim(),
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        city: form.city.trim(),
        province: form.province.trim(),
        postalCode: form.postalCode.trim(),
        country: form.country.trim(),
        mobileNumber: normalizedMobileNumber,
        email: form.email.trim(),
        website: resolveOptionalUrlForSave(trimmedWebsite),
        brandColor: form.brandColor.trim() || null,
        imagePreviewOnPosScreen: form.imagePreviewOnPosScreen,
        serviceChargeEnabled: form.serviceChargeEnabled,
        serviceChargeType: form.serviceChargeType,
        serviceChargeValue: form.serviceChargeValue,
        ...(logoFile
          ? {}
          : { logoUrl: resolveOptionalUrlForSave(form.logoUrl.trim()) }),
      };

      const updated = await updateMyRestaurantProfile(
        session.accessToken,
        payload,
        logoFile ?? undefined,
      );
      if (updated) {
        setForm(mapToForm(updated, form.businessId));
        if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
        setLogoFile(null);
        setLogoObjectUrl(null);
        const branding = restaurantDetailsToBranding(
          session.user.restaurantId,
          updated,
        );
        if (branding) {
          saveRestaurantBrandingCache(branding);
        }
        const posSettings = restaurantDetailsToPosSettings(
          session.user.restaurantId,
          updated,
        );
        if (posSettings) {
          saveRestaurantPosSettingsCache(posSettings);
        }
      }
      toast.success('Restaurant details saved.');
    } catch (err) {
      toast.error(
        err instanceof Error
          ? err.message
          : 'Failed to save restaurant details.',
      );
    } finally {
      setSaving(false);
    }
  };

  if (!ready) return <AppLoader message="Loading restaurant details..." />;
  if (loading) return <AppLoader message="Loading restaurant details..." />;

  return (
    <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white dark:border-gray-800 dark:bg-white/3">
      <div className="sticky top-0 z-20 flex flex-col gap-4 border-b border-gray-200 bg-white/95 px-5 py-4 backdrop-blur-sm dark:border-gray-800 dark:bg-gray-900/95 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="min-w-0">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Restaurant Details
          </h1>
          <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
            Update the public profile shown across POS and reports.
          </p>
        </div>
        <Button
          type="submit"
          form="restaurant-details-form"
          size="sm"
          disabled={saving}
          className="shrink-0"
        >
          {saving ? 'Saving...' : 'Save Restaurant Details'}
        </Button>
      </div>

      <form
        id="restaurant-details-form"
        className="p-5 sm:p-6"
        onSubmit={onSave}
      >
        <RestaurantProfileFormFields
          values={form}
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          logoPreviewSrc={logoPreviewSrc}
          onLogoFileSelect={applyLogoFile}
          showPosSettings
        />
      </form>
    </div>
  );
}
