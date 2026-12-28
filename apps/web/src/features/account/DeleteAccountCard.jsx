import { useContext, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Lock } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate } from 'react-router';
import { loginBodySchema } from '@cinema/shared-schemas/auth';
import { z } from '@cinema/shared-schemas/openapi';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import { AuthStoreContext } from '@/features/auth/auth-context';
import { getAuthSession } from '@/features/auth/auth-session';
import { applyFieldErrors } from '@/features/auth/form-errors';
import { FormAlert } from '@/features/auth/FormAlert';
import { getGoogleClientId, requestGoogleAuthCode } from '@/features/auth/google-gsi';
import { TextField } from '@/features/auth/TextField';
import { PATHS } from '@/routes/paths';

const passwordConfirmSchema = z.object({ password: loginBodySchema.shape.password });
const googleConfirmSchema = z.object({});

function DeleteAccountForm({ hasPassword, onCancel }) {
  const store = useContext(AuthStoreContext);
  const navigate = useNavigate();
  const toast = useToast();
  const [failure, setFailure] = useState('');
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(hasPassword ? passwordConfirmSchema : googleConfirmSchema),
    defaultValues: { password: '' },
  });

  async function onSubmit({ password }) {
    setFailure('');
    try {
      const proof = hasPassword ? { password } : { googleCode: await requestGoogleAuthCode(getGoogleClientId()) };
      await getAuthSession(store).deleteAccount(proof);
    } catch (error) {
      if (!applyFieldErrors(error, setError, ['password'])) setFailure(error.message);
      return;
    }
    // Rời trang cần đăng nhập trước rồi mới xóa phiên, giống `useSignOut`.
    await navigate(PATHS.home, { replace: true });
    store.clearSession({ byUser: true });
    toast.success('Đã xóa tài khoản');
  }

  return (
    <form noValidate className="space-y-4" onSubmit={handleSubmit(onSubmit)}>
      {failure ? <FormAlert>{failure}</FormAlert> : null}
      {hasPassword ? (
        <TextField
          id="delete-account-password"
          label="Nhập mật khẩu để xác nhận"
          icon={Lock}
          type="password"
          autoComplete="current-password"
          required
          error={errors.password}
          registration={register('password')}
        />
      ) : (
        <p className="text-sm text-muted-foreground">Bạn sẽ chọn lại tài khoản Google để xác nhận.</p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" disabled={isSubmitting} onClick={onCancel}>
          Giữ tài khoản
        </Button>
        <Button type="submit" variant="destructive" disabled={isSubmitting}>
          {isSubmitting ? 'Đang xóa...' : 'Xóa vĩnh viễn'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function DeleteAccountCard({ profile }) {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <Card className="rounded-2xl border-destructive/40">
      <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-foreground">Xóa tài khoản</h2>
          <p className="text-sm text-muted-foreground">Xóa thông tin cá nhân và đăng xuất khỏi mọi thiết bị.</p>
        </div>
        <Button type="button" variant="destructive" className="shrink-0" onClick={() => setIsOpen(true)}>
          Xóa tài khoản
        </Button>
        <Dialog open={isOpen} onOpenChange={setIsOpen}>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Xóa tài khoản?</DialogTitle>
              <DialogDescription>
                Bạn không thể khôi phục tài khoản sau khi xóa. Vé đã mua vẫn dùng được: hãy lưu lại mã đặt chỗ để tra
                cứu bằng mã và email.
              </DialogDescription>
            </DialogHeader>
            <DeleteAccountForm hasPassword={profile.hasPassword} onCancel={() => setIsOpen(false)} />
          </DialogContent>
        </Dialog>
      </CardContent>
    </Card>
  );
}
