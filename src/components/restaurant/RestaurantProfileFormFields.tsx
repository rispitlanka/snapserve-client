'use client';

import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import {
  statusToggleKnobClass,
  statusToggleTrackClass,
} from '@/components/common/StatusToggleControl';
import {
  getRestaurantTypeLabel,
  RESTAURANT_TYPE_OPTIONS,
} from '@/lib/restaurant-types';
import {
  getSriLankaDistricts,
  getSriLankaProvinceNames,
  isSriLankaCountry,
  resolveSriLankaDistrict,
  resolveSriLankaProvince,
  SRI_LANKA_COUNTRY,
} from '@/lib/location/sri-lanka-provinces';
import { useCallback, useEffect, useId, useMemo, useRef } from 'react';
import { useDropzone } from 'react-dropzone';
import toast from 'react-hot-toast';

export const MAX_RESTAURANT_LOGO_BYTES = 2 * 1024 * 1024;

export const restaurantProfileSectionCardClass =
  'space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800';

export type RestaurantProfileFormValues = {
  businessId: string;
  restaurantType: string;
  businessRegistrationNumber: string;
  taxId: string;
  displayName: string;
  logoUrl: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  mobileNumber: string;
  email: string;
  website: string;
  brandColor: string;
  imagePreviewOnPosScreen: boolean;
  serviceChargeEnabled: boolean;
  serviceChargeType: 'PERCENTAGE' | 'FIXED';
  serviceChargeValue: number;
  defaultBillPrintType: 'HARDCOPY' | 'SOFTCOPY' | 'ASK_EVERY_TIME';
};

type FieldAccess = 'readonly' | 'editable';

const selectFieldClass =
  'h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90';

type RestaurantLocationFieldsProps = {
  values: Pick<
    RestaurantProfileFormValues,
    'country' | 'province' | 'city' | 'postalCode'
  >;
  onChange: (patch: Partial<RestaurantProfileFormValues>) => void;
  countryAccess?: FieldAccess;
  provinceAccess?: FieldAccess;
  cityAccess?: FieldAccess;
  postalCodeAccess?: FieldAccess;
};

function RestaurantLocationFields({
  values,
  onChange,
  countryAccess = 'editable',
  provinceAccess = 'editable',
  cityAccess = 'editable',
  postalCodeAccess = 'editable',
}: RestaurantLocationFieldsProps) {
  const countryDatalistId = useId();
  const onChangeRef = useRef(onChange);

  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const isSriLanka = isSriLankaCountry(values.country);
  const provinceOptions = useMemo(() => getSriLankaProvinceNames(), []);
  const resolvedProvince = resolveSriLankaProvince(values.province);
  const hasValidProvince = Boolean(resolvedProvince);
  const resolvedCity = resolvedProvince
    ? resolveSriLankaDistrict(resolvedProvince, values.city)
    : null;
  const cityOptions = useMemo(
    () =>
      isSriLanka && resolvedProvince
        ? getSriLankaDistricts(resolvedProvince)
        : [],
    [isSriLanka, resolvedProvince],
  );
  // Always use canonical option values so existing records auto-select.
  const selectedProvince = resolvedProvince ?? '';
  const selectedCity = resolvedCity ?? '';
  const countryDisabled = countryAccess === 'readonly';
  const provinceDisabled = provinceAccess === 'readonly';
  const cityDisabled = cityAccess === 'readonly';
  const postalCodeDisabled = postalCodeAccess === 'readonly';

  useEffect(() => {
    if (!isSriLanka) return;
    // Do not mutate locked location fields from auto-canonicalize.
    if (
      countryDisabled ||
      provinceDisabled ||
      cityDisabled ||
      postalCodeDisabled
    ) {
      return;
    }

    const patch: Partial<RestaurantProfileFormValues> = {};

    if (values.province.trim()) {
      if (!resolvedProvince) {
        onChangeRef.current({ province: '', city: '' });
        return;
      }
      if (resolvedProvince !== values.province) {
        patch.province = resolvedProvince;
      }
    }

    if (values.city.trim()) {
      if (!resolvedProvince || !resolvedCity) {
        patch.city = '';
      } else if (resolvedCity !== values.city) {
        patch.city = resolvedCity;
      }
    }

    if (Object.keys(patch).length > 0) {
      onChangeRef.current(patch);
    }
  }, [
    cityDisabled,
    countryDisabled,
    isSriLanka,
    postalCodeDisabled,
    provinceDisabled,
    resolvedCity,
    resolvedProvince,
    values.city,
    values.province,
  ]);

  const handleCountryChange = (country: string) => {
    if (countryDisabled) return;
    const patch: Partial<RestaurantProfileFormValues> = { country };

    if (isSriLankaCountry(country)) {
      const nextProvince = resolveSriLankaProvince(values.province);
      if (values.province && !nextProvince) {
        patch.province = '';
        patch.city = '';
      } else if (nextProvince && values.province !== nextProvince) {
        patch.province = nextProvince;
        const nextCity = resolveSriLankaDistrict(nextProvince, values.city);
        if (values.city && !nextCity) {
          patch.city = '';
        } else if (nextCity && values.city !== nextCity) {
          patch.city = nextCity;
        }
      } else if (values.city) {
        const nextCity = resolveSriLankaDistrict(values.province, values.city);
        if (!nextCity) {
          patch.city = '';
        } else if (nextCity !== values.city) {
          patch.city = nextCity;
        }
      }
    }

    onChange(patch);
  };

  const handleProvinceChange = (province: string) => {
    if (provinceDisabled) return;
    const patch: Partial<RestaurantProfileFormValues> = { province };

    if (!province.trim()) {
      patch.city = '';
    } else if (isSriLanka && values.city) {
      const nextCity = resolveSriLankaDistrict(province, values.city);
      if (!nextCity) {
        patch.city = '';
      } else if (nextCity !== values.city) {
        patch.city = nextCity;
      }
    }

    onChange(patch);
  };

  return (
    <>
      <div>
        <Label>Country</Label>
        <Input
          list={countryDatalistId}
          value={values.country}
          onChange={(e) => handleCountryChange(e.target.value)}
          placeholder="Country"
          disabled={countryDisabled}
        />
        <datalist id={countryDatalistId}>
          <option value={SRI_LANKA_COUNTRY} />
        </datalist>
      </div>
      <div>
        <Label>Province</Label>
        {isSriLanka ? (
          <select
            value={selectedProvince}
            onChange={(e) => handleProvinceChange(e.target.value)}
            className={selectFieldClass}
            disabled={provinceDisabled}
          >
            <option value="">Select province</option>
            {provinceOptions.map((province) => (
              <option key={province} value={province}>
                {province}
              </option>
            ))}
          </select>
        ) : (
          <Input
            value={values.province}
            onChange={(e) => onChange({ province: e.target.value })}
            placeholder="Province / State"
            disabled={provinceDisabled}
          />
        )}
      </div>
      <div>
        <Label>City</Label>
        {isSriLanka ? (
          <select
            value={selectedCity}
            onChange={(e) => onChange({ city: e.target.value })}
            disabled={cityDisabled || !hasValidProvince}
            className={selectFieldClass}
          >
            <option value="">
              {hasValidProvince ? 'Select city' : 'Select province first'}
            </option>
            {cityOptions.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>
        ) : (
          <Input
            value={values.city}
            onChange={(e) => onChange({ city: e.target.value })}
            placeholder="City"
            disabled={cityDisabled}
          />
        )}
      </div>
      <div>
        <Label>Postal Code</Label>
        <Input
          value={values.postalCode}
          onChange={(e) => onChange({ postalCode: e.target.value })}
          placeholder="Postal code"
          disabled={postalCodeDisabled}
        />
      </div>
    </>
  );
}

type RestaurantProfileFormFieldsProps = {
  values: RestaurantProfileFormValues;
  onChange: (patch: Partial<RestaurantProfileFormValues>) => void;
  logoPreviewSrc: string | null;
  onLogoFileSelect: (file: File) => void;
  businessIdAccess?: FieldAccess;
  restaurantTypeAccess?: FieldAccess;
  businessRegistrationNumberAccess?: FieldAccess;
  taxIdAccess?: FieldAccess;
  logoAccess?: FieldAccess;
  /**
   * `upload` = file dropzone (create only).
   * `url` = logoUrl text field (update APIs accept URL string only).
   */
  logoInputMode?: 'upload' | 'url';
  /** When set, locks address extras while allowing city edits (rest-admin profile). */
  locationAccess?: {
    country?: FieldAccess;
    province?: FieldAccess;
    city?: FieldAccess;
    postalCode?: FieldAccess;
  };
  addressLine2Access?: FieldAccess;
  isActive?: boolean;
  onIsActiveChange?: (value: boolean) => void;
  legalSectionDescription?: string;
  /** Super admin create flow: show required markers on mandatory fields. */
  showRequiredMarks?: boolean;
  /** Show POS branding controls (brand color, menu image preview toggle). */
  showPosSettings?: boolean;
  /** Flat single-page layout without section headings (super admin add). */
  layout?: 'sections' | 'flat';
};

export default function RestaurantProfileFormFields({
  values,
  onChange,
  logoPreviewSrc,
  onLogoFileSelect,
  businessIdAccess = 'readonly',
  restaurantTypeAccess = 'readonly',
  businessRegistrationNumberAccess = 'readonly',
  taxIdAccess = 'readonly',
  logoAccess = 'editable',
  logoInputMode = 'upload',
  locationAccess,
  addressLine2Access = 'editable',
  isActive,
  onIsActiveChange,
  legalSectionDescription = 'Formal identifiers managed by your platform administrator.',
  showRequiredMarks = false,
  showPosSettings = false,
  layout = 'sections',
}: RestaurantProfileFormFieldsProps) {
  const markRequired = showRequiredMarks;
  const logoReadonly = logoAccess === 'readonly';
  const logoViaUrl = logoInputMode === 'url';
  const addressLine2Readonly = addressLine2Access === 'readonly';
  const countryAccess = locationAccess?.country ?? 'editable';
  const provinceAccess = locationAccess?.province ?? 'editable';
  const cityAccess = locationAccess?.city ?? 'editable';
  const postalCodeAccess = locationAccess?.postalCode ?? 'editable';
  const sectionGridClass = 'grid grid-cols-1 gap-6 md:grid-cols-2';
  const leftAlignedSwitchClass =
    'inline-flex w-fit cursor-pointer items-center gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800';
  const applyLogoFile = useCallback(
    (file: File) => {
      if (logoReadonly || logoViaUrl) return;
      if (!file.type.startsWith('image/')) {
        toast.error('Only image files are allowed.');
        return;
      }

      if (file.size > MAX_RESTAURANT_LOGO_BYTES) {
        toast.error('Logo must be 2 MB or smaller.');
        return;
      }

      onLogoFileSelect(file);
    },
    [logoReadonly, logoViaUrl, onLogoFileSelect],
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    multiple: false,
    disabled: logoReadonly || logoViaUrl,
    maxSize: MAX_RESTAURANT_LOGO_BYTES,
    accept: {
      'image/png': ['.png'],
      'image/jpeg': ['.jpg', '.jpeg'],
      'image/webp': ['.webp'],
      'image/svg+xml': ['.svg'],
    },
    onDrop: (acceptedFiles) => {
      const file = acceptedFiles[0];
      if (file) applyLogoFile(file);
    },
    onDropRejected: () => {
      if (logoReadonly || logoViaUrl) return;
      toast.error('Upload a PNG, JPG, WebP, or SVG image up to 2 MB.');
    },
  });

  const logoUrlField = (
    <div className="space-y-3">
      {logoPreviewSrc ? (
        <div className="aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border border-gray-200 dark:border-gray-800">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoPreviewSrc}
            alt="Restaurant logo preview"
            className="h-full w-full object-cover"
          />
        </div>
      ) : null}
      <div>
        <Label>Logo URL</Label>
        <Input
          value={values.logoUrl}
          onChange={(e) => onChange({ logoUrl: e.target.value })}
          placeholder="https://res.cloudinary.com/.../logo.png"
          disabled={logoReadonly}
        />
        <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
          Full https URL only. File upload is not supported when updating.
        </p>
      </div>
    </div>
  );

  const logoUpload = (
    <div
      {...getRootProps()}
      className={`group relative aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border-2 border-dashed transition ${
        logoReadonly
          ? 'cursor-default border-gray-200 bg-gray-50 dark:border-gray-800 dark:bg-gray-900/40'
          : isDragActive
            ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-500/10'
            : 'border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40'
      }`}
    >
      {!logoReadonly ? (
        <input {...getInputProps()} aria-label="Upload restaurant logo" />
      ) : null}

      {logoPreviewSrc ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={logoPreviewSrc}
            alt="Restaurant logo preview"
            className="h-full w-full object-cover"
          />
          {!logoReadonly ? (
            <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-white/40 bg-white/90 text-gray-800 hover:bg-white"
                onClick={(event) => {
                  event.stopPropagation();
                  open();
                }}
              >
                Update Logo
              </Button>
            </div>
          ) : null}
        </>
      ) : (
        <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
          <p className="text-sm font-medium text-gray-800 dark:text-white/90">
            {logoReadonly
              ? 'No logo uploaded'
              : isDragActive
                ? 'Drop logo here'
                : 'Upload restaurant logo'}
          </p>
          {!logoReadonly ? (
            <>
              <p className="text-xs text-gray-500 dark:text-gray-400">
                PNG, JPG, WebP, or SVG · max 2 MB
                {markRequired ? ' · Optional' : ''}
              </p>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={(event) => {
                  event.stopPropagation();
                  open();
                }}
              >
                Browse
              </Button>
            </>
          ) : null}
        </div>
      )}
    </div>
  );

  const restaurantTypeField =
    restaurantTypeAccess === 'editable' ? (
      <select
        value={values.restaurantType}
        onChange={(e) => onChange({ restaurantType: e.target.value })}
        className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
      >
        {RESTAURANT_TYPE_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    ) : (
      <Input value={getRestaurantTypeLabel(values.restaurantType)} disabled />
    );

  const brandColorPickerValue = /^#[0-9A-Fa-f]{6}$/.test(
    values.brandColor.trim(),
  )
    ? values.brandColor.trim()
    : '#f59e0b';

  const brandColorField = (
    <div>
      <Label>Brand Color</Label>
      <div className="flex h-11 items-center gap-3">
        <input
          type="color"
          value={brandColorPickerValue}
          onChange={(e) => onChange({ brandColor: e.target.value })}
          className="h-11 w-11 shrink-0 cursor-pointer rounded-lg border border-gray-300 bg-transparent p-1 dark:border-gray-700"
          aria-label="Brand color picker"
        />
        <Input
          value={values.brandColor}
          onChange={(e) => onChange({ brandColor: e.target.value })}
          placeholder="#f59e0b"
        />
      </div>
    </div>
  );

  const isActiveField =
    typeof isActive === 'boolean' && onIsActiveChange ? (
      <div>
        <Label htmlFor="restaurantProfileIsActive">Is Active</Label>
        <div className="flex h-11 items-center justify-between gap-3 rounded-lg border border-gray-300 bg-transparent px-4 shadow-theme-xs dark:border-gray-700 dark:bg-gray-900">
          <span className="text-sm text-gray-800 dark:text-white/90">
            {isActive ? 'Active' : 'Inactive'}
          </span>
          <label
            htmlFor="restaurantProfileIsActive"
            className="inline-flex cursor-pointer items-center gap-2"
          >
            <input
              id="restaurantProfileIsActive"
              type="checkbox"
              className="peer sr-only"
              checked={isActive}
              onChange={(e) => onIsActiveChange(e.target.checked)}
            />
            <span className={statusToggleTrackClass(isActive)}>
              <span className={statusToggleKnobClass(isActive)} />
            </span>
          </label>
        </div>
      </div>
    ) : null;

  const menuImagesToggle = (
    <div className="flex h-full items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800">
      <div>
        <label
          htmlFor="restaurantImagePreviewOnPos"
          className="text-sm font-medium text-gray-700 dark:text-gray-300"
        >
          Show menu images on POS
        </label>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Cashiers see item photos in the menu grid.
        </p>
      </div>
      <label
        htmlFor="restaurantImagePreviewOnPos"
        className="inline-flex shrink-0 cursor-pointer items-center gap-2"
      >
        <input
          id="restaurantImagePreviewOnPos"
          type="checkbox"
          className="peer sr-only"
          checked={values.imagePreviewOnPosScreen}
          onChange={(e) =>
            onChange({ imagePreviewOnPosScreen: e.target.checked })
          }
        />
        <span
          className={statusToggleTrackClass(values.imagePreviewOnPosScreen)}
        >
          <span
            className={statusToggleKnobClass(values.imagePreviewOnPosScreen)}
          />
        </span>
        <span className="text-xs text-gray-600 dark:text-gray-400">
          {values.imagePreviewOnPosScreen ? 'On' : 'Off'}
        </span>
      </label>
    </div>
  );

  const serviceChargeToggle = (
    <div className="flex h-full items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800">
      <div>
        <label
          htmlFor="restaurantServiceChargeEnabled"
          className="text-sm font-medium text-gray-700 dark:text-gray-300"
        >
          Enable Service Charge
        </label>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Automatically added to orders when enabled.
        </p>
      </div>
      <label
        htmlFor="restaurantServiceChargeEnabled"
        className="inline-flex shrink-0 cursor-pointer items-center gap-2"
      >
        <input
          id="restaurantServiceChargeEnabled"
          type="checkbox"
          className="peer sr-only"
          checked={values.serviceChargeEnabled}
          onChange={(e) => onChange({ serviceChargeEnabled: e.target.checked })}
        />
        <span className={statusToggleTrackClass(values.serviceChargeEnabled)}>
          <span
            className={statusToggleKnobClass(values.serviceChargeEnabled)}
          />
        </span>
        <span className="text-xs text-gray-600 dark:text-gray-400">
          {values.serviceChargeEnabled ? 'On' : 'Off'}
        </span>
      </label>
    </div>
  );

  const serviceChargeDetails = values.serviceChargeEnabled ? (
    <div className="grid gap-4 rounded-lg border border-gray-200 p-3 dark:border-gray-800 sm:grid-cols-2">
      <div>
        <Label htmlFor="restaurantServiceChargeType">Service Charge Type</Label>
        <div className="mt-1">
          <select
            id="restaurantServiceChargeType"
            value={values.serviceChargeType}
            onChange={(e) =>
              onChange({
                serviceChargeType: e.target.value as 'PERCENTAGE' | 'FIXED',
              })
            }
            className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
          >
            <option value="PERCENTAGE">Percentage (%)</option>
            <option value="FIXED">Fixed Amount (LKR)</option>
          </select>
        </div>
      </div>
      <div>
        <Label htmlFor="restaurantServiceChargeValue">
          {values.serviceChargeType === 'FIXED'
            ? 'Service Charge Amount (LKR)'
            : 'Service Charge Percentage (%)'}
        </Label>
        <div className="mt-1">
          <Input
            id="restaurantServiceChargeValue"
            type="number"
            min="0"
            step={0.01}
            value={
              values.serviceChargeValue > 0
                ? String(values.serviceChargeValue)
                : ''
            }
            onChange={(e) =>
              onChange({
                serviceChargeValue: Number(e.target.value) || 0,
              })
            }
            placeholder={values.serviceChargeType === 'FIXED' ? '0.00' : '0'}
          />
        </div>
      </div>
    </div>
  ) : null;

  if (layout === 'flat') {
    return (
      <div className="space-y-5">
        <section className={restaurantProfileSectionCardClass}>
          <div className={sectionGridClass}>
            <div>{logoViaUrl ? logoUrlField : logoUpload}</div>
            <div className="space-y-4">
              <div>
                <Label required={markRequired}>Display Name</Label>
                <Input
                  value={values.displayName}
                  onChange={(e) => onChange({ displayName: e.target.value })}
                  placeholder="Restaurant display name"
                />
              </div>
              <div>
                <Label required={markRequired}>Restaurant Type</Label>
                {restaurantTypeField}
              </div>
              <div>
                <Label required={markRequired}>Business ID</Label>
                <Input
                  value={values.businessId}
                  onChange={(e) => onChange({ businessId: e.target.value })}
                  disabled={businessIdAccess === 'readonly'}
                  placeholder="e.g. rispit-downtown-01"
                />
              </div>
            </div>
          </div>

          {showPosSettings || isActiveField ? (
            <div className={`${sectionGridClass} mt-4`}>
              {showPosSettings ? brandColorField : null}
              {isActiveField}
            </div>
          ) : null}
        </section>

        <section className={restaurantProfileSectionCardClass}>
          <div className={sectionGridClass}>
            <div>
              <Label>Mobile Number</Label>
              <Input
                value={values.mobileNumber}
                onChange={(e) => onChange({ mobileNumber: e.target.value })}
                placeholder="+94 ..."
              />
            </div>
            <div>
              <Label>Email</Label>
              <Input
                type="email"
                value={values.email}
                onChange={(e) => onChange({ email: e.target.value })}
                placeholder="contact@example.com"
              />
            </div>
            <div className="md:col-span-2">
              <Label>Website</Label>
              <Input
                value={values.website}
                onChange={(e) => onChange({ website: e.target.value })}
                placeholder="https://example.com"
              />
            </div>
            <div className="md:col-span-2">
              <Label required={markRequired}>Address Line 1</Label>
              <Input
                value={values.addressLine1}
                onChange={(e) => onChange({ addressLine1: e.target.value })}
                placeholder="Street address"
              />
            </div>
            <div className="md:col-span-2">
              <Label>Address Line 2</Label>
              <Input
                value={values.addressLine2}
                onChange={(e) => onChange({ addressLine2: e.target.value })}
                placeholder="Building, suite, landmark"
                disabled={addressLine2Readonly}
              />
            </div>
            <RestaurantLocationFields
              values={values}
              onChange={onChange}
              countryAccess={countryAccess}
              provinceAccess={provinceAccess}
              cityAccess={cityAccess}
              postalCodeAccess={postalCodeAccess}
            />
          </div>
        </section>

        <section className={restaurantProfileSectionCardClass}>
          <div className={sectionGridClass}>
            <div>
              <Label>Business Registration Number</Label>
              <Input
                value={values.businessRegistrationNumber}
                onChange={(e) =>
                  onChange({ businessRegistrationNumber: e.target.value })
                }
                disabled={businessRegistrationNumberAccess === 'readonly'}
              />
            </div>
            <div>
              <Label>Tax ID</Label>
              <Input
                value={values.taxId}
                onChange={(e) => onChange({ taxId: e.target.value })}
                disabled={taxIdAccess === 'readonly'}
              />
            </div>
          </div>
        </section>

        {showPosSettings ? (
          <section className={restaurantProfileSectionCardClass}>
            <div className={sectionGridClass}>
              {serviceChargeToggle}
              {menuImagesToggle}
            </div>
            {serviceChargeDetails ? (
              <div className="mt-4">{serviceChargeDetails}</div>
            ) : null}
            <div className="mt-4 rounded-lg border border-gray-200 p-3 dark:border-gray-800">
              <label
                htmlFor="restaurantDefaultBillPrintTypeFlat"
                className="text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                Default Bill Print Type
              </label>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Controls how the bill is delivered after a successful POS
                payment.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    {
                      value: 'HARDCOPY',
                      emoji: '🖨️',
                      label: 'Hard Copy',
                      description: 'Always print physical bill',
                    },
                    {
                      value: 'SOFTCOPY',
                      emoji: '📱',
                      label: 'Soft Copy',
                      description: 'Always send via WhatsApp',
                    },
                    {
                      value: 'ASK_EVERY_TIME',
                      emoji: '🔀',
                      label: 'Ask Every Time',
                      description: 'Cashier chooses per transaction',
                    },
                  ] as const
                ).map(({ value, emoji, label, description }) => {
                  const isSelected = values.defaultBillPrintType === value;
                  return (
                    <label
                      key={value}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? 'border-brand-500 bg-brand-50/60 dark:border-brand-400/60 dark:bg-brand-500/10'
                          : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="defaultBillPrintTypeFlat"
                        value={value}
                        checked={isSelected}
                        onChange={() =>
                          onChange({ defaultBillPrintType: value })
                        }
                        className="sr-only"
                      />
                      <span className="mt-0.5 text-xl">{emoji}</span>
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-medium ${
                            isSelected
                              ? 'text-brand-700 dark:text-brand-300'
                              : 'text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {label}
                        </span>
                        <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                          {description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </section>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className={restaurantProfileSectionCardClass}>
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          Identity &amp; Media
        </h2>

        <div className={sectionGridClass}>
          <div>
            <div
              {...getRootProps()}
              className={`group relative aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border-2 border-dashed transition ${
                isDragActive
                  ? 'border-brand-500 bg-brand-50/70 dark:bg-brand-500/10'
                  : 'border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40'
              }`}
            >
              <input {...getInputProps()} aria-label="Upload restaurant logo" />

              {logoPreviewSrc ? (
                <>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={logoPreviewSrc}
                    alt="Restaurant logo preview"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="border-white/40 bg-white/90 text-gray-800 hover:bg-white"
                      onClick={(event) => {
                        event.stopPropagation();
                        open();
                      }}
                    >
                      Update Logo
                    </Button>
                  </div>
                </>
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 px-4 text-center">
                  <p className="text-sm font-medium text-gray-800 dark:text-white/90">
                    {isDragActive ? 'Drop logo here' : 'Upload restaurant logo'}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    PNG, JPG, WebP, or SVG · max 2 MB
                    {markRequired ? ' · Optional' : ''}
                  </p>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={(event) => {
                      event.stopPropagation();
                      open();
                    }}
                  >
                    Browse
                  </Button>
                </div>
              )}
            </div>
          </div>

          <div className="space-y-4">
            <div>
              <Label required={markRequired}>Display Name</Label>
              <Input
                value={values.displayName}
                onChange={(e) => onChange({ displayName: e.target.value })}
                placeholder="Restaurant display name"
              />
            </div>

            <div>
              <Label required={markRequired}>Restaurant Type</Label>
              {restaurantTypeAccess === 'editable' ? (
                <select
                  value={values.restaurantType}
                  onChange={(e) => onChange({ restaurantType: e.target.value })}
                  className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
                >
                  {RESTAURANT_TYPE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </select>
              ) : (
                <Input
                  value={getRestaurantTypeLabel(values.restaurantType)}
                  disabled
                />
              )}
            </div>
          </div>
        </div>
      </section>

      <section className={restaurantProfileSectionCardClass}>
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          Contact &amp; Location
        </h2>

        <div className={sectionGridClass}>
          <div>
            <Label>Mobile Number</Label>
            <Input
              value={values.mobileNumber}
              onChange={(e) => onChange({ mobileNumber: e.target.value })}
              placeholder="+94 ..."
            />
          </div>
          <div>
            <Label>Email</Label>
            <Input
              type="email"
              value={values.email}
              onChange={(e) => onChange({ email: e.target.value })}
              placeholder="contact@example.com"
            />
          </div>
          <div className="md:col-span-2">
            <Label>Website</Label>
            <Input
              value={values.website}
              onChange={(e) => onChange({ website: e.target.value })}
              placeholder="https://example.com"
            />
          </div>
          <div className="md:col-span-2">
            <Label required={markRequired}>Address Line 1</Label>
            <Input
              value={values.addressLine1}
              onChange={(e) => onChange({ addressLine1: e.target.value })}
              placeholder="Street address"
            />
          </div>
          <div className="md:col-span-2">
            <Label>Address Line 2</Label>
            <Input
              value={values.addressLine2}
              onChange={(e) => onChange({ addressLine2: e.target.value })}
              placeholder="Building, suite, landmark"
            />
          </div>
          <RestaurantLocationFields values={values} onChange={onChange} />
        </div>
      </section>

      <section className={restaurantProfileSectionCardClass}>
        <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
          Legal &amp; Tax Administration
        </h2>
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {legalSectionDescription}
        </p>

        <div className={sectionGridClass}>
          <div>
            <Label required={markRequired}>Business ID</Label>
            <Input
              value={values.businessId}
              onChange={(e) => onChange({ businessId: e.target.value })}
              disabled={businessIdAccess === 'readonly'}
              placeholder="e.g. rispit-downtown-01"
            />
          </div>
          <div>
            <Label>Business Registration Number</Label>
            <Input
              value={values.businessRegistrationNumber}
              onChange={(e) =>
                onChange({ businessRegistrationNumber: e.target.value })
              }
              disabled={businessRegistrationNumberAccess === 'readonly'}
            />
          </div>
          <div className="md:col-span-2">
            <Label>Tax ID</Label>
            <Input
              value={values.taxId}
              onChange={(e) => onChange({ taxId: e.target.value })}
              disabled={taxIdAccess === 'readonly'}
            />
          </div>
        </div>
      </section>

      {showPosSettings ? (
        <section className={restaurantProfileSectionCardClass}>
          <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
            POS &amp; Branding / Status
          </h2>

          <div className={sectionGridClass}>
            <div>
              <Label>Brand Color</Label>
              <div className="flex items-center gap-3">
                <input
                  type="color"
                  value={values.brandColor || '#f59e0b'}
                  onChange={(e) => onChange({ brandColor: e.target.value })}
                  className="h-11 w-14 cursor-pointer rounded-lg border border-gray-300 bg-transparent p-1 dark:border-gray-700"
                  aria-label="Brand color picker"
                />
                <Input
                  value={values.brandColor}
                  onChange={(e) => onChange({ brandColor: e.target.value })}
                  placeholder="#f59e0b"
                />
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800">
              <div>
                <label
                  htmlFor="restaurantImagePreviewOnPos"
                  className="text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Show menu images on POS
                </label>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  When enabled, cashiers see item photos in the menu grid.
                </p>
              </div>
              <label
                htmlFor="restaurantImagePreviewOnPos"
                className="inline-flex shrink-0 cursor-pointer items-center gap-2"
              >
                <input
                  id="restaurantImagePreviewOnPos"
                  type="checkbox"
                  className="peer sr-only"
                  checked={values.imagePreviewOnPosScreen}
                  onChange={(e) =>
                    onChange({ imagePreviewOnPosScreen: e.target.checked })
                  }
                />
                <span
                  className={statusToggleTrackClass(
                    values.imagePreviewOnPosScreen,
                  )}
                >
                  <span
                    className={statusToggleKnobClass(
                      values.imagePreviewOnPosScreen,
                    )}
                  />
                </span>
                <span className="text-xs text-gray-600 dark:text-gray-400">
                  {values.imagePreviewOnPosScreen ? 'On' : 'Off'}
                </span>
              </label>
            </div>

            {typeof isActive === 'boolean' && onIsActiveChange ? (
              <div className="md:col-span-2">
                <label
                  htmlFor="restaurantProfileIsActive"
                  className={leftAlignedSwitchClass}
                >
                  <span className="text-sm font-medium text-gray-700 dark:text-gray-300">
                    Is Active
                  </span>
                  <input
                    id="restaurantProfileIsActive"
                    type="checkbox"
                    className="peer sr-only"
                    checked={isActive}
                    onChange={(e) => onIsActiveChange(e.target.checked)}
                  />
                  <span className={statusToggleTrackClass(isActive)}>
                    <span className={statusToggleKnobClass(isActive)} />
                  </span>
                  <span className="text-xs text-gray-600 dark:text-gray-400">
                    {isActive ? 'On' : 'Off'}
                  </span>
                </label>
              </div>
            ) : null}

            <div className="flex items-center justify-between gap-3 rounded-lg border border-gray-200 px-3 py-2 dark:border-gray-800 md:col-span-2">
              <div>
                <label
                  htmlFor="restaurantServiceChargeEnabled"
                  className="text-sm font-medium text-gray-700 dark:text-gray-300"
                >
                  Enable Service Charge
                </label>
                <p className="text-xs text-gray-500 dark:text-gray-400">
                  When enabled, service charge is automatically added to orders.
                </p>
              </div>
              <label
                htmlFor="restaurantServiceChargeEnabled"
                className="inline-flex shrink-0 cursor-pointer items-center gap-2"
              >
                <input
                  id="restaurantServiceChargeEnabled"
                  type="checkbox"
                  className="peer sr-only"
                  checked={values.serviceChargeEnabled}
                  onChange={(e) =>
                    onChange({ serviceChargeEnabled: e.target.checked })
                  }
                />
                <span
                  className={statusToggleTrackClass(
                    values.serviceChargeEnabled,
                  )}
                >
                  <span
                    className={statusToggleKnobClass(
                      values.serviceChargeEnabled,
                    )}
                  />
                </span>
                <span className="text-xs text-gray-600 dark:text-gray-400">
                  {values.serviceChargeEnabled ? 'On' : 'Off'}
                </span>
              </label>
            </div>

            {values.serviceChargeEnabled ? (
              <div className="grid gap-4 rounded-lg border border-gray-200 p-3 dark:border-gray-800 md:col-span-2 sm:grid-cols-2">
                <div>
                  <Label htmlFor="restaurantServiceChargeType">
                    Service Charge Type
                  </Label>
                  <div className="mt-1">
                    <select
                      id="restaurantServiceChargeType"
                      value={values.serviceChargeType}
                      onChange={(e) =>
                        onChange({
                          serviceChargeType: e.target.value as
                            'PERCENTAGE' | 'FIXED',
                        })
                      }
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:border-brand-500 focus:outline-hidden focus:ring-2 focus:ring-brand-500/20 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
                    >
                      <option value="PERCENTAGE">Percentage (%)</option>
                      <option value="FIXED">Fixed Amount (LKR)</option>
                    </select>
                  </div>
                </div>
                <div>
                  <Label htmlFor="restaurantServiceChargeValue">
                    {values.serviceChargeType === 'FIXED'
                      ? 'Service Charge Amount (LKR)'
                      : 'Service Charge Percentage (%)'}
                  </Label>
                  <div className="mt-1">
                    <Input
                      id="restaurantServiceChargeValue"
                      type="number"
                      min="0"
                      step={0.01}
                      value={
                        values.serviceChargeValue > 0
                          ? String(values.serviceChargeValue)
                          : ''
                      }
                      onChange={(e) =>
                        onChange({
                          serviceChargeValue: Number(e.target.value) || 0,
                        })
                      }
                      placeholder={
                        values.serviceChargeType === 'FIXED' ? '0.00' : '0'
                      }
                    />
                  </div>
                </div>
              </div>
            ) : null}

            <div className="rounded-lg border border-gray-200 p-3 dark:border-gray-800 md:col-span-2">
              <label
                htmlFor="restaurantDefaultBillPrintType"
                className="text-sm font-medium text-gray-700 dark:text-gray-300"
              >
                Default Bill Print Type
              </label>
              <p className="mt-0.5 text-xs text-gray-500 dark:text-gray-400">
                Controls how the bill is delivered after a successful POS
                payment.
              </p>
              <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3">
                {(
                  [
                    {
                      value: 'HARDCOPY',
                      emoji: '🖨️',
                      label: 'Hard Copy',
                      description: 'Always print physical bill',
                    },
                    {
                      value: 'SOFTCOPY',
                      emoji: '📱',
                      label: 'Soft Copy',
                      description: 'Always send via WhatsApp',
                    },
                    {
                      value: 'ASK_EVERY_TIME',
                      emoji: '🔀',
                      label: 'Ask Every Time',
                      description: 'Cashier chooses per transaction',
                    },
                  ] as const
                ).map(({ value, emoji, label, description }) => {
                  const isSelected = values.defaultBillPrintType === value;
                  return (
                    <label
                      key={value}
                      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors ${
                        isSelected
                          ? 'border-brand-500 bg-brand-50/60 dark:border-brand-400/60 dark:bg-brand-500/10'
                          : 'border-gray-200 hover:border-gray-300 dark:border-gray-700 dark:hover:border-gray-600'
                      }`}
                    >
                      <input
                        type="radio"
                        name="defaultBillPrintType"
                        value={value}
                        checked={isSelected}
                        onChange={() =>
                          onChange({ defaultBillPrintType: value })
                        }
                        className="sr-only"
                      />
                      <span className="mt-0.5 text-xl">{emoji}</span>
                      <span className="min-w-0">
                        <span
                          className={`block text-sm font-medium ${
                            isSelected
                              ? 'text-brand-700 dark:text-brand-300'
                              : 'text-gray-700 dark:text-gray-300'
                          }`}
                        >
                          {label}
                        </span>
                        <span className="mt-0.5 block text-xs text-gray-500 dark:text-gray-400">
                          {description}
                        </span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </div>
  );
}
