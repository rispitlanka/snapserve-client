'use client';

import {
  AdminTableFrame,
  AdminTableSection,
} from '@/components/admin/AdminTable';
import AppLoader from '@/components/common/AppLoader';
import ClientTablePagination from '@/components/common/ClientTablePagination';
import Label from '@/components/form/Label';
import Input from '@/components/form/input/InputField';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { ROLE_DASHBOARD_ROUTE, getAuthSession } from '@/lib/auth';
import { createCustomer, listCustomers, type Customer } from '@/lib/customers';
import { useClientPagedSlice } from '@/lib/pagination/clientPaging';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import toast from 'react-hot-toast';

type CustomerFormState = {
  name: string;
  mobileNumber: string;
};

const emptyCustomerForm: CustomerFormState = {
  name: '',
  mobileNumber: '',
};

const normalizeText = (value: string) => value.trim().toLowerCase();
const CUSTOMER_BREADCRUMB_EVENT = 'app:customer-breadcrumb-label-updated';
const setCustomerBreadcrumbName = (
  customerId: string,
  customerName: string,
) => {
  if (typeof window === 'undefined') return;
  const trimmedId = customerId.trim();
  const trimmedName = customerName.trim();
  if (!trimmedId || !trimmedName) return;
  try {
    window.sessionStorage.setItem(
      `customer-breadcrumb:${trimmedId}`,
      trimmedName,
    );
    window.dispatchEvent(new Event(CUSTOMER_BREADCRUMB_EVENT));
  } catch {
    // ignore cache write failures
  }
};

const getValue = (record: Record<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
    if (typeof value === 'number' && Number.isFinite(value))
      return String(value);
  }
  return '';
};

type CustomerSortOption = 'name' | 'recent' | 'loyalty_high';

const loyaltyPointsNumber = (row: Record<string, unknown>) => {
  const raw = getValue(row, [
    'loyaltyPoints',
    'pointsBalance',
    'loyalty_points',
    'points',
  ]);
  const n = Number(raw);
  return Number.isFinite(n) ? n : 0;
};

export default function ManageCustomersClient() {
  const router = useRouter();
  const [sessionReady, setSessionReady] = useState(false);
  const [userRole, setUserRole] = useState<'admin' | 'cashier' | null>(null);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [isLoadingCustomers, setIsLoadingCustomers] = useState(false);
  const [isSavingCustomer, setIsSavingCustomer] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [isCustomerModalOpen, setIsCustomerModalOpen] = useState(false);
  const [customerForm, setCustomerForm] =
    useState<CustomerFormState>(emptyCustomerForm);
  const [customerPage, setCustomerPage] = useState(1);
  const [customerPageSize, setCustomerPageSize] = useState(10);
  const [customerSort, setCustomerSort] = useState<CustomerSortOption>('name');

  const refreshCustomers = async () => {
    const session = getAuthSession();
    if (!session) return;
    setIsLoadingCustomers(true);
    try {
      setCustomers(await listCustomers(session.accessToken));
    } catch (loadError) {
      toast.error(
        loadError instanceof Error
          ? loadError.message
          : 'Failed to load customers.',
      );
    } finally {
      setIsLoadingCustomers(false);
    }
  };

  useEffect(() => {
    const initialize = async () => {
      const session = getAuthSession();
      if (!session) {
        router.replace('/signin');
        return;
      }

      if (session.user.role !== 'cashier' && session.user.role !== 'admin') {
        router.replace(ROLE_DASHBOARD_ROUTE[session.user.role]);
        return;
      }

      setUserRole(session.user.role);
      setSessionReady(true);
      await refreshCustomers();
    };

    void initialize();
  }, [router]);

  const filteredCustomers = useMemo(() => {
    const query = normalizeText(searchQuery);
    if (!query) return customers;
    return customers.filter((record) => {
      const row = record as Record<string, unknown>;
      const searchable = [
        getValue(row, ['name', 'customerName']),
        getValue(row, ['mobileNumber', 'phone', 'contactNumber', 'mobile']),
        getValue(row, [
          'address',
          'deliveryAddress',
          'streetAddress',
          'location',
        ]),
        getValue(row, [
          'loyaltyPoints',
          'pointsBalance',
          'loyalty_points',
          'points',
        ]),
      ]
        .join(' ')
        .toLowerCase();
      return searchable.includes(query);
    });
  }, [customers, searchQuery]);

  const sortedCustomers = useMemo(() => {
    const list = [...filteredCustomers];
    if (customerSort === 'name') {
      list.sort((a, b) => {
        const ra = a as Record<string, unknown>;
        const rb = b as Record<string, unknown>;
        return getValue(ra, ['name', 'customerName']).localeCompare(
          getValue(rb, ['name', 'customerName']),
          undefined,
          { sensitivity: 'base' },
        );
      });
    } else if (customerSort === 'loyalty_high') {
      list.sort((a, b) => {
        const ra = a as Record<string, unknown>;
        const rb = b as Record<string, unknown>;
        const diff = loyaltyPointsNumber(rb) - loyaltyPointsNumber(ra);
        if (diff !== 0) return diff;
        return getValue(ra, ['name', 'customerName']).localeCompare(
          getValue(rb, ['name', 'customerName']),
          undefined,
          { sensitivity: 'base' },
        );
      });
    } else {
      list.sort((a, b) => {
        const ra = a as Record<string, unknown>;
        const rb = b as Record<string, unknown>;
        const ta = Date.parse(getValue(ra, ['createdAt', 'created_at'])) || 0;
        const tb = Date.parse(getValue(rb, ['createdAt', 'created_at'])) || 0;
        if (tb !== ta) return tb - ta;
        return getValue(ra, ['name', 'customerName']).localeCompare(
          getValue(rb, ['name', 'customerName']),
          undefined,
          { sensitivity: 'base' },
        );
      });
    }
    return list;
  }, [filteredCustomers, customerSort]);

  const customerTotalPages = Math.max(
    1,
    Math.ceil(sortedCustomers.length / customerPageSize),
  );
  const effectiveCustomerPage = Math.min(
    Math.max(1, customerPage),
    customerTotalPages,
  );
  const pagedCustomers = useClientPagedSlice(
    sortedCustomers,
    effectiveCustomerPage,
    customerPageSize,
  );

  const openCustomerModal = () => {
    setCustomerForm(emptyCustomerForm);
    setIsCustomerModalOpen(true);
  };

  const closeCustomerModal = () => {
    setIsCustomerModalOpen(false);
    setCustomerForm(emptyCustomerForm);
  };

  const handleCustomerSave = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();

    const name = customerForm.name.trim();
    const mobileRaw = customerForm.mobileNumber.trim();
    const mobileNumber = mobileRaw.replace(/\D/g, '');

    if (!name) {
      toast.error('Customer name is required.');
      return;
    }

    if (!mobileRaw) {
      toast.error('Mobile number is required.');
      return;
    }

    if (!/^[0-9]{10,15}$/.test(mobileNumber)) {
      toast.error('Mobile number must be 10-15 digits (numbers only).');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session not found. Please sign in again.');
      return;
    }

    setIsSavingCustomer(true);
    try {
      await createCustomer(session.accessToken, {
        name,
        mobileNumber,
      });
      toast.success('Customer created successfully.');
      closeCustomerModal();
      await refreshCustomers();
    } catch (saveError) {
      const message =
        saveError instanceof Error
          ? saveError.message
          : 'Failed to create customer.';
      toast.error(message);
    } finally {
      setIsSavingCustomer(false);
    }
  };

  if (!sessionReady) {
    return <AppLoader message="Loading customers..." />;
  }

  const showInitialCustomersLoader =
    isLoadingCustomers && customers.length === 0;
  if (showInitialCustomersLoader) {
    return <AppLoader message="Loading customers..." />;
  }

  return (
    <div className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5 sm:p-6 dark:border-gray-800 dark:bg-white/3">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-2xl font-semibold text-gray-800 dark:text-white/90">
          Manage Customers
        </h1>
        <div className="flex flex-wrap items-center gap-2 sm:justify-end">
          {!isLoadingCustomers && customers.length > 0 ? (
            <div className="flex items-center gap-2">
              <span className="shrink-0 text-sm font-medium text-gray-700 dark:text-gray-400">
                Sort
              </span>
              <select
                id="manage-customers-sort"
                value={customerSort}
                onChange={(event) => {
                  setCustomerSort(event.target.value as CustomerSortOption);
                  setCustomerPage(1);
                }}
                className="h-10 min-w-44 rounded-lg border border-gray-300 bg-transparent px-3 py-2 text-sm text-gray-800 focus:border-brand-300 focus:outline-hidden focus:ring-3 focus:ring-brand-500/10 dark:border-gray-700 dark:bg-gray-900 dark:text-white/90"
              >
                <option value="name">Name (A–Z)</option>
                <option value="recent">Recent (newest first)</option>
                <option value="loyalty_high">
                  Loyalty points (high to low)
                </option>
              </select>
            </div>
          ) : null}
          {userRole === 'cashier' ? (
            <Button type="button" size="sm" onClick={openCustomerModal}>
              Add Customer
            </Button>
          ) : null}
        </div>
      </div>

      <AdminTableSection>
        <Input
          type="text"
          value={searchQuery}
          onChange={(event) => {
            setSearchQuery(event.target.value);
            setCustomerPage(1);
          }}
          placeholder="Search by name, mobile number, address, or loyalty points"
          className="h-10! md:max-w-sm"
        />

        <AdminTableFrame>
          <table className="min-w-full divide-y divide-gray-200 dark:divide-gray-700">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-gray-500 dark:text-gray-400">
                <th className="px-3 py-3">Name</th>
                <th className="px-3 py-3">Mobile Number</th>
                <th className="px-3 py-3">Loyalty Points</th>
                <th className="px-3 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 dark:divide-gray-800">
              {isLoadingCustomers ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    Loading customers...
                  </td>
                </tr>
              ) : sortedCustomers.length === 0 ? (
                <tr>
                  <td
                    colSpan={4}
                    className="px-3 py-6 text-sm text-gray-500 dark:text-gray-400"
                  >
                    {customers.length === 0
                      ? 'No customers found.'
                      : 'No customers match your search.'}
                  </td>
                </tr>
              ) : (
                pagedCustomers.slice.map((record) => {
                  const row = record as Record<string, unknown>;
                  return (
                    <tr key={record.id}>
                      <td className="px-3 py-3 text-sm text-gray-800 dark:text-gray-100">
                        {getValue(row, ['name', 'customerName']) || '-'}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {getValue(row, [
                          'mobileNumber',
                          'phone',
                          'contactNumber',
                          'mobile',
                        ]) || '-'}
                      </td>
                      <td className="px-3 py-3 text-sm text-gray-600 dark:text-gray-300">
                        {getValue(row, [
                          'loyaltyPoints',
                          'pointsBalance',
                          'loyalty_points',
                          'points',
                        ]) || '0'}
                      </td>
                      <td className="px-3 py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            const customerName = getValue(row, [
                              'name',
                              'customerName',
                            ]);
                            const mobile = getValue(row, [
                              'mobileNumber',
                              'phone',
                              'contactNumber',
                              'mobile',
                            ]) as string;
                            setCustomerBreadcrumbName(mobile, customerName);
                            router.push(
                              `/manage-customers/${encodeURIComponent(mobile)}`,
                            );
                          }}
                          className="rounded-md border border-gray-300 px-2.5 py-1 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-300 dark:hover:bg-gray-800"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </AdminTableFrame>

        {!isLoadingCustomers ? (
          <ClientTablePagination
            page={pagedCustomers.safePage}
            totalPages={pagedCustomers.totalPages}
            totalItems={pagedCustomers.total}
            pageSize={customerPageSize}
            rangeFrom={pagedCustomers.rangeFrom}
            rangeTo={pagedCustomers.rangeTo}
            onPageChange={setCustomerPage}
            onPageSizeChange={(size) => {
              setCustomerPageSize(size);
              setCustomerPage(1);
            }}
            disabled={isLoadingCustomers}
          />
        ) : null}
      </AdminTableSection>

      <Modal
        isOpen={isCustomerModalOpen && userRole === 'cashier'}
        onClose={closeCustomerModal}
        className="max-w-130 p-4 sm:p-6"
      >
        <div className="space-y-5">
          <div>
            <h3 className="text-xl font-semibold text-gray-800 dark:text-white/90">
              Add Customer
            </h3>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Create a customer record for cashier transactions.
            </p>
          </div>

          <form className="space-y-4" onSubmit={handleCustomerSave}>
            <div>
              <Label>Name</Label>
              <Input
                type="text"
                value={customerForm.name}
                onChange={(event) =>
                  setCustomerForm((prev) => ({
                    ...prev,
                    name: event.target.value,
                  }))
                }
                placeholder="Customer name"
              />
            </div>

            <div>
              <Label>Mobile Number</Label>
              <Input
                type="tel"
                value={customerForm.mobileNumber}
                onChange={(event) =>
                  setCustomerForm((prev) => ({
                    ...prev,
                    mobileNumber: event.target.value,
                  }))
                }
                placeholder="9835543210"
              />
            </div>

            <div className="flex items-center justify-end gap-3">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={closeCustomerModal}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={isSavingCustomer}>
                {isSavingCustomer ? 'Saving...' : 'Save Customer'}
              </Button>
            </div>
          </form>
        </div>
      </Modal>
    </div>
  );
}
