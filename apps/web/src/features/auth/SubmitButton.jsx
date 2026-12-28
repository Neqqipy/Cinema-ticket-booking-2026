import { Button } from '@/components/ui/button';

/** Nút chính của trang đăng nhập và đăng ký. */
export function SubmitButton({ children, ...props }) {
  return (
    <Button
      type="submit"
      size="lg"
      className="cta-glow w-full rounded-lg bg-gradient-to-r from-rose-600 to-red-700 text-sm font-bold text-white transition hover:opacity-95"
      {...props}
    >
      {children}
    </Button>
  );
}
