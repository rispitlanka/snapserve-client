'use client';

import ThemeTogglerTwo from '@/components/common/ThemeTogglerTwo';

import { ThemeProvider } from '@/context/ThemeContext';
import Image from 'next/image';
import { usePathname } from 'next/navigation';
import React from 'react';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const isSignInPage = pathname === '/signin';

  return (
    <div className="relative z-1 bg-surface-base">
      <ThemeProvider>
        <div
          className={`relative w-full ${
            isSignInPage
              ? 'min-[700px]:min-h-screen max-[699px]:fixed max-[699px]:inset-0 max-[699px]:h-dvh max-[699px]:max-h-dvh max-[699px]:overflow-hidden'
              : 'min-h-screen'
          }`}
        >
          {isSignInPage ? (
            <div className="relative flex w-full flex-col max-[699px]:h-full max-[699px]:items-center max-[699px]:justify-center max-[699px]:overflow-hidden min-[700px]:min-h-screen lg:flex-row">
              <Image
                src="/images/restaurant-interior.jpg"
                alt="Restaurant background"
                fill
                priority
                className="object-cover object-center"
              />

              {/* Side image panel — hidden below 700px so the form stays centered without scroll */}
              <div className="relative hidden min-h-[38vh] w-full min-[700px]:block lg:min-h-screen lg:w-1/2">
                <div className="absolute inset-0 bg-transparent" />
              </div>

              <div className="relative flex w-full items-center justify-center px-4 py-4 max-[699px]:h-full max-[699px]:max-h-dvh sm:px-6 min-[700px]:py-10 lg:w-1/2 lg:px-10 xl:px-16">
                <div className="absolute inset-0 bg-surface-app/55 backdrop-blur-md dark:bg-surface-app/70" />
                <div className="relative z-10 flex w-full max-w-[460px] justify-center">
                  {children}
                </div>
              </div>
            </div>
          ) : (
            <div className="relative flex min-h-screen w-full flex-col justify-center bg-surface-app p-6 sm:p-0">
              {children}
            </div>
          )}
          <div className="fixed bottom-6 right-6 z-50 hidden sm:block">
            <ThemeTogglerTwo />
          </div>
        </div>
      </ThemeProvider>
    </div>
  );
}
