import { cn } from '@/lib/utils';

/** Ảnh đại diện, hoặc chữ cái đầu của tên khi chưa có ảnh. Tên luôn hiện bên cạnh nên phần này chỉ để trang trí. */
export function UserAvatar({ user, className }) {
  if (user.avatarUrl) {
    return <img src={user.avatarUrl} alt="" className={cn('shrink-0 object-cover', className)} />;
  }
  return (
    <span
      aria-hidden="true"
      className={cn(
        'inline-flex shrink-0 items-center justify-center bg-gradient-to-br from-rose-600 to-amber-500 font-extrabold text-white',
        className,
      )}
    >
      {user.fullName.trim().charAt(0).toUpperCase()}
    </span>
  );
}
