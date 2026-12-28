import { useRef, useState } from 'react';
import { Link, NavLink } from 'react-router';
import { LogIn, LogOut, Menu, Search, ShieldCheck, User } from 'lucide-react';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { UserAvatar } from '@/features/account/UserAvatar';
import { cn } from '@/lib/utils';

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card';

/**
 * Ô tìm kiếm trên Header giữ state cục bộ trong lúc bộ gõ tiếng Việt (IME/Telex)
 * đang ghép dấu (`compositionstart` -> `compositionend`) để tránh đồng bộ URL sớm
 * làm tách ký tự (ví dụ `o·ô` hoặc `oô`).
 */
function HeaderSearchInput({ searchQuery, onSearchChange, ariaLabel, className }) {
  const [prevSearchQuery, setPrevSearchQuery] = useState(searchQuery);
  const [draftValue, setDraftValue] = useState(searchQuery);
  // Giữ song song state (đọc trong render để đạt rule react-hooks/refs) và ref (đọc tức thời trong onChange).
  const [isComposing, setIsComposing] = useState(false);
  const isComposingRef = useRef(false);

  if (searchQuery !== prevSearchQuery) {
    setPrevSearchQuery(searchQuery);
    if (!isComposing) {
      setDraftValue(searchQuery);
    }
  }

  return (
    <Input
      type="search"
      value={draftValue}
      onCompositionStart={() => {
        isComposingRef.current = true;
        setIsComposing(true);
      }}
      onCompositionEnd={(event) => {
        isComposingRef.current = false;
        setIsComposing(false);
        const nextValue = event.currentTarget.value;
        setDraftValue(nextValue);
        if (nextValue !== searchQuery) {
          onSearchChange?.(nextValue);
        }
      }}
      onChange={(event) => {
        const nextValue = event.target.value;
        setDraftValue(nextValue);
        if (!isComposingRef.current && !event.nativeEvent?.isComposing) {
          onSearchChange?.(nextValue);
        }
      }}
      placeholder="Tìm tên phim..."
      aria-label={ariaLabel}
      className={className}
    />
  );
}

function AccountActions({ user, isRestoring, accountPath, loginPath, onSignOut, onNavigate, layout = 'inline' }) {
  const stacked = layout === 'stacked';

  if (!user && isRestoring) {
    return (
      <Skeleton
        role="status"
        className={stacked ? 'h-9 w-full' : 'h-10 w-28'}
        aria-label="Đang khôi phục phiên đăng nhập"
      />
    );
  }

  if (!user) {
    return (
      <Button asChild variant="secondary" size="sm" className={stacked ? 'w-full justify-start' : 'h-10 gap-2 px-3'}>
        <Link to={loginPath} onClick={onNavigate}>
          <LogIn className="size-4" aria-hidden="true" />
          <span>Đăng nhập</span>
        </Link>
      </Button>
    );
  }

  return (
    <div className={cn('flex gap-2', stacked ? 'flex-col' : 'items-center')}>
      {accountPath ? (
        <Button
          asChild
          variant="secondary"
          size="sm"
          className={stacked ? 'w-full justify-start' : 'h-10 gap-2 rounded-full px-3'}
        >
          <Link to={accountPath} onClick={onNavigate}>
            {user.avatarUrl ? (
              <UserAvatar user={user} className="size-6 rounded-full" />
            ) : (
              <User className="size-4" aria-hidden="true" />
            )}
            <span className="max-w-24 truncate text-sm font-medium">{user.fullName}</span>
          </Link>
        </Button>
      ) : (
        <span className="max-w-32 truncate px-2 text-sm font-medium text-muted-foreground">{user.fullName}</span>
      )}
      <Button
        type="button"
        variant="ghost"
        size={stacked ? 'default' : 'icon'}
        aria-label="Đăng xuất"
        onClick={() => {
          onNavigate?.();
          onSignOut?.();
        }}
        className={stacked ? 'w-full justify-start' : undefined}
      >
        <LogOut className="size-4" aria-hidden="true" />
        {stacked ? <span>Đăng xuất</span> : null}
      </Button>
    </div>
  );
}

export function CustomerLayout({
  children,
  navItems = [],
  searchQuery = '',
  onSearchChange,
  user = null,
  isRestoring = false,
  accountPath,
  opsPath,
  loginPath = '/login',
  onSignOut,
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const closeMobileMenu = () => setMobileMenuOpen(false);

  return (
    <div className="flex min-h-screen flex-col overflow-x-clip bg-background text-foreground transition-colors duration-200">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Bỏ qua tới nội dung chính
      </a>

      <header className="sticky top-0 z-40 border-b border-border bg-white/95 backdrop-blur-md dark:bg-[#09090b]/95">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-6">
            <Link
              to="/"
              aria-label="Trang chủ CineVN"
              onClick={() => {
                if (window.location.pathname === '/') {
                  window.scrollTo({ top: 0 });
                }
              }}
              className={cn('inline-flex shrink-0 items-center rounded-lg', focusRing)}
            >
              <BrandLogo />
            </Link>

            <nav aria-label="Điều hướng khách hàng" className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => (
                <NavLink
                  key={item.id}
                  to={item.to}
                  end={item.end}
                  className={({ isActive }) =>
                    cn(
                      'relative rounded-md px-3 py-2 text-sm font-semibold transition-colors',
                      focusRing,
                      isActive
                        ? 'text-foreground after:absolute after:inset-x-3 after:-bottom-[13px] after:h-0.5 after:rounded-full after:bg-primary'
                        : 'text-muted-foreground hover:text-foreground',
                    )
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden w-44 lg:block xl:w-52">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <HeaderSearchInput
                searchQuery={searchQuery}
                onSearchChange={onSearchChange}
                ariaLabel="Tìm tên phim"
                className="h-9 rounded-full bg-secondary/70 pl-9 text-sm"
              />
            </div>

            <ThemeToggle />

            {opsPath ? (
              <Button
                asChild
                variant="outline"
                size="sm"
                className="hidden h-10 gap-1.5 px-3 md:inline-flex dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-200 dark:hover:bg-rose-500/20"
              >
                <Link to={opsPath}>
                  <ShieldCheck className="size-4" aria-hidden="true" />
                  <span>Quản trị</span>
                </Link>
              </Button>
            ) : null}

            <div className="hidden sm:block">
              <AccountActions
                user={user}
                isRestoring={isRestoring}
                accountPath={accountPath}
                loginPath={loginPath}
                onSignOut={onSignOut}
              />
            </div>

            <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
              <SheetTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  aria-label="Mở menu điều hướng"
                  className="lg:hidden"
                >
                  <Menu className="size-5" aria-hidden="true" />
                </Button>
              </SheetTrigger>
              <SheetContent side="right" className="w-[85vw] max-w-xs">
                <SheetHeader>
                  <SheetTitle>Điều hướng CineVN</SheetTitle>
                  <SheetDescription>Đặt vé xem phim trực tuyến chuẩn Việt Nam.</SheetDescription>
                </SheetHeader>

                <div className="relative mt-2">
                  <Search
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                    aria-hidden="true"
                  />
                  <HeaderSearchInput
                    searchQuery={searchQuery}
                    onSearchChange={onSearchChange}
                    ariaLabel="Tìm tên phim trên di động"
                    className="pl-9"
                  />
                </div>

                <nav aria-label="Điều hướng di động" className="flex flex-col gap-1">
                  {navItems.map((item) => (
                    <NavLink
                      key={item.id}
                      to={item.to}
                      end={item.end}
                      onClick={closeMobileMenu}
                      className={({ isActive }) =>
                        cn(
                          'rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isActive ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary',
                        )
                      }
                    >
                      {item.label}
                    </NavLink>
                  ))}
                </nav>

                <Separator />

                <div className="flex flex-col gap-2">
                  {opsPath ? (
                    <Button asChild variant="outline" className="w-full justify-start">
                      <Link to={opsPath} onClick={closeMobileMenu}>
                        <ShieldCheck className="size-4" aria-hidden="true" />
                        <span>Chuyển sang khu vực Quản trị</span>
                      </Link>
                    </Button>
                  ) : null}
                  <AccountActions
                    user={user}
                    isRestoring={isRestoring}
                    accountPath={accountPath}
                    loginPath={loginPath}
                    onSignOut={onSignOut}
                    onNavigate={closeMobileMenu}
                    layout="stacked"
                  />
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main id="main-content" className="cinema-ambient flex flex-1 flex-col">
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          {children}
        </div>
      </main>

      <footer className="border-t border-border bg-white dark:bg-[#070709]">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:grid-cols-2 sm:px-6 lg:px-8">
          <div className="space-y-2.5">
            <Link
              to="/"
              aria-label="Trang chủ CineVN"
              onClick={(event) => {
                if (window.location.pathname === '/') {
                  event.preventDefault();
                  window.location.assign('/');
                }
              }}
              className={cn('inline-flex rounded-lg', focusRing)}
            >
              <BrandLogo />
            </Link>
            <p className="max-w-md text-sm leading-relaxed text-pretty text-muted-foreground">
              Hệ thống đặt vé xem phim trực tuyến cho chuỗi rạp tại Việt Nam - chọn ghế thời gian thực, thanh toán và
              nhận vé QR điện tử.
            </p>
          </div>

          <div className="space-y-2.5 sm:justify-self-center">
            <h2 className="text-xs font-bold tracking-wider text-foreground uppercase">Khám phá</h2>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              {navItems.map((item) => (
                <li key={item.id}>
                  <Link
                    to={item.to}
                    className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </footer>
    </div>
  );
}
