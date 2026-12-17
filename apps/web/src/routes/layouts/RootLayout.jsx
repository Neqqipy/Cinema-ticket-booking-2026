import { Outlet, ScrollRestoration, useNavigation } from 'react-router';

export function RootLayout() {
  const navigation = useNavigation();

  return (
    <>
      {navigation.state !== 'idle' ? (
        <div
          role="progressbar"
          aria-label="Đang tải trang"
          className="fixed inset-x-0 top-0 z-[70] h-0.5 animate-pulse bg-primary"
        />
      ) : null}
      <Outlet />
      <ScrollRestoration />
    </>
  );
}
