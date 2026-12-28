import { useState } from 'react';
import { Link, NavLink } from 'react-router';
import { ArrowLeft, LogOut, Menu, User } from 'lucide-react';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { cn } from '@/lib/utils';

function SidebarContent({
  navItems,
  backTo,
  profileTo,
  onNavigate,
  user,
  roleLabel,
  onSignOut,
  showThemeToggle = false,
}) {
  return (
    <div className="flex h-full min-h-0 flex-col justify-between gap-6">
      <div className="flex min-h-0 flex-1 flex-col gap-6">
        <div className="flex shrink-0 items-center justify-between gap-2">
          <BrandLogo variant="ops" subtitle="Staff · Manager · Admin" />
          {showThemeToggle ? <ThemeToggle /> : null}
        </div>

        <nav aria-label="Điều hướng quản trị" className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.id}
                to={item.to}
                onClick={onNavigate}
                className={({ isActive }) =>
                  cn(
                    'flex w-full items-center gap-2.5 rounded-lg px-3 py-2.5 text-left text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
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

      <div className="shrink-0 space-y-3">
        <Separator />
        {user ? (
          <div className="min-w-0 px-1">
            <p className="truncate text-xs font-semibold text-foreground">{user.fullName}</p>
            {roleLabel ? <p className="truncate text-[11px] text-muted-foreground">{roleLabel}</p> : null}
          </div>
        ) : null}
        {profileTo && user ? (
          <Button asChild variant="outline" size="sm" className="w-full justify-start">
            <Link to={profileTo} onClick={onNavigate}>
              <User className="size-3.5" aria-hidden="true" />
              <span>Hồ sơ cá nhân</span>
            </Link>
          </Button>
        ) : null}
        {backTo ? (
          <Button asChild variant="outline" size="sm" className="w-full justify-start">
            <Link to={backTo} onClick={onNavigate}>
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>Về trang Khách hàng</span>
            </Link>
          </Button>
        ) : null}
        {onSignOut ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              onNavigate?.();
              onSignOut();
            }}
            className="w-full justify-start"
          >
            <LogOut className="size-3.5" aria-hidden="true" />
            <span>Đăng xuất</span>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

export function AdminLayout({ children, navItems = [], backTo, profileTo, user = null, roleLabel, onSignOut }) {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = () => setSidebarOpen(false);
  const sidebarProps = { navItems, backTo, profileTo, user, roleLabel, onSignOut };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground lg:flex-row">
      <a
        href="#admin-main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Bỏ qua tới nội dung quản trị
      </a>

      {/* Desktop Sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-border bg-card p-5 dark:bg-[#111015] lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col lg:overflow-hidden">
        <SidebarContent {...sidebarProps} showThemeToggle />
      </aside>

      {/* Mobile / Tablet Topbar */}
      <header className="sticky top-0 z-30 flex items-center justify-between gap-2 border-b border-border bg-card/95 px-4 py-3 backdrop-blur-md dark:bg-[#111015]/95 lg:hidden">
        <BrandLogo variant="ops" />

        <div className="flex shrink-0 items-center gap-2">
          <ThemeToggle />
          {backTo ? (
            <Button asChild variant="outline" size="sm" className="hidden sm:inline-flex">
              <Link to={backTo}>Trang khách</Link>
            </Button>
          ) : null}
          <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
            <SheetTrigger asChild>
              <Button type="button" variant="outline" size="icon" aria-label="Mở thanh điều hướng quản trị">
                <Menu className="size-4" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" className="w-72 p-5 dark:bg-[#111015]">
              <SheetHeader className="sr-only">
                <SheetTitle>CineVN Ops</SheetTitle>
                <SheetDescription>Điều hướng dành cho Staff, Manager và Admin.</SheetDescription>
              </SheetHeader>
              <SidebarContent {...sidebarProps} onNavigate={closeSidebar} />
            </SheetContent>
          </Sheet>
        </div>
      </header>

      <main id="admin-main-content" className="min-w-0 flex-1 p-5 sm:p-6 lg:p-8">
        <div className="mx-auto w-full max-w-6xl">{children}</div>
      </main>
    </div>
  );
}
