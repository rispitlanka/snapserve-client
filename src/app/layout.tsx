import './globals.css';
import 'flatpickr/dist/flatpickr.css';
import { SidebarProvider } from '@/context/SidebarContext';
import { ThemeProvider } from '@/context/ThemeContext';
import AppToaster from '@/components/common/AppToaster';
import CashierPublicOrderNotifier from '@/components/cashier/public-orders/CashierPublicOrderNotifier';

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className="dark:bg-surface-app antialiased"
        style={{
          fontFamily:
            'Inter, Outfit, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif',
        }}
      >
        <ThemeProvider>
          <SidebarProvider>
            {children}
            <AppToaster />
            <CashierPublicOrderNotifier />
          </SidebarProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
