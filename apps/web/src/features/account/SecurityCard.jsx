import { useMutation } from '@tanstack/react-query';
import { ShieldCheck } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Separator } from '@/components/ui/separator';
import { useToast } from '@/components/ui/toast-context';
import { PasswordForm } from '@/features/account/PasswordForm';
import { logoutOthers } from '@/features/auth/auth-api';
import { FormAlert } from '@/features/auth/FormAlert';

function SecurityRow({ title, description, children }) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1">
        <h3 className="text-sm font-bold text-foreground">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      <div className="shrink-0">{children}</div>
    </div>
  );
}

export function SecurityCard({ profile }) {
  const toast = useToast();
  const signOutOthers = useMutation({
    mutationFn: logoutOthers,
    onSuccess: ({ revokedSessions }) =>
      toast.success(
        revokedSessions > 0 ? `Đã đăng xuất ${revokedSessions} thiết bị khác` : 'Không có thiết bị nào khác',
      ),
  });

  return (
    <Card className="rounded-2xl">
      <CardContent className="space-y-5 p-5">
        <h2 className="flex items-center gap-2 text-lg font-bold text-foreground">
          <ShieldCheck className="size-5 text-primary" aria-hidden="true" />
          Bảo mật
        </h2>
        <PasswordForm key={String(profile.hasPassword)} profile={profile} />
        <Separator />
        <SecurityRow
          title="Tài khoản Google"
          description={
            profile.googleLinked
              ? 'Bạn có thể đăng nhập bằng Google.'
              : 'Để liên kết, hãy đăng nhập bằng Google với cùng email này.'
          }
        >
          <Badge variant={profile.googleLinked ? 'success' : 'outline'}>
            {profile.googleLinked ? 'Đã liên kết' : 'Chưa liên kết'}
          </Badge>
        </SecurityRow>
        <Separator />
        <SecurityRow title="Thiết bị khác" description="Đăng xuất khỏi mọi thiết bị khác, trừ thiết bị này.">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={signOutOthers.isPending}
            onClick={() => signOutOthers.mutate()}
          >
            {signOutOthers.isPending ? 'Đang đăng xuất...' : 'Đăng xuất thiết bị khác'}
          </Button>
        </SecurityRow>
        {signOutOthers.isError ? <FormAlert>{signOutOthers.error.message}</FormAlert> : null}
      </CardContent>
    </Card>
  );
}
