import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Coffee } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { z } from '@cinema/shared-schemas/openapi';
import { CONCESSION_CODE_REGEX } from '@cinema/shared-schemas/pricing';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { FormField } from '@/components/ui/form-field';
import { Input } from '@/components/ui/input';

function isValidImageUrlOrEmpty(val) {
  const trimmed = String(val ?? '').trim();
  if (!trimmed) {
    return true;
  }
  if (trimmed.startsWith('/')) {
    return !trimmed.startsWith('//') && trimmed.length > 1;
  }
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

const ConcessionFormSchema = z.object({
  code: z
    .string()
    .trim()
    .toUpperCase()
    .min(2, 'Mã combo tối thiểu 2 ký tự')
    .max(50, 'Mã combo tối đa 50 ký tự')
    .regex(CONCESSION_CODE_REGEX, 'Mã combo chỉ gồm chữ in hoa, chữ số và dấu gạch dưới (_)'),
  name: z.string().trim().min(2, 'Tên combo tối thiểu 2 ký tự').max(150, 'Tên combo tối đa 150 ký tự'),
  description: z.string().trim().max(2000, 'Mô tả tối đa 2000 ký tự').default(''),
  priceVnd: z.coerce
    .number({ error: 'Giá bán phải là số nguyên VND' })
    .int('Giá bán phải là số nguyên VND')
    .min(0, 'Giá bán không được âm'),
  imageUrl: z
    .string()
    .trim()
    .max(1000, 'Đường dẫn ảnh tối đa 1000 ký tự')
    .refine(isValidImageUrlOrEmpty, 'URL ảnh chỉ chấp nhận http(s):// hợp lệ hoặc đường dẫn bắt đầu bằng /')
    .default(''),
  isAvailable: z.boolean().default(true),
});

const EMPTY_VALUES = {
  code: '',
  name: '',
  description: '',
  priceVnd: 89000,
  imageUrl: '',
  isAvailable: true,
};

function ComboPreview({ url }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const trimmed = (url ?? '').trim();
  const canRender = Boolean(trimmed) && isValidImageUrlOrEmpty(trimmed) && failedUrl !== trimmed;

  return (
    <div className="relative flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-amber-500/30 bg-amber-500/10 text-amber-500">
      {canRender ? (
        <img
          src={trimmed}
          alt="Xem trước ảnh combo"
          width={56}
          height={56}
          onError={() => setFailedUrl(trimmed)}
          className="size-full object-cover"
        />
      ) : (
        <Coffee className="size-6" aria-hidden="true" />
      )}
    </div>
  );
}

export function ConcessionFormDialog({ open, onOpenChange, concession = null, isPending = false, onSubmit }) {
  const isEditing = Boolean(concession);

  const {
    register,
    handleSubmit,
    reset,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(ConcessionFormSchema),
    defaultValues: EMPTY_VALUES,
  });

  const watchedImageUrl = useWatch({ control, name: 'imageUrl' });

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(
      concession
        ? {
            code: concession.code ?? '',
            name: concession.name ?? '',
            description: concession.description ?? '',
            priceVnd: concession.priceVnd ?? 0,
            imageUrl: concession.imageUrl ?? '',
            isAvailable: Boolean(concession.isAvailable),
          }
        : EMPTY_VALUES,
    );
  }, [open, concession, reset]);

  function handleValidSubmit(values) {
    onSubmit({
      code: values.code,
      name: values.name,
      description: values.description || '',
      priceVnd: values.priceVnd,
      imageUrl: values.imageUrl || null,
      isAvailable: values.isAvailable,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" closeLabel="Đóng biểu mẫu combo bắp nước">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa combo bắp nước' : 'Thêm combo bắp nước mới'}</DialogTitle>
          <DialogDescription>Cấu hình mã, tên, mô tả, đơn giá VND và ảnh minh họa cho combo bán kèm.</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField
              id="combo-code"
              label="Mã combo"
              required
              hint="Chữ in hoa, số và dấu gạch dưới"
              error={errors.code?.message}
            >
              <Input
                id="combo-code"
                placeholder="COMBO_SOLO"
                aria-invalid={Boolean(errors.code)}
                aria-describedby={errors.code ? 'combo-code-error' : 'combo-code-hint'}
                {...register('code')}
              />
            </FormField>

            <FormField id="combo-price" label="Giá bán (VND)" required error={errors.priceVnd?.message}>
              <Input
                id="combo-price"
                type="number"
                step={1000}
                aria-invalid={Boolean(errors.priceVnd)}
                aria-describedby={errors.priceVnd ? 'combo-price-error' : undefined}
                {...register('priceVnd')}
              />
            </FormField>
          </div>

          <FormField id="combo-name" label="Tên combo" required error={errors.name?.message}>
            <Input
              id="combo-name"
              placeholder="Ví dụ: Combo Solo (1 Bắp Lớn + 1 Nước)"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'combo-name-error' : undefined}
              {...register('name')}
            />
          </FormField>

          <div className="flex items-start gap-3">
            <ComboPreview url={watchedImageUrl} />
            <FormField
              id="combo-image"
              label="Đường dẫn ảnh minh họa"
              hint="Nhận http(s):// hợp lệ hoặc /images/concessions/..."
              error={errors.imageUrl?.message}
              className="flex-1"
            >
              <Input
                id="combo-image"
                placeholder="/images/concessions/combo-solo.jpg"
                aria-invalid={Boolean(errors.imageUrl)}
                aria-describedby={errors.imageUrl ? 'combo-image-error' : 'combo-image-hint'}
                {...register('imageUrl')}
              />
            </FormField>
          </div>

          <FormField id="combo-description" label="Mô tả thành phần" error={errors.description?.message}>
            <textarea
              id="combo-description"
              rows={2}
              placeholder="1 hộp bắp rang bơ vị ngọt/mặn cỡ lớn và 1 ly nước ngọt 22oz."
              className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...register('description')}
            />
          </FormField>

          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="combo-available"
              type="checkbox"
              className="size-4 rounded border-input accent-primary cursor-pointer"
              {...register('isAvailable')}
            />
            <label htmlFor="combo-available" className="text-sm font-medium text-foreground cursor-pointer">
              Đang bán (hiển thị tại bước chọn combo)
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo combo'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
