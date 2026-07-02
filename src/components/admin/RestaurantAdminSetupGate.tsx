'use client';

import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import { Modal } from '@/components/ui/modal';
import { TableIcon } from '@/icons';
import {
  clearAuthSession,
  createRegister,
  getAuthSession,
  listRegisters,
  logout,
  Register,
} from '@/lib/auth';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import toast from 'react-hot-toast';

export default function RestaurantAdminSetupGate() {
  const router = useRouter();
  const [isInitializing, setIsInitializing] = useState(true);
  const [registers, setRegisters] = useState<Register[]>([]);

  const [registerName, setRegisterName] = useState('');
  const [registerError, setRegisterError] = useState('');
  const [isCreatingRegister, setIsCreatingRegister] = useState(false);

  const hasRegister = registers.length > 0;
  const showSetupModal = !isInitializing && !hasRegister;

  const loadSetupData = useCallback(async () => {
    const session = getAuthSession();
    if (!session || session.user.role !== 'admin') {
      return;
    }

    const registerRows = await listRegisters(
      session.accessToken,
      session.user.restaurantId,
    );
    return { registerRows };
  }, []);

  useEffect(() => {
    let cancelled = false;

    void (async () => {
      await Promise.resolve();
      if (cancelled) return;

      try {
        const result = await loadSetupData();
        if (cancelled) return;

        if (result) {
          setRegisters(result.registerRows);
        }
      } catch (error) {
        if (!cancelled) {
          toast.error(
            error instanceof Error
              ? error.message
              : 'Failed to load restaurant setup.',
          );
        }
      } finally {
        if (!cancelled) {
          setIsInitializing(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [loadSetupData]);

  const handleCreateRegister = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    const trimmed = registerName.trim();
    if (!trimmed) {
      setRegisterError('Register name is required.');
      return;
    }

    const session = getAuthSession();
    if (!session) {
      toast.error('Session expired. Please sign in again.');
      return;
    }

    setIsCreatingRegister(true);
    setRegisterError('');
    try {
      const created = await createRegister(session.accessToken, {
        name: trimmed,
      });
      setRegisters((prev) => [...prev, created]);
      setRegisterName('');
      toast.success(`Register "${created.name}" created.`);
    } catch (error) {
      setRegisterError(
        error instanceof Error ? error.message : 'Failed to create register.',
      );
    } finally {
      setIsCreatingRegister(false);
    }
  };

  const handleLogout = useCallback(async () => {
    const session = getAuthSession();
    try {
      if (session?.refreshToken) {
        await logout(session.refreshToken, session.accessToken);
      }
    } catch {
      // Local sign-out still proceeds.
    } finally {
      clearAuthSession();
      router.replace('/signin');
    }
  }, [router]);

  if (!showSetupModal) {
    return null;
  }

  return (
    <Modal
      isOpen={showSetupModal}
      onClose={() => {}}
      showCloseButton={false}
      allowDismiss={false}
      className="max-w-lg m-4 p-6 sm:p-8"
    >
      <div className="pr-0 sm:pr-2">
        <h2 className="text-xl font-semibold text-gray-800 dark:text-white/90">
          Create a register
        </h2>
        <p className="mt-2 text-sm text-gray-600 dark:text-gray-400">
          Add at least one POS register before using SnapServe. Cashiers pick a
          register when they sign in.
        </p>

        <section className="mt-5 rounded-xl border border-gray-200 p-4 dark:border-gray-700">
          <div className="flex items-start gap-3">
            <div className="mt-0.5 rounded-lg bg-brand-500/12 p-2 text-brand-600 dark:text-brand-400">
              <TableIcon fontSize="small" />
            </div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-semibold text-gray-800 dark:text-white/90">
                Register
              </h3>
              <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                Example: Counter 1, Main Terminal, or Drive-through.
              </p>

              <form className="mt-3 space-y-3" onSubmit={handleCreateRegister}>
                <div>
                  <Label>Register name</Label>
                  <Input
                    type="text"
                    value={registerName}
                    onChange={(event) => {
                      setRegisterName(event.target.value);
                      setRegisterError('');
                    }}
                    placeholder="e.g. Counter 1"
                    disabled={isCreatingRegister}
                  />
                  {registerError ? (
                    <p className="mt-1 text-sm text-error-600 dark:text-error-400">
                      {registerError}
                    </p>
                  ) : null}
                </div>
                <Button type="submit" size="sm" disabled={isCreatingRegister}>
                  {isCreatingRegister ? 'Creating...' : 'Create register'}
                </Button>
              </form>
            </div>
          </div>
        </section>

        <div className="mt-6 flex justify-end">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="w-full sm:w-auto"
            onClick={handleLogout}
          >
            Log out
          </Button>
        </div>
      </div>
    </Modal>
  );
}
