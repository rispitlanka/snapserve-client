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
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

type RestaurantFormState = {
  id: string;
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

export default function RestaurantDetailsClient() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<RestaurantFormState>(DEFAULT_DETAILS);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);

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
        const details = await getRestaurantDetails(session.accessToken, restaurantId);
        setForm(mapToForm(details, restaurantId));
        if (details?.logoUrl) setLogoPreview(details.logoUrl);
      } catch {
        setForm({ ...DEFAULT_DETAILS, id: restaurantId });
      } finally {
        setLoading(false);
      }
    };

    void init();
  }, [router]);

  const normalizedLogoUrl = useMemo(() => form.logoUrl.trim(), [form.logoUrl]);

  const onSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const session = getAuthSession();
    if (!session) {
      toast.error("Session not found.");
      return;
    }

    setSaving(true);
    try {
      const updated = await updateMyRestaurantProfile(session.accessToken, {
        displayName: form.displayName.trim(),
        logoUrl: normalizedLogoUrl,
        addressLine1: form.addressLine1.trim(),
        addressLine2: form.addressLine2.trim(),
        city: form.city.trim(),
        province: form.province.trim(),
        postalCode: form.postalCode.trim(),
        country: form.country.trim(),
        mobileNumber: form.mobileNumber.trim(),
        email: form.email.trim(),
        website: form.website.trim(),
      });
      if (updated) {
        setForm(mapToForm(updated, form.id));
        if (updated.logoUrl) setLogoPreview(updated.logoUrl);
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
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">Restaurant Details</h1>
      <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
        Manage your restaurant profile details shown across POS and reports.
      </p>

      <form className="mt-6 space-y-5" onSubmit={onSave}>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div>
            <Label>ID</Label>
            <Input value={form.id} disabled />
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
            <Label>Mobile</Label>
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
          <div>
            <Label>Website</Label>
            <Input
              value={form.website}
              onChange={(e) => setForm((prev) => ({ ...prev, website: e.target.value }))}
              placeholder="https://"
            />
          </div>
          <div>
            <Label>Address Line 1</Label>
            <Input
              value={form.addressLine1}
              onChange={(e) => setForm((prev) => ({ ...prev, addressLine1: e.target.value }))}
              placeholder="Street address"
            />
          </div>
          <div>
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
          <div className="md:col-span-2">
            <Label>Logo URL</Label>
            <Input
              value={form.logoUrl}
              onChange={(e) => {
                const nextLogoUrl = e.target.value;
                setForm((prev) => ({ ...prev, logoUrl: nextLogoUrl }));
                setLogoPreview(nextLogoUrl.trim() || null);
              }}
              placeholder="https://example.com/logo.png"
            />
          </div>
        </div>

        {logoPreview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={logoPreview}
            alt="Restaurant logo preview"
            className="h-24 w-24 rounded-lg border border-gray-200 object-cover dark:border-gray-700"
          />
        ) : null}

        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={saving}>
            {saving ? "Saving..." : "Save Restaurant Details"}
          </Button>
        </div>
      </form>
    </div>
  );
}
