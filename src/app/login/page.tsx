import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { COOKIE_NAME, authEnabled, createSession, isAuthenticated } from '@/lib/auth';
import { Button, inputClass } from '../_components/ui';

export const dynamic = 'force-dynamic';

async function login(formData: FormData) {
  'use server';
  const password = String(formData.get('password') ?? '');
  const token = await createSession(password);
  if (!token) redirect('/login?error=1');

  const store = await cookies();
  store.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    // Secure only over HTTPS, so a plain-HTTP LAN install still works.
    secure: (process.env.APP_URL ?? '').startsWith('https://'),
    maxAge: 30 * 86_400,
    path: '/',
  });
  redirect('/');
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (!authEnabled() || (await isAuthenticated())) redirect('/');
  const sp = await searchParams;

  return (
    <div className="mx-auto max-w-sm pt-16">
      <h1 className="text-lg font-semibold text-white">Vitals</h1>
      <p className="mt-1 text-sm text-slate-500">Enter your password to continue.</p>
      <form action={login} className="mt-6 space-y-3">
        <input type="password" name="password" required autoFocus className={inputClass} placeholder="Password" />
        {sp.error && <p className="text-sm text-accent-bad">That password did not match.</p>}
        <Button type="submit">Sign in</Button>
      </form>
    </div>
  );
}
