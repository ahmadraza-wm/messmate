import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = { title: 'Office Mess | MessMate', description: 'Office mess ledger and employee account management' };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
