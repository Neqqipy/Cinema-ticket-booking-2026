import { useRef } from 'react';
import { useMutation } from '@tanstack/react-query';
import { Camera, MailCheck, MailWarning, Trash2 } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useToast } from '@/components/ui/toast-context';
import { useAccountUpdate } from '@/features/account/use-account-update';
import { UserAvatar } from '@/features/account/UserAvatar';
import { deleteAvatar, updateAvatar } from '@/features/auth/auth-api';
import { FormAlert } from '@/features/auth/FormAlert';
import { ResendVerificationButton } from '@/features/auth/ResendVerification';
import { AVATAR_FILE_TYPES, toAvatarDataUrl } from '@/lib/avatar-image';
import { formatDate } from '@/lib/intl';

export function ProfileSummary({ profile }) {
  const fileInput = useRef(null);
  const applyAccount = useAccountUpdate();
  const toast = useToast();
  // `file` là `null` khi xóa ảnh.
  const mutation = useMutation({
    mutationFn: async (file) => (file ? updateAvatar(await toAvatarDataUrl(file)) : deleteAvatar()),
    onSuccess: (account, file) => {
      if (applyAccount(account)) toast.success(file ? 'Đã đổi ảnh đại diện' : 'Đã xóa ảnh đại diện');
    },
  });

  const isUploading = mutation.isPending && mutation.variables !== null;
  const isDeleting = mutation.isPending && mutation.variables === null;

  function handleFile(event) {
    const [file] = event.target.files;
    // Xóa giá trị để chọn lại đúng file vừa rồi vẫn có sự kiện `change`.
    event.target.value = '';
    if (file) mutation.mutate(file);
  }

  return (
    <Card className="rounded-2xl">
      <CardContent className="space-y-4 p-5">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <UserAvatar user={profile} className="size-20 rounded-2xl text-3xl" />
            <div className="min-w-0 space-y-1">
              <p className="text-lg leading-snug font-extrabold break-words text-foreground">{profile.fullName}</p>
              <p className="text-sm break-all text-muted-foreground">{profile.email}</p>
              <p className="text-xs text-muted-foreground">Thành viên từ {formatDate(profile.createdAt)}</p>
            </div>
          </div>
          <Badge variant={profile.emailVerified ? 'success' : 'warning'} className="self-start sm:self-center">
            {profile.emailVerified ? (
              <MailCheck className="size-3.5" aria-hidden="true" />
            ) : (
              <MailWarning className="size-3.5" aria-hidden="true" />
            )}
            {profile.emailVerified ? 'Email đã xác thực' : 'Email chưa xác thực'}
          </Badge>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInput}
            type="file"
            accept={AVATAR_FILE_TYPES.join(',')}
            aria-label="Chọn ảnh đại diện"
            className="hidden"
            onChange={handleFile}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={mutation.isPending}
            onClick={() => fileInput.current.click()}
          >
            <Camera className="size-4" aria-hidden="true" />
            {isUploading ? 'Đang lưu ảnh...' : 'Đổi ảnh'}
          </Button>
          {profile.avatarUrl ? (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={mutation.isPending}
              onClick={() => mutation.mutate(null)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              {isDeleting ? 'Đang xóa...' : 'Xóa ảnh'}
            </Button>
          ) : null}
          <p className="text-xs text-muted-foreground">Ảnh JPG, PNG hoặc WebP, tối đa 10 MB.</p>
        </div>
        {mutation.isError ? <FormAlert>{mutation.error.message}</FormAlert> : null}

        {profile.emailVerified ? null : (
          <div className="space-y-2 border-t border-border pt-4">
            <p className="text-sm text-muted-foreground">Bấm vào link trong email để xác thực. Chưa nhận được email?</p>
            <ResendVerificationButton email={profile.email} />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
