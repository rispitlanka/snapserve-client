'use client';
import Checkbox from '@/components/form/input/Checkbox';
import Input from '@/components/form/input/InputField';
import Label from '@/components/form/Label';
import Button from '@/components/ui/button/Button';
import {
  DollarLineIcon,
  EnvelopeIcon,
  EyeCloseIcon,
  EyeIcon,
  LockIcon,
  UserIcon,
} from '@/icons';
import {
  clearAuthSession,
  getAuthSession,
  login,
  parseAuthSession,
  ROLE_DASHBOARD_ROUTE,
  saveAuthSession,
  UserRole,
} from '@/lib/auth';
import { fetchAndCacheRestaurantPosSettings } from '@/lib/restaurant/restaurant-pos-settings-storage';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import React, { useEffect, useState } from 'react';
import toast from 'react-hot-toast';

export default function SignInForm() {
  const router = useRouter();
  const [showPassword, setShowPassword] = useState(false);
  const [isChecked, setIsChecked] = useState(false);
  const [restaurantId, setRestaurantId] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const session = getAuthSession();
    const role = session?.user?.role as UserRole | undefined;
    if (role && role in ROLE_DASHBOARD_ROUTE) {
      router.replace(ROLE_DASHBOARD_ROUTE[role]);
    }
  }, [router]);

  const handleSignIn = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    try {
      const hasRestaurantOrName = Boolean(restaurantId.trim() || name.trim());
      const hasBothRestaurantAndName = Boolean(
        restaurantId.trim() && name.trim(),
      );

      // Superadmin flow: allow password-only login.
      // Restaurant-scoped flow: if one identity field is entered, require both.
      if (hasRestaurantOrName && !hasBothRestaurantAndName) {
        setError('Enter both Business ID and Username, or leave both empty.');
        setIsSubmitting(false);
        return;
      }

      if (!password) {
        setError('Password is required.');
        setIsSubmitting(false);
        return;
      }

      const response = await login({
        restaurantId: hasBothRestaurantAndName
          ? restaurantId.trim()
          : undefined,
        name: hasBothRestaurantAndName ? name.trim() : undefined,
        password,
      });

      let session = parseAuthSession(response);
      if (hasBothRestaurantAndName) {
        const loginName = name.trim();
        const parsedName = session.user.name?.trim() ?? '';
        if (!parsedName || parsedName.toLowerCase() === session.user.role) {
          session = {
            ...session,
            user: {
              ...session.user,
              name: loginName,
            },
          };
        }
      }
      if (!(session.user.role in ROLE_DASHBOARD_ROUTE)) {
        clearAuthSession();
        throw new Error(
          'This account does not have a web dashboard in SnapServe.',
        );
      }
      saveAuthSession(session);

      if (session.user.role === 'cashier') {
        try {
          await fetchAndCacheRestaurantPosSettings(
            session.accessToken,
            session.user.restaurantId,
          );
        } catch {
          /* POS falls back to defaults until next refresh */
        }
      }

      toast.success('Signed in successfully.');

      // Redirect based on user role to their respective dashboard
      const redirectTo = ROLE_DASHBOARD_ROUTE[session.user.role];
      router.push(redirectTo);
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : 'Sign-in failed. Please try again.';
      setError(message);
      toast.error(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="relative z-10 w-full max-w-[460px]">
      <div className="rounded-2xl border border-border-default bg-surface-base p-4 shadow-xl max-[699px]:p-4 sm:p-8">
        <div className="mb-4 text-center max-[699px]:mb-3 sm:mb-8">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-feedback-caution-surface text-feedback-caution shadow-sm max-[699px]:mb-2 max-[699px]:h-11 max-[699px]:w-11 sm:mb-4 sm:h-14 sm:w-14">
            <DollarLineIcon
              className="h-7 w-7 max-[699px]:h-6 max-[699px]:w-6 sm:h-8 sm:w-8"
              aria-hidden="true"
            />
          </div>
          <h1 className="text-lg font-semibold tracking-tight text-content-primary max-[699px]:text-base sm:text-2xl">
            Restaurent POS
          </h1>
          <h2 className="mt-1.5 text-xl font-semibold tracking-tight text-content-primary max-[699px]:mt-1 max-[699px]:text-lg sm:mt-2 sm:text-3xl">
            Welcome Back
          </h2>
          <p className="mt-1.5 text-sm text-content-tertiary max-[699px]:mt-1">
            Sign in to continue.
          </p>
        </div>

        <form onSubmit={handleSignIn}>
          <div className="space-y-3.5 max-[699px]:space-y-3 sm:space-y-5">
            <div>
              <Label className="text-content-secondary">Business ID</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-content-muted">
                  <UserIcon className="h-5 w-5 fill-current" />
                </span>
                <Input
                  placeholder="Enter your business id"
                  type="text"
                  name="businessId"
                  autoComplete="organization"
                  value={restaurantId}
                  onChange={(e) => setRestaurantId(e.target.value)}
                  disabled={isSubmitting}
                  suppressHydrationWarning
                  className="h-11 rounded-xl border-border-strong bg-surface-base pl-11 sm:h-12"
                />
              </div>
            </div>

            <div>
              <Label className="text-content-secondary">Email / Username</Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-content-muted">
                  <EnvelopeIcon className="h-5 w-5 fill-current" />
                </span>
                <Input
                  placeholder="Enter your email or username"
                  type="text"
                  name="username"
                  autoComplete="username"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  disabled={isSubmitting}
                  suppressHydrationWarning
                  className="h-11 rounded-xl border-border-strong bg-surface-base pl-11 sm:h-12"
                />
              </div>
            </div>

            <div>
              <Label className="text-content-secondary">
                Password <span className="text-feedback-negative">*</span>
              </Label>
              <div className="relative">
                <span className="pointer-events-none absolute left-4 top-1/2 z-10 -translate-y-1/2 text-content-muted">
                  <LockIcon className="h-5 w-5 fill-current" />
                </span>
                <Input
                  type={showPassword ? 'text' : 'password'}
                  name="password"
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isSubmitting}
                  suppressHydrationWarning
                  className="h-11 rounded-xl border-border-strong bg-surface-base pl-11 pr-11 sm:h-12"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-4 top-1/2 z-30 -translate-y-1/2 text-content-muted transition hover:text-content-secondary"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? (
                    <EyeIcon className="h-5 w-5 fill-current" />
                  ) : (
                    <EyeCloseIcon className="h-5 w-5 fill-current" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Checkbox checked={isChecked} onChange={setIsChecked} />
                <span className="block text-sm font-normal text-content-secondary">
                  Keep me logged in
                </span>
              </div>
            </div>

            {error ? (
              <div className="rounded-xl border border-feedback-negative/30 bg-feedback-negative-surface p-3">
                <p className="text-sm text-feedback-negative">{error}</p>
              </div>
            ) : null}

            <Button
              className="h-11 w-full rounded-xl text-base font-semibold sm:h-12"
              size="sm"
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </div>
        </form>

        <p className="mt-4 text-center text-sm text-content-tertiary max-[699px]:mt-3 sm:mt-6">
          Need help?{' '}
          <Link
            href="mailto:support@snapserve.com"
            className="font-medium text-brand-primary underline decoration-brand-primary/40 underline-offset-2 transition hover:text-brand-primary-hover"
          >
            Contact Support
          </Link>
        </p>
      </div>
    </div>
  );
}
