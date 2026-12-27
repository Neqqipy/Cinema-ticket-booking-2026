import { NavLink } from 'react-router';
import { Ticket, User } from 'lucide-react';
import { cn } from '@/lib/utils';
import { PATHS } from '@/routes/paths';

const ACCOUNT_LINKS = [
  { to: PATHS.accountProfile, label: 'Hồ sơ', icon: User },
  { to: PATHS.accountBookings, label: 'Vé của tôi', icon: Ticket },
];

export function AccountPageHeader({ title, description }) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
      <div className="space-y-1">
        <h1 className="text-2xl font-extrabold tracking-tight text-foreground sm:text-3xl">{title}</h1>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <nav aria-label="Tài khoản" className="flex shrink-0 rounded-lg border border-border bg-secondary/60 p-1">
        {ACCOUNT_LINKS.map(({ to, label, icon: Icon }) => (
          <NavLink
            key={to}
            to={to}
            className={({ isActive }) =>
              cn(
                'inline-flex flex-1 items-center justify-center gap-2 rounded-md px-4 py-2 text-xs font-bold whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none',
                isActive
                  ? 'bg-primary text-primary-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )
            }
          >
            <Icon className="size-3.5" aria-hidden="true" />
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
