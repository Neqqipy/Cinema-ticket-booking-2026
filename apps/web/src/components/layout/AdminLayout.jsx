import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import { ArrowLeft, LogOut, Menu } from 'lucide-react';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

function SidebarContent({ navItems, backTo, onNavigate, user, roleLabel, onSignOut }) {
  return (
    <div className="flex h-full flex-col justify-between gap-6">
      <div className="space-y-6">
        <BrandLogo variant="ops" subtitle="Staff · Manager · Admin" />

        <nav aria-label="Điều hướng quản trị" className="flex flex-col gap-1.5">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex w-full items-center gap-3 rounded-lg px-3.5 py-2.5 text-left text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                    isActive
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-secondary hover:text-foreground',
                  )
                }
              >
                {Icon ? <Icon className="size-4 shrink-0" aria-hidden="true" /> : null}
                <span className="truncate">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
      </div>

      <div className="space-y-3">
        <Separator />
        {user ? (
          <div className="min-w-0 px-1">
            <p className="truncate text-sm font-semibold text-foreground">{user.fullName}</p>
            {roleLabel ? <p className="truncate text-xs text-muted-foreground">{roleLabel}</p> : null}
          </div>
        ) : null}
        {backTo ? (
          <Button asChild variant="outline" className="w-full justify-start">
            <Link to={backTo} onClick={onNavigate}>
              <ArrowLeft className="size-4" aria-hidden="true" />
              <span>Về trang Khách hàng</span>
            </Link>
          </Button>
        ) : null}
        {onSignOut ? (
          <Button
            type="button"
            variant="ghost"
            onClick={() => {
              onNavigate?.();
              onSignOut();
            }}
            className="w-full justify-start"
          >
            <LogOut className="size-4" aria-hidden="true" />
            <span>Đăng xuất</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AdminLayout({
  children,
  title = 'Bảng điều khiển',
  subtitle,
  navItems = [],
  backTo,
  user = null,
  roleLabel,
  onSignOut,
}) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = () => setSidebarOpen(false);
  const sidebarProps = { navItems, backTo, user, roleLabel, onSignOut };

  return (
    <div className="flex min-h-screen bg-background text-foreground">
      <a
        href="#admin-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Bỏ qua tới nội dung quản trị
      </a>

      <aside className="hidden w-64 shrink-0 border-r border-border bg-card p-5 md:flex md:flex-col">
        <SidebarContent {...sidebarProps} />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-border bg-card/95 px-4 backdrop-blur-md md:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Mở thanh điều hướng quản trị"
                  className="md:hidden"
                >
                  <Menu className="size-5" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="left" className="w-72 p-5">
                <SheetHeader className="sr-only">
                  <SheetTitle>CineVN Ops</SheetTitle>
                  <SheetDescription>Điều hướng dành cho Staff, Manager và Admin.</SheetDescription>
                </SheetHeader>
                <SidebarContent {...sidebarProps} onNavigate={closeSidebar} />
              </SheetContent>
            </Sheet>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold text-foreground md:text-base">{title}</p>
              {subtitle ? <p className="hidden truncate text-xs text-muted-foreground sm:block">{subtitle}</p> : null}
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <ThemeToggle />
          </div>
        </header>

        <main id="admin-main-content" className="mx-auto w-full max-w-6xl flex-1 p-4 md:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
