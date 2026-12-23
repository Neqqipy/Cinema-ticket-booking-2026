import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { CreateCinemaBodySchema } from '@cinema/shared-schemas/cinema';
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
import { slugifyVietnamese } from '@/features/admin-cinemas/form-utils';

const EMPTY_VALUES = {
  name: '',
  slug: '',
  city: '',
  address: '',
  isActive: true,
};

export function CinemaFormDialog({ open, onOpenChange, cinema = null, isPending = false, onSubmit }) {
  const isEditing = Boolean(cinema);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getFieldState,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(CreateCinemaBodySchema),
    defaultValues: EMPTY_VALUES,
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(
      cinema
        ? {
            name: cinema.name ?? '',
            slug: cinema.slug ?? '',
            city: cinema.city ?? '',
            address: cinema.address ?? '',
            isActive: Boolean(cinema.isActive),
          }
        : EMPTY_VALUES,
    );
  }, [open, cinema, reset]);

  const nameField = register('name');
  const slugField = register('slug');

  function handleNameChange(event) {
    nameField.onChange(event);
    if (!isEditing && !getFieldState('slug').isDirty) {
      setValue('slug', slugifyVietnamese(event.target.value), { shouldValidate: false, shouldDirty: false });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" closeLabel="Đóng biểu mẫu cụm rạp">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa cụm rạp' : 'Thêm cụm rạp mới'}</DialogTitle>
          <DialogDescription>
            {isEditing
              ? 'Cập nhật thông tin hiển thị và trạng thái hoạt động của cụm rạp.'
              : 'Nhập thông tin cơ bản để khởi tạo cụm rạp mới trong hệ thống.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <FormField id="cinema-name" label="Tên cụm rạp" required error={errors.name?.message}>
            <Input
              id="cinema-name"
              placeholder="Ví dụ: CineVN Landmark 81"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'cinema-name-error' : undefined}
              {...nameField}
              onChange={handleNameChange}
            />
          </FormField>

          <FormField
            id="cinema-slug"
            label="Đường dẫn tĩnh (Slug)"
            required
            hint="Chỉ gồm chữ thường, chữ số và dấu gạch ngang."
            error={errors.slug?.message}
          >
            <Input
              id="cinema-slug"
              placeholder="cinevn-landmark-81"
              aria-invalid={Boolean(errors.slug)}
              aria-describedby={errors.slug ? 'cinema-slug-error' : 'cinema-slug-hint'}
              {...slugField}
            />
          </FormField>

          <FormField id="cinema-city" label="Tỉnh / Thành phố" required error={errors.city?.message}>
            <Input
              id="cinema-city"
              placeholder="Ví dụ: TP. Hồ Chí Minh"
              aria-invalid={Boolean(errors.city)}
              aria-describedby={errors.city ? 'cinema-city-error' : undefined}
              {...register('city')}
            />
          </FormField>

          <FormField id="cinema-address" label="Địa chỉ chi tiết" required error={errors.address?.message}>
            <Input
              id="cinema-address"
              placeholder="720A Điện Biên Phủ, Bình Thạnh, TP. Hồ Chí Minh"
              aria-invalid={Boolean(errors.address)}
              aria-describedby={errors.address ? 'cinema-address-error' : undefined}
              {...register('address')}
            />
          </FormField>

          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="cinema-active"
              type="checkbox"
              className="size-4 rounded border-input accent-primary cursor-pointer"
              {...register('isActive')}
            />
            <label htmlFor="cinema-active" className="text-sm font-medium text-foreground cursor-pointer">
              Đang hoạt động (hiển thị trên lịch chiếu công khai)
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo cụm rạp'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
