"use client";

import ClientTablePagination from "@/components/common/ClientTablePagination";
import StatusToggleControl from "@/components/common/StatusToggleControl";
import Label from "@/components/form/Label";
import SearchableSelect from "@/components/form/SearchableSelect";
import RestaurantProfileFormFields from "@/components/restaurant/RestaurantProfileFormFields";
import Button from "@/components/ui/button/Button";
import { Modal } from "@/components/ui/modal";
import {
  createRestaurant,
  createRestaurantAdmin,
  deleteRestaurantAdmin,
  getAuthSession,
  listRestaurantAdmins,
  listRestaurants,
  updateRestaurant,
  updateRestaurantAdmin,
  updateRestaurantDetails,
} from "@/lib/auth";
import { useClientPagedSlice } from "@/lib/pagination/clientPaging";
import {
  WEBSITE_VALIDATION_MESSAGE,
  isValidOptionalWebsite,
  normalizeRestaurantType,
  optionalUrlForPatch,
  resolveOptionalUrlForSave,
} from "@/lib/restaurant-types";
import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";

type Restaurant = {
  id: string;
  restaurantId: string;
  displayName: string;
  restaurantType: string;
  address: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  province: string;
  postalCode: string;
  country: string;
  mobileNumber: string;
  email: string;
  website: string;
  brn: string;
  taxId: string;
  isActive: boolean;
  logoUrl?: string | null;
};

type RestaurantEditForm = {
  businessId: string;
  displayName: string;
  restaurantType: string;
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
  businessRegistrationNumber: string;
  taxId: string;
  isActive: boolean;
};

const normalizeMobileDigits = (value: string): string => value.replace(/\D/g, "");

const isValidEmail = (value: string): boolean =>
  /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());

const DEFAULT_RESTAURANT_ADD_FORM: RestaurantEditForm = {
  businessId: "",
  displayName: "",
  restaurantType: "FOOD_STALL",
  logoUrl: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  province: "",
  postalCode: "",
  country: "",
  mobileNumber: "",
  email: "",
  website: "",
  businessRegistrationNumber: "",
  taxId: "",
  isActive: true,
};

type CreatedAdmin = {
  id: string;
  name: string;
  restaurantId: string;
};

type ManagementTab = "restaurants" | "admins";

type SuperadminDashboardClientProps = {
  defaultActiveTab?: ManagementTab;
  showTabSwitcher?: boolean;
  pageType?: "Users" | "admins";
};

export default function SuperadminDashboardClient({
  defaultActiveTab = "restaurants",
  showTabSwitcher = true,
  pageType = "admins",
}: SuperadminDashboardClientProps) {
  const [activeTab, setActiveTab] = useState<ManagementTab>(defaultActiveTab);
  const [restaurants, setRestaurants] = useState<Restaurant[]>([]);
  const [restaurantAddForm, setRestaurantAddForm] =
    useState<RestaurantEditForm>(DEFAULT_RESTAURANT_ADD_FORM);
  const [restaurantAddLogoFile, setRestaurantAddLogoFile] = useState<File | null>(null);
  const [restaurantAddLogoObjectUrl, setRestaurantAddLogoObjectUrl] = useState<string | null>(null);
  const [restaurantSearch, setRestaurantSearch] = useState("");
  const [showAddRestaurantForm, setShowAddRestaurantForm] = useState(false);
  const [error, setError] = useState("");
  const [adminError, setAdminError] = useState("");
  const [adminSuccess, setAdminSuccess] = useState("");
  void error;
  void adminError;
  void adminSuccess;
  const [adminName, setAdminName] = useState("");
  const [adminPassword, setAdminPassword] = useState("");
  const [adminSearch, setAdminSearch] = useState("");
  const [showAddAdminForm, setShowAddAdminForm] = useState(false);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState("");
  const [createdAdmins, setCreatedAdmins] = useState<CreatedAdmin[]>([]);
  const [editingAdmin, setEditingAdmin] = useState<CreatedAdmin | null>(null);
  const [deletingAdmin, setDeletingAdmin] = useState<CreatedAdmin | null>(null);
  const [isEditingAdmin, setIsEditingAdmin] = useState(false);
  const [isDeletingAdmin, setIsDeletingAdmin] = useState(false);
  const [editAdminName, setEditAdminName] = useState("");
  const [editAdminPassword, setEditAdminPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [adminLoading, setAdminLoading] = useState(false);
  const [restaurantPage, setRestaurantPage] = useState(1);
  const [restaurantPageSize, setRestaurantPageSize] = useState(10);
  const [updatingRestaurantKey, setUpdatingRestaurantKey] = useState<string | null>(null);
  const [editingRestaurant, setEditingRestaurant] = useState<Restaurant | null>(null);
  const [isSavingRestaurantEdit, setIsSavingRestaurantEdit] = useState(false);
  const [isSavingRestaurant, setIsSavingRestaurant] = useState(false);
  const [isSavingRestaurantAdmin, setIsSavingRestaurantAdmin] = useState(false);
  const [restaurantEditForm, setRestaurantEditForm] = useState<RestaurantEditForm>({
    businessId: "",
    displayName: "",
    restaurantType: "",
    logoUrl: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    province: "",
    postalCode: "",
    country: "",
    mobileNumber: "",
    email: "",
    website: "",
    businessRegistrationNumber: "",
    taxId: "",
    isActive: true,
  });
  const [restaurantEditLogoFile, setRestaurantEditLogoFile] = useState<File | null>(null);
  const [restaurantEditLogoObjectUrl, setRestaurantEditLogoObjectUrl] = useState<string | null>(
    null
  );
  const [adminPage, setAdminPage] = useState(1);
  const [adminPageSize, setAdminPageSize] = useState(10);

  const isValidAdminName = (value: string) => {
    const trimmed = value.trim();
    return /^[A-Za-z][A-Za-z0-9 ._-]{2,49}$/.test(trimmed);
  };

  const openRestaurantModal = () => {
    setError("");
    setShowAddRestaurantForm(true);
  };

  const closeRestaurantModal = () => {
    if (restaurantAddLogoObjectUrl) URL.revokeObjectURL(restaurantAddLogoObjectUrl);
    setRestaurantAddForm(DEFAULT_RESTAURANT_ADD_FORM);
    setRestaurantAddLogoFile(null);
    setRestaurantAddLogoObjectUrl(null);
    setError("");
    setIsSavingRestaurant(false);
    setShowAddRestaurantForm(false);
  };

  const applyRestaurantAddLogoFile = useCallback(
    (file: File) => {
      if (restaurantAddLogoObjectUrl) URL.revokeObjectURL(restaurantAddLogoObjectUrl);
      setRestaurantAddLogoFile(file);
      setRestaurantAddLogoObjectUrl(URL.createObjectURL(file));
    },
    [restaurantAddLogoObjectUrl]
  );

  const restaurantAddLogoPreviewSrc = useMemo(
    () => restaurantAddLogoObjectUrl ?? (restaurantAddForm.logoUrl.trim() || null),
    [restaurantAddForm.logoUrl, restaurantAddLogoObjectUrl]
  );

  useEffect(() => {
    return () => {
      if (restaurantAddLogoObjectUrl) URL.revokeObjectURL(restaurantAddLogoObjectUrl);
    };
  }, [restaurantAddLogoObjectUrl]);

  const openEditRestaurantModal = (restaurant: Restaurant) => {
    setEditingRestaurant(restaurant);
    setRestaurantEditLogoFile(null);
    setRestaurantEditLogoObjectUrl(null);
    setRestaurantEditForm({
      businessId: restaurant.restaurantId,
      displayName: restaurant.displayName,
      restaurantType: normalizeRestaurantType(restaurant.restaurantType),
      logoUrl: restaurant.logoUrl ?? "",
      addressLine1: restaurant.addressLine1,
      addressLine2: restaurant.addressLine2,
      city: restaurant.city,
      province: restaurant.province,
      postalCode: restaurant.postalCode,
      country: restaurant.country,
      mobileNumber: restaurant.mobileNumber,
      email: restaurant.email,
      website: restaurant.website,
      businessRegistrationNumber: restaurant.brn,
      taxId: restaurant.taxId,
      isActive: restaurant.isActive,
    });
  };

  const closeEditRestaurantModal = () => {
    if (restaurantEditLogoObjectUrl) URL.revokeObjectURL(restaurantEditLogoObjectUrl);
    setRestaurantEditLogoFile(null);
    setRestaurantEditLogoObjectUrl(null);
    setEditingRestaurant(null);
    setIsSavingRestaurantEdit(false);
  };

  const applyRestaurantEditLogoFile = useCallback(
    (file: File) => {
      if (restaurantEditLogoObjectUrl) URL.revokeObjectURL(restaurantEditLogoObjectUrl);
      setRestaurantEditLogoFile(file);
      setRestaurantEditLogoObjectUrl(URL.createObjectURL(file));
    },
    [restaurantEditLogoObjectUrl]
  );

  const restaurantEditLogoPreviewSrc = useMemo(
    () => restaurantEditLogoObjectUrl ?? (restaurantEditForm.logoUrl.trim() || null),
    [restaurantEditForm.logoUrl, restaurantEditLogoObjectUrl]
  );

  useEffect(() => {
    return () => {
      if (restaurantEditLogoObjectUrl) URL.revokeObjectURL(restaurantEditLogoObjectUrl);
    };
  }, [restaurantEditLogoObjectUrl]);

  const openAdminModal = () => {
    setAdminError("");
    setAdminSuccess("");
    setShowAddAdminForm(true);
  };

  const closeAdminModal = () => {
    setAdminName("");
    setAdminPassword("");
    setSelectedRestaurantId("");
    setAdminError("");
    setAdminSuccess("");
    setIsSavingRestaurantAdmin(false);
    setShowAddAdminForm(false);
  };

  const openEditAdminModal = (admin: CreatedAdmin) => {
    setAdminError("");
    setAdminSuccess("");
    setEditingAdmin(admin);
    setEditAdminName(admin.name);
    setEditAdminPassword("");
  };

  const closeEditAdminModal = () => {
    setEditingAdmin(null);
    setEditAdminName("");
    setEditAdminPassword("");
    setIsEditingAdmin(false);
  };

  const openDeleteAdminModal = (admin: CreatedAdmin) => {
    setAdminError("");
    setAdminSuccess("");
    setDeletingAdmin(admin);
  };

  const closeDeleteAdminModal = () => {
    setDeletingAdmin(null);
    setIsDeletingAdmin(false);
  };

  const loadRestaurants = async () => {
    setLoading(true);
    setError("");
    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");
      const rawData = await listRestaurants(session.accessToken);
      const list = (
        Array.isArray(rawData)
          ? rawData
          : Array.isArray((rawData as { data?: unknown[] })?.data)
            ? (rawData as { data: unknown[] }).data
            : []
      ) as Array<Record<string, unknown>>;

      const mapped = list.map((item, index) => ({
        id: String(item.id ?? item.restaurantId ?? `restaurant-${index}`),
        restaurantId:
          (item.restaurantId as string) ||
          (item.id as string) ||
          `RST${String(index + 1).padStart(3, "0")}`,
        displayName: String(item.displayName ?? item.name ?? "Restaurant").trim(),
        restaurantType: normalizeRestaurantType(String(item.restaurantType ?? item.type ?? "")),
        address: String(item.address ?? "").trim(),
        addressLine1: String(item.addressLine1 ?? item.address_line1 ?? "").trim(),
        addressLine2: String(item.addressLine2 ?? item.address_line2 ?? "").trim(),
        city: String(item.city ?? "").trim(),
        province: String(item.province ?? item.state ?? "").trim(),
        postalCode: String(item.postalCode ?? item.postal_code ?? item.zipCode ?? "").trim(),
        country: String(item.country ?? "").trim(),
        mobileNumber: String(
          item.mobileNumber ?? item.mobile_number ?? item.mobile ?? ""
        ).trim(),
        email: String(item.email ?? "").trim(),
        website: String(item.website ?? "").trim(),
        brn: String(item.brn ?? item.businessRegistrationNumber ?? "").trim(),
        taxId: String(item.taxId ?? item.tin ?? "").trim(),
        isActive: Boolean(item.isActive),
        logoUrl: String(item.logoUrl ?? item.logo ?? item.image ?? "").trim() || null,
      }));

      const normalized = mapped.map((restaurant) => ({
        ...restaurant,
        addressLine1: restaurant.addressLine1 || restaurant.address || "",
      }));

      setRestaurants(normalized);
    } catch {
      setError("Failed to load restaurants.");
    } finally {
      setLoading(false);
    }
  };

  const loadRestaurantAdmins = async () => {
    setAdminLoading(true);
    setAdminError("");
    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");
      const rawData = await listRestaurantAdmins(session.accessToken);
      const list = (
        Array.isArray(rawData)
          ? rawData
          : Array.isArray((rawData as { data?: unknown[] })?.data)
            ? (rawData as { data: unknown[] }).data
            : []
      ) as Array<Record<string, unknown>>;

      const mapped = list.map((item, index) => ({
        id: String(
          item.id ??
          item._id ??
          item.userId ??
          item.user_id ??
          `${String(item.restaurantId ?? item.restaurant_id ?? "")}-${String(item.name ?? item.username ?? "")}-${index}`
        ),
        name: String(item.name ?? item.username ?? item.userName ?? "").trim(),
        restaurantId: String(item.restaurantId ?? item.restaurant_id ?? item.businessId ?? item.business_id ?? "").trim(),
      }));

      setCreatedAdmins(mapped.filter((admin) => admin.name && admin.restaurantId));
    } catch {
      setAdminError("Failed to load restaurant admins.");
    } finally {
      setAdminLoading(false);
    }
  };

  const handleToggleRestaurantActive = async (restaurant: Restaurant, nextActive: boolean) => {
    const key = `${restaurant.id}:${restaurant.restaurantId}`;
    if (updatingRestaurantKey === key) return;

    setUpdatingRestaurantKey(key);
    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");

      const website = optionalUrlForPatch(restaurant.website);
      const logoUrl = optionalUrlForPatch(restaurant.logoUrl);

      await updateRestaurant(session.accessToken, restaurant.restaurantId, {
        displayName: restaurant.displayName,
        restaurantType: normalizeRestaurantType(restaurant.restaurantType),
        addressLine1: restaurant.addressLine1,
        addressLine2: restaurant.addressLine2,
        city: restaurant.city,
        province: restaurant.province,
        postalCode: restaurant.postalCode,
        country: restaurant.country,
        mobileNumber: restaurant.mobileNumber || "",
        email: restaurant.email,
        businessRegistrationNumber: restaurant.brn,
        taxId: restaurant.taxId,
        isActive: nextActive,
        ...(website ? { website } : {}),
        ...(logoUrl ? { logoUrl } : {}),
      });

      setRestaurants((prev) =>
        prev.map((r) =>
          r.id === restaurant.id && r.restaurantId === restaurant.restaurantId
            ? { ...r, isActive: nextActive }
            : r
        )
      );
      toast.success(nextActive ? "Restaurant activated." : "Restaurant set to inactive.");
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update restaurant.";
      toast.error(message);
    } finally {
      setUpdatingRestaurantKey(null);
    }
  };

  const handleSaveRestaurantEdit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (!editingRestaurant || isSavingRestaurantEdit) return;

    const trimmedDisplayName = restaurantEditForm.displayName.trim();
    const trimmedRestaurantType = restaurantEditForm.restaurantType.trim();
    const trimmedWebsite = restaurantEditForm.website.trim();
    const normalizedMobileNumber = normalizeMobileDigits(restaurantEditForm.mobileNumber);

    if (!trimmedDisplayName) {
      toast.error("Display name is required.");
      return;
    }

    if (normalizedMobileNumber.length < 10 || normalizedMobileNumber.length > 15) {
      toast.error("Mobile number must contain 10 to 15 digits.");
      return;
    }

    if (!isValidOptionalWebsite(trimmedWebsite)) {
      toast.error(WEBSITE_VALIDATION_MESSAGE);
      return;
    }

    setIsSavingRestaurantEdit(true);
    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");

      const payload = {
        displayName: trimmedDisplayName,
        restaurantType: normalizeRestaurantType(trimmedRestaurantType),
        addressLine1: restaurantEditForm.addressLine1.trim(),
        addressLine2: restaurantEditForm.addressLine2.trim(),
        city: restaurantEditForm.city.trim(),
        province: restaurantEditForm.province.trim(),
        postalCode: restaurantEditForm.postalCode.trim(),
        country: restaurantEditForm.country.trim(),
        mobileNumber: normalizedMobileNumber,
        email: restaurantEditForm.email.trim(),
        website: resolveOptionalUrlForSave(trimmedWebsite),
        businessRegistrationNumber: restaurantEditForm.businessRegistrationNumber.trim(),
        taxId: restaurantEditForm.taxId.trim(),
        isActive: restaurantEditForm.isActive,
        ...(restaurantEditLogoFile
          ? {}
          : { logoUrl: resolveOptionalUrlForSave(restaurantEditForm.logoUrl.trim()) }),
      };

      await updateRestaurantDetails(
        session.accessToken,
        editingRestaurant.restaurantId,
        payload,
        restaurantEditLogoFile ?? undefined
      );

      toast.success("Restaurant updated successfully.");
      closeEditRestaurantModal();
      await loadRestaurants();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update restaurant.";
      toast.error(message);
    } finally {
      setIsSavingRestaurantEdit(false);
    }
  };

  const handleAddRestaurant = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isSavingRestaurant) return;

    const trimmedId = restaurantAddForm.businessId.trim();
    const trimmedName = restaurantAddForm.displayName.trim();
    const trimmedRestaurantType = restaurantAddForm.restaurantType.trim();
    const trimmedAddress = restaurantAddForm.addressLine1.trim();
    const trimmedEmail = restaurantAddForm.email.trim();
    const trimmedWebsite = restaurantAddForm.website.trim();
    const trimmedBrn = restaurantAddForm.businessRegistrationNumber.trim();
    const trimmedTaxId = restaurantAddForm.taxId.trim();
    const normalizedMobileNumber = normalizeMobileDigits(restaurantAddForm.mobileNumber);

    if (!trimmedId) {
      toast.error("Business ID is required.");
      return;
    }

    if (!trimmedName) {
      toast.error("Display name is required.");
      return;
    }

    if (!trimmedRestaurantType) {
      toast.error("Restaurant type is required.");
      return;
    }

    if (!trimmedAddress) {
      toast.error("Address is required.");
      return;
    }

    if (normalizedMobileNumber && normalizedMobileNumber.length !== 10) {
      toast.error("Mobile number must contain exactly 10 digits.");
      return;
    }

    if (trimmedEmail && !isValidEmail(trimmedEmail)) {
      toast.error("Please enter a valid email address.");
      return;
    }

    if (trimmedWebsite && !isValidOptionalWebsite(trimmedWebsite)) {
      toast.error(WEBSITE_VALIDATION_MESSAGE);
      return;
    }

    setError("");
    setIsSavingRestaurant(true);
    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");
      await createRestaurant(
        session.accessToken,
        {
          id: trimmedId,
          displayName: trimmedName,
          restaurantType: normalizeRestaurantType(trimmedRestaurantType),
          addressLine1: trimmedAddress,
          addressLine2: restaurantAddForm.addressLine2.trim(),
          city: restaurantAddForm.city.trim(),
          province: restaurantAddForm.province.trim(),
          postalCode: restaurantAddForm.postalCode.trim(),
          country: restaurantAddForm.country.trim(),
          mobileNumber: normalizedMobileNumber,
          email: trimmedEmail || undefined,
          website: resolveOptionalUrlForSave(trimmedWebsite) ?? undefined,
          businessRegistrationNumber: trimmedBrn || undefined,
          taxId: trimmedTaxId || undefined,
          isActive: restaurantAddForm.isActive,
        },
        restaurantAddLogoFile ?? undefined
      );
      toast.success("Restaurant created successfully.");
      closeRestaurantModal();
      await loadRestaurants();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to create restaurant.";
      setError(message);
      toast.error(message);
    } finally {
      setIsSavingRestaurant(false);
    }
  };

  const handleAddRestaurantAdmin = async () => {
    if (isSavingRestaurantAdmin) return;

    const trimmedAdminName = adminName.trim();
    const trimmedRestaurantId = selectedRestaurantId.trim();

    setAdminError("");
    setAdminSuccess("");

    if (!trimmedRestaurantId) {
      setAdminError("Select a restaurant.");
      return;
    }

    if (!adminPassword.trim() || adminPassword.trim().length < 8) {
      setAdminError("Password must be at least 8 characters.");
      return;
    }

    if (!isValidAdminName(trimmedAdminName)) {
      setAdminError(
        "Admin name must start with a letter and be 3-50 characters (letters, numbers, space, . _ -)."
      );
      return;
    }

    const duplicateName = createdAdmins.some(
      (admin) =>
        admin.restaurantId === trimmedRestaurantId &&
        admin.name.toLowerCase() === trimmedAdminName.toLowerCase()
    );

    if (duplicateName) {
      setAdminError("This admin name is already added for the selected restaurant.");
      return;
    }

    setIsSavingRestaurantAdmin(true);
    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");

      await createRestaurantAdmin(session.accessToken, {
        restaurantId: trimmedRestaurantId,
        name: trimmedAdminName,
        password: adminPassword.trim(),
      });

      await loadRestaurantAdmins();
      closeAdminModal();
      setAdminSuccess("Restaurant admin created successfully.");
      toast.success("Restaurant admin created successfully.");
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to create restaurant admin.";
      setAdminError(message);
      toast.error(message);
    } finally {
      setIsSavingRestaurantAdmin(false);
    }
  };

  const handleUpdateRestaurantAdmin = async () => {
    if (!editingAdmin) return;
    const nextName = editAdminName.trim();
    const nextPassword = editAdminPassword.trim();

    if (!isValidAdminName(nextName)) {
      setAdminError(
        "Admin name must start with a letter and be 3-50 characters (letters, numbers, space, . _ -)."
      );
      return;
    }
    if (nextPassword && nextPassword.length < 8) {
      setAdminError("Password must be at least 8 characters.");
      return;
    }

    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");
      setIsEditingAdmin(true);
      setAdminError("");

      await updateRestaurantAdmin(session.accessToken, editingAdmin.id, {
        name: nextName,
        password: nextPassword || undefined,
      });

      toast.success("Restaurant admin updated successfully.");
      closeEditAdminModal();
      await loadRestaurantAdmins();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to update restaurant admin.";
      setAdminError(message);
      toast.error(message);
    } finally {
      setIsEditingAdmin(false);
    }
  };

  const handleDeleteRestaurantAdmin = async () => {
    if (!deletingAdmin) return;

    try {
      const session = getAuthSession();
      if (!session) throw new Error("Session not found");
      setIsDeletingAdmin(true);
      setAdminError("");

      await deleteRestaurantAdmin(session.accessToken, deletingAdmin.id);
      toast.success("Restaurant admin deleted successfully.");
      closeDeleteAdminModal();
      await loadRestaurantAdmins();
    } catch (err) {
      const message = err instanceof Error ? err.message : "Failed to delete restaurant admin.";
      setAdminError(message);
      toast.error(message);
    } finally {
      setIsDeletingAdmin(false);
    }
  };

  useEffect(() => {
    // Run loaders asynchronously to avoid synchronous setState in the effect body.
    Promise.resolve().then(() => {
      void loadRestaurants();
      void loadRestaurantAdmins();
    });
  }, []);

  const getRestaurantNameById = useCallback((restaurantId: string) => {
    const restaurant = restaurants.find((item) => item.restaurantId === restaurantId);
    return restaurant?.displayName || "Unknown Restaurant";
  }, [restaurants]);

  const restaurantSelectOptions = useMemo(
    () =>
      restaurants.map((restaurant) => ({
        value: restaurant.restaurantId,
        label: `${restaurant.displayName} (${restaurant.restaurantId})`,
      })),
    [restaurants]
  );

  const filteredRestaurants = useMemo(() => {
    const query = restaurantSearch.trim().toLowerCase();
    if (!query) return restaurants;

    return restaurants.filter((restaurant) =>
      `${restaurant.displayName} ${restaurant.restaurantId}`.toLowerCase().includes(query)
    );
  }, [restaurants, restaurantSearch]);

  const filteredAdmins = useMemo(() => {
    const query = adminSearch.trim().toLowerCase();
    if (!query) return createdAdmins;

    return createdAdmins.filter((admin) => {
      const restaurantName = getRestaurantNameById(admin.restaurantId);
      return `${admin.name} ${admin.restaurantId} ${restaurantName}`
        .toLowerCase()
        .includes(query);
    });
  }, [createdAdmins, adminSearch, getRestaurantNameById]);

  const restaurantTotalPages = Math.max(1, Math.ceil(filteredRestaurants.length / restaurantPageSize));
  const effectiveRestaurantPage = Math.min(Math.max(1, restaurantPage), restaurantTotalPages);
  const restaurantPaged = useClientPagedSlice(
    filteredRestaurants,
    effectiveRestaurantPage,
    restaurantPageSize
  );

  const adminTotalPages = Math.max(1, Math.ceil(filteredAdmins.length / adminPageSize));
  const effectiveAdminPage = Math.min(Math.max(1, adminPage), adminTotalPages);
  const adminPaged = useClientPagedSlice(filteredAdmins, effectiveAdminPage, adminPageSize);

  const pageTitle = activeTab === "admins" ? "Manage Restaurent Admin" : "Manage Restaurent";
  const headerActionLabel = activeTab === "admins"
    ? (pageType === "Users" ? "Add User" : "Add Restaurant Admin")
    : "Add Restaurant";
  const handleHeaderAction = activeTab === "admins" ? openAdminModal : openRestaurantModal;

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">{pageTitle}</h1>
        <button
          type="button"
          onClick={handleHeaderAction}
          className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600"
        >
          {headerActionLabel}
        </button>
      </div>
      {showTabSwitcher ? (
        <div className="mt-6 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-1 dark:border-gray-700 dark:bg-gray-900">
          <button
            type="button"
            onClick={() => setActiveTab("restaurants")}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${activeTab === "restaurants"
                ? "bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white"
                : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
          >
            Manage Restaurants
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("admins")}
            className={`rounded-md px-4 py-2 text-sm font-medium transition-colors ${activeTab === "admins"
                ? "bg-white text-gray-900 shadow-sm dark:bg-gray-800 dark:text-white"
                : "text-gray-600 hover:text-gray-900 dark:text-gray-400 dark:hover:text-white"
              }`}
          >
            Manage Restaurant Admins
          </button>
        </div>
      ) : null}

      {activeTab === "restaurants" ? (
        <section className="mt-6 space-y-4">
          <div className="rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
            <div className="mb-4">
              <input
                type="text"
                value={restaurantSearch}
                onChange={(e) => {
                  setRestaurantSearch(e.target.value);
                  setRestaurantPage(1);
                }}
                placeholder="Search by restaurant name or ID"
                className="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 md:max-w-sm"
              />
            </div>
            <div className="overflow-x-auto transition-opacity duration-200">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-3">Restaurant</th>
                    <th className="px-3 py-3">Restaurant ID</th>
                    <th className="px-3 py-3">Status</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {loading ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                        Loading restaurants...
                      </td>
                    </tr>
                  ) : filteredRestaurants.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                        No restaurants found.
                      </td>
                    </tr>
                  ) : (
                    restaurantPaged.slice.map((restaurant) => (
                      <tr key={restaurant.id}>
                        <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                          {restaurant.displayName}
                        </td>
                        <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {restaurant.restaurantId}
                        </td>
                        <td className="px-3 py-3 text-sm">
                          <StatusToggleControl
                            checked={restaurant.isActive}
                            busy={updatingRestaurantKey === `${restaurant.id}:${restaurant.restaurantId}`}
                            onChange={(checked) => void handleToggleRestaurantActive(restaurant, checked)}
                            ariaLabel={`${restaurant.displayName} is ${restaurant.isActive ? "active" : "inactive"}`}
                          />
                        </td>
                        <td className="px-3 py-3 text-right">
                          <button
                            type="button"
                            onClick={() => openEditRestaurantModal(restaurant)}
                            className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                          >
                            Edit
                          </button>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!loading ? (
              <ClientTablePagination
                page={restaurantPaged.safePage}
                totalPages={restaurantPaged.totalPages}
                totalItems={restaurantPaged.total}
                pageSize={restaurantPageSize}
                rangeFrom={restaurantPaged.rangeFrom}
                rangeTo={restaurantPaged.rangeTo}
                onPageChange={setRestaurantPage}
                onPageSizeChange={(size) => {
                  setRestaurantPageSize(size);
                  setRestaurantPage(1);
                }}
                disabled={loading}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      {activeTab === "admins" ? (
        <section className="mt-6 space-y-4">
          <div className="rounded-xl border border-gray-200 p-5 sm:p-6 dark:border-gray-800">
            <div className="mb-4">
              <input
                type="text"
                value={adminSearch}
                onChange={(e) => {
                  setAdminSearch(e.target.value);
                  setAdminPage(1);
                }}
                placeholder="Search by admin name, restaurant, or ID"
                className="h-10 w-full rounded-lg border border-gray-300 bg-transparent px-3 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 md:max-w-sm"
              />
            </div>
            <div className="overflow-x-auto transition-opacity duration-200">
              <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
                <thead>
                  <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                    <th className="px-3 py-3">Admin Name</th>
                    <th className="px-3 py-3">Restaurant</th>
                    <th className="px-3 py-3">Restaurant ID</th>
                    <th className="px-3 py-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
                  {adminLoading ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                        Loading restaurant admins...
                      </td>
                    </tr>
                  ) : filteredAdmins.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400">
                        No restaurant admins found.
                      </td>
                    </tr>
                  ) : (
                    adminPaged.slice.map((admin) => (
                      <tr key={admin.id}>
                        <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                          {admin.name}
                        </td>
                        <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {getRestaurantNameById(admin.restaurantId)}
                        </td>
                        <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                          {admin.restaurantId}
                        </td>
                        <td className="px-3 py-3 text-right">
                          <div className="inline-flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openEditAdminModal(admin)}
                              className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => openDeleteAdminModal(admin)}
                              className="rounded-md border border-error-300 px-2.5 py-1 text-xs text-error-600 hover:bg-error-50 dark:border-error-500/50 dark:text-error-400 dark:hover:bg-error-500/10"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>

            {!adminLoading ? (
              <ClientTablePagination
                page={adminPaged.safePage}
                totalPages={adminPaged.totalPages}
                totalItems={adminPaged.total}
                pageSize={adminPageSize}
                rangeFrom={adminPaged.rangeFrom}
                rangeTo={adminPaged.rangeTo}
                onPageChange={setAdminPage}
                onPageSizeChange={(size) => {
                  setAdminPageSize(size);
                  setAdminPage(1);
                }}
                disabled={adminLoading}
              />
            ) : null}
          </div>
        </section>
      ) : null}

      <Modal
        isOpen={showAddRestaurantForm}
        onClose={closeRestaurantModal}
        allowDismiss={!isSavingRestaurant}
        className="max-w-6xl p-0 sm:p-0"
      >
        <div className="overflow-hidden">
          <div className="sticky top-0 z-20 flex flex-col gap-4 border-b border-gray-200 bg-white/95 px-5 py-4 backdrop-blur-sm dark:border-gray-800 dark:bg-gray-900/95 sm:flex-row sm:items-start sm:justify-between sm:px-6">
            <div className="min-w-0 pr-10">
              <h3 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                Add Restaurant
              </h3>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                Create a new restaurant profile for POS and reports. Fields marked with{" "}
                <span className="text-error-500">*</span> are required.
              </p>
            </div>
            <Button
              type="submit"
              form="superadmin-restaurant-add-form"
              size="sm"
              disabled={isSavingRestaurant}
              className="shrink-0"
            >
              {isSavingRestaurant ? "Saving..." : "Save Restaurant"}
            </Button>
          </div>

          <form
            id="superadmin-restaurant-add-form"
            className="p-5 sm:p-6"
            onSubmit={handleAddRestaurant}
          >
            <RestaurantProfileFormFields
              values={restaurantAddForm}
              onChange={(patch) => setRestaurantAddForm((prev) => ({ ...prev, ...patch }))}
              logoPreviewSrc={restaurantAddLogoPreviewSrc}
              onLogoFileSelect={applyRestaurantAddLogoFile}
              businessIdAccess="editable"
              restaurantTypeAccess="editable"
              businessRegistrationNumberAccess="editable"
              taxIdAccess="editable"
              isActive={restaurantAddForm.isActive}
              onIsActiveChange={(value) =>
                setRestaurantAddForm((prev) => ({ ...prev, isActive: value }))
              }
              legalSectionDescription="Set the business ID, legal identifiers, and activation status."
              showRequiredMarks
            />
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(editingRestaurant)}
        onClose={closeEditRestaurantModal}
        className="max-w-6xl p-0 sm:p-0"
      >
        <div className="overflow-hidden">
          <div className="sticky top-0 z-20 flex flex-col gap-4 border-b border-gray-200 bg-white/95 px-5 py-4 backdrop-blur-sm dark:border-gray-800 dark:bg-gray-900/95 sm:flex-row sm:items-start sm:justify-between sm:px-6">
            <div className="min-w-0 pr-10">
              <h3 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
                Edit Restaurant
              </h3>
              <p className="mt-1 text-sm text-gray-600 dark:text-gray-400">
                Update the public profile shown across POS and reports.
              </p>
            </div>
            <Button
              type="submit"
              form="superadmin-restaurant-edit-form"
              size="sm"
              disabled={isSavingRestaurantEdit}
              className="shrink-0"
            >
              {isSavingRestaurantEdit ? "Saving..." : "Save Restaurant Details"}
            </Button>
          </div>

          <form
            id="superadmin-restaurant-edit-form"
            className="p-5 sm:p-6"
            onSubmit={handleSaveRestaurantEdit}
          >
            <RestaurantProfileFormFields
              values={restaurantEditForm}
              onChange={(patch) => setRestaurantEditForm((prev) => ({ ...prev, ...patch }))}
              logoPreviewSrc={restaurantEditLogoPreviewSrc}
              onLogoFileSelect={applyRestaurantEditLogoFile}
              restaurantTypeAccess="editable"
              businessRegistrationNumberAccess="editable"
              taxIdAccess="editable"
              isActive={restaurantEditForm.isActive}
              onIsActiveChange={(value) =>
                setRestaurantEditForm((prev) => ({ ...prev, isActive: value }))
              }
              legalSectionDescription="Manage legal identifiers and restaurant activation status."
            />
          </form>
        </div>
      </Modal>

      <Modal
        isOpen={showAddAdminForm}
        onClose={closeAdminModal}
        allowDismiss={!isSavingRestaurantAdmin}
        className="max-w-130 p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Restaurant Admin
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Creates a login for the selected restaurant. Password must be at least 8 characters.
            </p>
          </div>

          <div>
            <Label htmlFor="add-restaurant-admin-restaurant">
              Restaurant <span className="text-error-500">*</span>
            </Label>
            <SearchableSelect
              id="add-restaurant-admin-restaurant"
              options={restaurantSelectOptions}
              value={selectedRestaurantId}
              onChange={setSelectedRestaurantId}
              placeholder="Select restaurant"
              searchPlaceholder="Search by name or ID..."
              emptyMessage="No restaurants found."
              disabled={loading || restaurantSelectOptions.length === 0}
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Admin Name <span className="text-error-500">*</span>
            </label>
            <input
              type="text"
              value={adminName}
              onChange={(e) => setAdminName(e.target.value)}
              placeholder="Admin name"
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Password <span className="text-error-500">*</span>
            </label>
            <input
              type="password"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="At least 8 characters"
              autoComplete="new-password"
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90 dark:placeholder:text-white/30 dark:focus:border-brand-800"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeAdminModal}
              disabled={isSavingRestaurantAdmin}
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleAddRestaurantAdmin}
              disabled={
                isSavingRestaurantAdmin ||
                !selectedRestaurantId.trim() ||
                !adminName.trim() ||
                !adminPassword.trim() ||
                adminPassword.trim().length < 8
              }
              className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isSavingRestaurantAdmin ? "Saving..." : "Save Restaurant Admin"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(editingAdmin)}
        onClose={closeEditAdminModal}
        className="max-w-130 p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Edit Restaurant Admin
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Update the admin name and optionally set a new password (min 8 characters).
            </p>
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Admin Name <span className="text-error-500">*</span>
            </label>
            <input
              type="text"
              value={editAdminName}
              onChange={(e) => setEditAdminName(e.target.value)}
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
          </div>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              New Password
            </label>
            <input
              type="password"
              value={editAdminPassword}
              onChange={(e) => setEditAdminPassword(e.target.value)}
              placeholder="Leave blank to keep existing"
              autoComplete="new-password"
              className="h-11 w-full rounded-lg border border-gray-300 bg-transparent px-4 py-2.5 text-sm text-gray-800 shadow-theme-xs focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeEditAdminModal}
              disabled={isEditingAdmin}
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleUpdateRestaurantAdmin}
              disabled={isEditingAdmin || !editAdminName.trim()}
              className="inline-flex items-center justify-center rounded-lg bg-brand-500 px-4 py-2 text-sm font-medium text-white hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isEditingAdmin ? "Saving..." : "Save Changes"}
            </button>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(deletingAdmin)}
        onClose={closeDeleteAdminModal}
        className="max-w-130 p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Delete Restaurant Admin
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              This action cannot be undone.
            </p>
          </div>

          {deletingAdmin ? (
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4 text-sm text-gray-700 dark:border-gray-800 dark:bg-gray-900/40 dark:text-gray-300">
              <div className="flex items-center justify-between gap-3">
                <span className="font-medium">{deletingAdmin.name}</span>
                <span className="text-xs text-gray-500 dark:text-gray-400">
                  {deletingAdmin.restaurantId}
                </span>
              </div>
            </div>
          ) : null}

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={closeDeleteAdminModal}
              disabled={isDeletingAdmin}
              className="inline-flex items-center justify-center rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleDeleteRestaurantAdmin}
              disabled={isDeletingAdmin}
              className="inline-flex items-center justify-center rounded-lg bg-error-600 px-4 py-2 text-sm font-medium text-white hover:bg-error-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isDeletingAdmin ? "Deleting..." : "Delete"}
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

