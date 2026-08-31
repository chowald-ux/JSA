import type { Metadata } from 'next';
import './globals.css';
import { Nav } from '@/app/_components/Nav';
import { authEnabled } from '@/lib/auth';

export const metadata: Metadata = {
  title: 'Vitals',
  description: 'Self-hosted personal health tracking',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Nav />
        {!authEnabled() && (
          <div className="border-b border-accent-warm/30 bg-accent-warm/10 px-6 py-2 text-sm text-accent-warm">
            No password is set. Anyone who can reach this address can read your health data. Set
            <code className="mx-1 rounded bg-black/30 px-1">AUTH_PASSWORD_HASH</code> in your .env.
          </div>
        )}
        <main className="mx-auto max-w-6xl px-6 py-8">{children}</main>
      </body>
    </html>
  );
}
