import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Office Mess | MessMate', description: 'Office mess ledger and member account management' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body suppressHydrationWarning>{children}</body></html>;
}
