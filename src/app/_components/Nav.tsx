import Link from 'next/link';

const LINKS = [
  { href: '/', label: 'Today' },
  { href: '/log', label: 'Log' },
  { href: '/plans', label: 'Plans & goals' },
  { href: '/import', label: 'Import' },
  { href: '/connections', label: 'Connections' },
  { href: '/alerts', label: 'Alerts' },
];

export function Nav() {
  return (
    <nav className="border-b border-ink-line bg-ink-soft">
      <div className="mx-auto flex max-w-6xl items-center gap-1 px-6">
        <span className="mr-4 py-3 text-sm font-semibold tracking-tight text-white">Vitals</span>
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className="rounded px-3 py-3 text-sm text-slate-400 transition hover:text-white"
          >
            {l.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}
