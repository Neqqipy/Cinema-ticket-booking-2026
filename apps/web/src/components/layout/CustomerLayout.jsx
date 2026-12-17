import { useState } from 'react';
import { Film, Menu, Search, ShieldCheck, User } from 'lucide-react';
import { BrandLogo } from '@/components/layout/BrandLogo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { VIETNAM_TIMEZONE } from '@/lib/intl';
import { cn } from '@/lib/utils';

const DEFAULT_NAV_ITEMS = [
  { id: 'now-showing', label: 'Phim đang chiếu', href: '#phim-dang-chieu' },
  { id: 'schedule', label: 'Lịch chiếu', href: '#lich-chieu' },
  { id: 'tickets', label: 'Tra cứu & Vé của tôi', href: '#tra-cuu-ve' },
];

export function CustomerLayout({
  children,
  navItems = DEFAULT_NAV_ITEMS,
  activeNavId = 'now-showing',
  onSelectNav,
  onOpenAdmin,
  searchQuery = '',
  onSearchChange,
  userName = 'Tài khoản',
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleNavClick = (event, item) => {
    if (!item) {
      setMobileMenuOpen(false);
      return;
    }
    if (onSelectNav) {
      event.preventDefault();
      onSelectNav(item.id);
    }
    setMobileMenuOpen(false);
  };

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[60] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Bỏ qua tới nội dung chính
      </a>

      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-md">
        <div className="mx-auto flex h-16 w-full max-w-7xl items-center justify-between gap-3 px-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-6">
            <a
              href="#top"
              aria-label="Trang chủ CineVN"
              onClick={(event) => {
                if (navItems[0]) {
                  handleNavClick(event, navItems[0]);
                }
              }}
              className="rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
            >
              <BrandLogo />
            </a>

            <nav aria-label="Điều hướng khách hàng" className="hidden items-center gap-1 lg:flex">
              {navItems.map((item) => {
                const isActive = item.id === activeNavId;
                return (
                  <a
                    key={item.id}
                    href={item.href}
                    onClick={(event) => handleNavClick(event, item)}
                    aria-current={isActive ? 'page' : undefined}
                    className={cn(
                      'relative rounded-md px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card',
                      isActive ? 'text-foreground' : 'text-muted-foreground hover:text-foreground',
                    )}
                  >
                    {item.label}
                    {isActive ? (
                      <span
                        className="absolute inset-x-3 -bottom-[13px] h-0.5 rounded-full bg-primary"
                        aria-hidden="true"
                      />
                    ) : null}
                  </a>
                );
              })}
            </nav>
          </div>

          <div className="flex items-center gap-2">
            <div className="relative hidden w-52 xl:block">
              <Search
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={searchQuery}
                onChange={(event) => onSearchChange?.(event.target.value)}
                placeholder="Tìm phim, rạp..."
                aria-label="Tìm phim hoặc cụm rạp"
                className="h-9 rounded-full bg-secondary/70 pl-9 text-sm"
              />
            </div>

            <ThemeToggle />

            {onOpenAdmin ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onOpenAdmin}
                className="hidden h-10 gap-1.5 px-3 md:inline-flex"
              >
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span>Quản trị</span>
              </Button>
            ) : null}

            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="hidden h-10 gap-2 rounded-full px-3 sm:inline-flex"
            >
              <span
                className="inline-flex size-6 items-center justify-center rounded-full bg-primary text-xs font-bold text-primary-foreground"
                aria-hidden="true"
              >
                <User className="size-3.5" />
              </span>
              <span className="max-w-24 truncate text-sm font-medium">{userName}</span>
            </Button>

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
                  <Input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => onSearchChange?.(event.target.value)}
                    placeholder="Tìm phim, rạp..."
                    aria-label="Tìm phim hoặc cụm rạp trên di động"
                    className="pl-9"
                  />
                </div>

                <nav aria-label="Điều hướng di động" className="flex flex-col gap-1">
                  {navItems.map((item) => {
                    const isActive = item.id === activeNavId;
                    return (
                      <a
                        key={item.id}
                        href={item.href}
                        onClick={(event) => handleNavClick(event, item)}
                        aria-current={isActive ? 'page' : undefined}
                        className={cn(
                          'rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          isActive ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-secondary',
                        )}
                      >
                        {item.label}
                      </a>
                    );
                  })}
                </nav>

                <Separator />

                <div className="flex flex-col gap-2">
                  {onOpenAdmin ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        setMobileMenuOpen(false);
                        onOpenAdmin();
                      }}
                      className="w-full justify-start"
                    >
                      <ShieldCheck className="size-4" aria-hidden="true" />
                      <span>Chuyển sang khu vực Quản trị</span>
                    </Button>
                  ) : null}
                  <Button type="button" variant="secondary" className="w-full justify-start">
                    <User className="size-4" aria-hidden="true" />
                    <span>{userName}</span>
                  </Button>
                </div>
              </SheetContent>
            </Sheet>
          </div>
        </div>
      </header>

      <main id="main-content" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
        {children}
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto grid w-full max-w-7xl grid-cols-1 gap-8 px-4 py-8 sm:px-6 md:grid-cols-3 lg:px-8">
          <div className="space-y-2.5">
            <div className="inline-flex items-center gap-2 font-bold text-foreground">
              <Film className="size-4 text-primary" aria-hidden="true" />
              <span>CineVN Cinema</span>
            </div>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Hệ thống đặt vé xem phim trực tuyến cho chuỗi rạp tại Việt Nam - chọn ghế thời gian thực, thanh toán và
              nhận vé QR điện tử.
            </p>
          </div>

          <div className="space-y-2.5">
            <h2 className="text-xs font-bold tracking-wider text-foreground uppercase">Khám phá</h2>
            <ul className="space-y-1.5 text-sm text-muted-foreground">
              <li>
                <a
                  href="#phim-dang-chieu"
                  onClick={(event) => handleNavClick(event, navItems[0])}
                  className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Phim đang chiếu
                </a>
              </li>
              <li>
                <a
                  href="#lich-chieu"
                  onClick={(event) => handleNavClick(event, navItems[1] ?? navItems[0])}
                  className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Lịch chiếu theo ngày
                </a>
              </li>
              <li>
                <a
                  href="#tra-cuu-ve"
                  onClick={(event) => handleNavClick(event, navItems[2] ?? navItems[0])}
                  className="rounded hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  Tra cứu & Hủy vé
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-2.5 md:text-right">
            <h2 className="text-xs font-bold tracking-wider text-foreground uppercase">Vận hành & Chuẩn hóa</h2>
            <p className="text-sm text-muted-foreground">Múi giờ: {VIETNAM_TIMEZONE} · Tiền tệ: VND</p>
            <p className="text-sm text-muted-foreground">React 19 · Express 5 SOA · PostgreSQL 17</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
