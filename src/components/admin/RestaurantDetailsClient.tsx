"use client";

import AppLoader from "@/components/common/AppLoader";
import Input from "@/components/form/input/InputField";
import Label from "@/components/form/Label";
import Button from "@/components/ui/button/Button";
import {
  getAuthSession,
  getRestaurantDetails,
  ROLE_DASHBOARD_ROUTE,
  updateMyRestaurantProfile,
  type RestaurantDetails,
} from "@/lib/auth";
import {
  getRestaurantTypeLabel,
  isValidOptionalWebsite,
  resolveOptionalUrlForSave,
  WEBSITE_VALIDATION_MESSAGE,
} from "@/lib/restaurant-types";
import {
  restaurantDetailsToBranding,
  saveRestaurantBrandingCache,
} from "@/lib/print-templates/restaurant-branding-storage";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDropzone } from "react-dropzone";
import toast from "react-hot-toast";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

type RestaurantFormState = {
  id: string;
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
};

const DEFAULT_DETAILS: RestaurantFormState = {
  id: "rispit-downtown-01",
  restaurantType: "Food Stall",
  businessRegistrationNumber: "—",
  taxId: "—",
  displayName: "Rispit Downtown",
  logoUrl: "",
  addressLine1: "123 Main Street",
  addressLine2: "Near Central Market",
  city: "Colombo",
  province: "Western",
  postalCode: "00100",
  country: "Sri Lanka",
  mobileNumber: "+94 775 921 581",
  email: "contact@rispitdowntown.lk",
  website: "https://www.rispitdowntown.lk",
};

const mapToForm = (details: RestaurantDetails | null, fallbackId: string): RestaurantFormState => {
  if (!details) {
    return { ...DEFAULT_DETAILS, id: fallbackId || DEFAULT_DETAILS.id };
  }

  return {
    id: details.id || fallbackId || DEFAULT_DETAILS.id,
    restaurantType: details.restaurantType || DEFAULT_DETAILS.restaurantType,
    businessRegistrationNumber:
      details.businessRegistrationNumber || details.brn || DEFAULT_DETAILS.businessRegistrationNumber,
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
  };
};

const normalizeMobileDigits = (value: string): string => value.replace(/\D/g, "");

const sectionCardClass =
  "space-y-4 rounded-xl border border-gray-200 p-4 dark:border-gray-800";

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
        router.replace("/signin");
        return;
      }
      if (session.user.role !== "admin") {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      const restaurantId = session.user.restaurantId || DEFAULT_DETAILS.id;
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
        setForm({ ...DEFAULT_DETAILS, id: restaurantId });
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

  const logoPreviewSrc = useMemo(
    () => logoObjectUrl ?? (form.logoUrl.trim() || null),
    [form.logoUrl, logoObjectUrl]
  );

  const applyLogoFile = useCallback(
    (file: File) => {
      if (!file.type.startsWith("image/")) {
        toast.error("Only image files are allowed.");
        return;
      }

      if (file.size > MAX_LOGO_BYTES) {
        toast.error("Logo must be 2 MB or smaller.");
        return;
      }

      if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
      setLogoFile(file);
      setLogoObjectUrl(URL.createObjectURL(file));
    },
    [logoObjectUrl]
  );

  const { getRootProps, getInputProps, isDragActive, open } = useDropzone({
    multiple: false,
    maxSize: MAX_LOGO_BYTES,
    accept: {
      "image/png": [".png"],
      "image/jpeg": [".jpg", ".jpeg"],
      "image/webp": [".webp"],
      "image/svg+xml": [".svg"],
    },
    onDrop: (acceptedFiles) => {
      const file = acceptedFiles[0];
      if (file) applyLogoFile(file);
    },
    onDropRejected: () => {
      toast.error("Upload a PNG, JPG, WebP, or SVG image up to 2 MB.");
    },
  });

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (saving) return;

    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    const trimmedWebsite = form.website.trim();

    if (!isValidOptionalWebsite(trimmedWebsite)) {
      toast.error(WEBSITE_VALIDATION_MESSAGE);
      return;
    }

    const normalizedMobileNumber = normalizeMobileDigits(form.mobileNumber);
    if (normalizedMobileNumber.length < 10 || normalizedMobileNumber.length > 15) {
      toast.error("Mobile number must contain 10 to 15 digits.");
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
        ...(logoFile ? {} : { logoUrl: resolveOptionalUrlForSave(form.logoUrl.trim()) }),
      };

      const updated = await updateMyRestaurantProfile(
        session.accessToken,
        payload,
        logoFile ?? undefined
      );
      if (updated) {
        setForm(mapToForm(updated, form.id));
        if (logoObjectUrl) URL.revokeObjectURL(logoObjectUrl);
        setLogoFile(null);
        setLogoObjectUrl(null);
        const branding = restaurantDetailsToBranding(session.user.restaurantId, updated);
        if (branding) {
          saveRestaurantBrandingCache(branding);
        }
      }
      toast.success("Restaurant details saved.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to save restaurant details.");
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
          {saving ? "Saving..." : "Save Restaurant Details"}
        </Button>
      </div>

      <form id="restaurant-details-form" className="p-5 sm:p-6" onSubmit={onSave}>
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <section className={`${sectionCardClass} xl:col-span-3`}>
            <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
              Identity &amp; Media
            </h2>

            <div
              {...getRootProps()}
              className={`group relative aspect-square w-full max-w-[220px] overflow-hidden rounded-2xl border-2 border-dashed transition ${
                isDragActive
                  ? "border-brand-500 bg-brand-50/70 dark:bg-brand-500/10"
                  : "border-gray-300 bg-gray-50 dark:border-gray-700 dark:bg-gray-900/40"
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
                    {isDragActive ? "Drop logo here" : "Upload restaurant logo"}
                  </p>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    PNG, JPG, WebP, or SVG · max 2 MB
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

            <div>
              <Label>Display Name</Label>
              <Input
                value={form.displayName}
                onChange={(e) => setForm((prev) => ({ ...prev, displayName: e.target.value }))}
                placeholder="Restaurant display name"
              />
            </div>

            <div>
              <Label>Restaurant Type</Label>
              <Input value={getRestaurantTypeLabel(form.restaurantType)} disabled />
            </div>
          </section>

          <section className={`${sectionCardClass} xl:col-span-5`}>
            <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
              Contact &amp; Location
            </h2>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div>
                <Label>Mobile Number</Label>
                <Input
                  value={form.mobileNumber}
                  onChange={(e) => setForm((prev) => ({ ...prev, mobileNumber: e.target.value }))}
                  placeholder="+94 ..."
                />
              </div>
              <div>
                <Label>Email</Label>
                <Input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm((prev) => ({ ...prev, email: e.target.value }))}
                  placeholder="contact@example.com"
                />
              </div>
              <div className="md:col-span-2">
                <Label>Website</Label>
                <Input
                  value={form.website}
                  onChange={(e) => setForm((prev) => ({ ...prev, website: e.target.value }))}
                  placeholder="https://example.com"
                />
              </div>
            </div>

            <div className="border-t border-gray-200 pt-4 dark:border-gray-800">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Physical Address
              </h3>
              <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="md:col-span-2">
                  <Label>Address Line 1</Label>
                  <Input
                    value={form.addressLine1}
                    onChange={(e) => setForm((prev) => ({ ...prev, addressLine1: e.target.value }))}
                    placeholder="Street address"
                  />
                </div>
                <div className="md:col-span-2">
                  <Label>Address Line 2</Label>
                  <Input
                    value={form.addressLine2}
                    onChange={(e) => setForm((prev) => ({ ...prev, addressLine2: e.target.value }))}
                    placeholder="Building, suite, landmark"
                  />
                </div>
                <div>
                  <Label>City</Label>
                  <Input
                    value={form.city}
                    onChange={(e) => setForm((prev) => ({ ...prev, city: e.target.value }))}
                    placeholder="City"
                  />
                </div>
                <div>
                  <Label>Province</Label>
                  <Input
                    value={form.province}
                    onChange={(e) => setForm((prev) => ({ ...prev, province: e.target.value }))}
                    placeholder="Province / State"
                  />
                </div>
                <div>
                  <Label>Postal Code</Label>
                  <Input
                    value={form.postalCode}
                    onChange={(e) => setForm((prev) => ({ ...prev, postalCode: e.target.value }))}
                    placeholder="Postal code"
                  />
                </div>
                <div>
                  <Label>Country</Label>
                  <Input
                    value={form.country}
                    onChange={(e) => setForm((prev) => ({ ...prev, country: e.target.value }))}
                    placeholder="Country"
                  />
                </div>
              </div>
            </div>
          </section>

          <section className={`${sectionCardClass} xl:col-span-4`}>
            <h2 className="text-base font-semibold text-gray-800 dark:text-white/90">
              Legal &amp; Tax Administration
            </h2>
            <p className="text-xs text-gray-500 dark:text-gray-400">
              Formal identifiers managed by your platform administrator.
            </p>

            <div className="space-y-4 border-t border-gray-200 pt-4 dark:border-gray-800">
              <div>
                <Label>Business ID</Label>
                <Input value={form.id} disabled />
              </div>
              <div>
                <Label>Business Registration Number</Label>
                <Input value={form.businessRegistrationNumber} disabled />
              </div>
              <div>
                <Label>Tax ID</Label>
                <Input value={form.taxId} disabled />
              </div>
            </div>
          </section>
        </div>
      </form>
    </div>
  );
}
