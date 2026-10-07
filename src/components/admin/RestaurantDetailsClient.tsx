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
import { canonicalizeSriLankaLocation } from '@/lib/location/sri-lanka-provinces';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type RestaurantFormState = RestaurantProfileFormValues & {
  deliveryLat: number | null;
  deliveryLng: number | null;
};

const EMPTY_FORM_STATE: RestaurantFormState = {
  businessId: '',
  restaurantType: '',
  businessRegistrationNumber: '',
  taxId: '',
  displayName: '',
  logoUrl: '',
  addressLine1: '',
  addressLine2: '',
  city: '',
  province: '',
  postalCode: '',
  country: '',
  mobileNumber: '',
  email: '',
  website: '',
  brandColor: '',
  imagePreviewOnPosScreen: true,
  serviceChargeEnabled: false,
  serviceChargeType: 'PERCENTAGE',
  serviceChargeValue: 0,
  defaultBillPrintType: 'HARDCOPY',
  deliveryLat: null,
  deliveryLng: null,
};

const mapToForm = (
  details: RestaurantDetails | null,
  fallbackId: string,
): RestaurantFormState => {
  if (!details) {
    return {
      ...EMPTY_FORM_STATE,
      businessId: fallbackId,
    };
  }

  const location = canonicalizeSriLankaLocation(
    details.country ?? '',
    details.province ?? '',
    details.city ?? '',
  );

  return {
    businessId: details.id || fallbackId,
    restaurantType: details.restaurantType ?? '',
    businessRegistrationNumber:
      details.businessRegistrationNumber ?? details.brn ?? '',
    taxId: details.taxId ?? '',
    displayName: details.displayName ?? '',
    logoUrl: details.logoUrl ?? '',
    addressLine1: details.addressLine1 ?? '',
    addressLine2: details.addressLine2 ?? '',
    city: location.city,
    province: location.province,
    postalCode: details.postalCode ?? '',
    country: location.country,
    mobileNumber: details.mobileNumber ?? '',
    email: details.email ?? '',
    website: details.website ?? '',
    brandColor: details.brandColor ?? '',
    imagePreviewOnPosScreen: details.imagePreviewOnPosScreen ?? true,
    serviceChargeEnabled: details.serviceChargeEnabled ?? false,
    serviceChargeType: details.serviceChargeType ?? 'PERCENTAGE',
    serviceChargeValue:
      details.serviceChargeValue !== undefined
        ? Number(details.serviceChargeValue)
        : 0,
    deliveryLat:
      typeof details.deliveryLat === 'number' &&
      Number.isFinite(details.deliveryLat)
        ? details.deliveryLat
        : null,
    deliveryLng:
      typeof details.deliveryLng === 'number' &&
      Number.isFinite(details.deliveryLng)
        ? details.deliveryLng
        : null,
    defaultBillPrintType:
      details.defaultBillPrintType === 'SOFTCOPY' ||
      details.defaultBillPrintType === 'ASK_EVERY_TIME'
        ? details.defaultBillPrintType
        : 'HARDCOPY',
  };
};

const normalizeMobileDigits = (value: string): string =>
  value.replace(/\D/g, '');

const profileLooksPersisted = (
  sent: {
    displayName: string;
    addressLine1: string;
    email: string;
    mobileNumber: string;
    brandColor: string | null;
  },
  saved: RestaurantDetails,
): boolean => {
  const savedName = (saved.displayName ?? '').trim().toLowerCase();
  const sentName = sent.displayName.trim().toLowerCase();
  if (sentName && savedName !== sentName) return false;

  const savedAddress = (saved.addressLine1 ?? '').trim().toLowerCase();
  const sentAddress = sent.addressLine1.trim().toLowerCase();
  if (sentAddress && savedAddress !== sentAddress) return false;

  const savedEmail = (saved.email ?? '').trim().toLowerCase();
  const sentEmail = sent.email.trim().toLowerCase();
  if (sentEmail && savedEmail !== sentEmail) return false;

  const savedMobile = normalizeMobileDigits(saved.mobileNumber ?? '');
  const sentMobile = normalizeMobileDigits(sent.mobileNumber);
  if (sentMobile && savedMobile !== sentMobile) return false;

  if (sent.brandColor) {
    const savedColor = (saved.brandColor ?? '').trim().toLowerCase();
    if (savedColor !== sent.brandColor.trim().toLowerCase()) return false;
  }

  return true;
};

export default function RestaurantDetailsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<RestaurantFormState>(EMPTY_FORM_STATE);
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

      const restaurantId = session.user.restaurantId ?? '';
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
        setForm({ ...EMPTY_FORM_STATE, businessId: restaurantId });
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

    if (!form.displayName.trim()) {
      toast.error('Display name is required.');
      return;
    }

    if (!form.addressLine1.trim()) {
      toast.error('Address line 1 is required.');
      return;
    }

    if (!form.city.trim()) {
      toast.error('City is required.');
      return;
    }

    setSaving(true);
    try {
      const displayName = form.displayName.trim();
      const payload = {
        displayName,
        name: displayName,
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
        deliveryLat:
          typeof form.deliveryLat === 'number' &&
          Number.isFinite(form.deliveryLat)
            ? form.deliveryLat
            : null,
        deliveryLng:
          typeof form.deliveryLng === 'number' &&
          Number.isFinite(form.deliveryLng)
            ? form.deliveryLng
            : null,
        defaultBillPrintType: form.defaultBillPrintType,
        ...(logoFile
          ? {}
          : {
              logoUrl: form.logoUrl.trim()
                ? resolveOptionalUrlForSave(form.logoUrl.trim())
                : null,
            }),
      };

      const updated = await updateMyRestaurantProfile(
        session.accessToken,
        payload,
        logoFile ?? undefined,
      );
      if (updated) {
        const persisted = profileLooksPersisted(
          {
            displayName: payload.displayName,
            addressLine1: payload.addressLine1,
            email: payload.email,
            mobileNumber: payload.mobileNumber,
            brandColor: payload.brandColor,
          },
          updated,
        );
        if (!persisted) {
          toast.error(
            'Server accepted the save, but restaurant details were not updated. Check PATCH /restaurants/me/profile on the backend.',
          );
          return;
        }

        setForm(mapToForm(updated, form.businessId));
        setLogoFile(null);
        if (logoObjectUrl) {
          URL.revokeObjectURL(logoObjectUrl);
          setLogoObjectUrl(null);
        }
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
        toast.success('Restaurant details saved.');
      } else {
        toast.error(
          'Save completed, but updated restaurant details could not be loaded.',
        );
      }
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
      <div className="flex flex-col gap-4 border-b border-gray-200 px-5 py-4 sm:flex-row sm:items-start sm:justify-between sm:px-6 dark:border-gray-800">
        <div className="min-w-0 space-y-1">
          <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
            Restaurant Details
          </h1>
          <p className="text-sm text-gray-600 dark:text-gray-400">
            Update restaurant profile details. You can upload a logo file or
            keep the existing logo URL.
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
          layout="flat"
          values={form}
          onChange={(patch) => setForm((prev) => ({ ...prev, ...patch }))}
          logoPreviewSrc={logoPreviewSrc}
          onLogoFileSelect={applyLogoFile}
          logoAccess="editable"
          logoInputMode="upload"
          addressLine2Access="editable"
          locationAccess={{
            country: 'editable',
            province: 'editable',
            city: 'editable',
            postalCode: 'editable',
          }}
          showPosSettings
        />
      </form>
    </div>
  );
}
