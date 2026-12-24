import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { CreateGenreBodySchema } from '@cinema/shared-schemas/catalog';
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
import { slugifyText } from '@/features/admin-catalog/api';

const EMPTY_VALUES = { name: '', slug: '' };

export function GenreFormDialog({ open, onOpenChange, genre = null, isPending = false, onSubmit }) {
  const isEditing = Boolean(genre);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getFieldState,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(CreateGenreBodySchema),
    defaultValues: EMPTY_VALUES,
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(genre ? { name: genre.name ?? '', slug: genre.slug ?? '' } : EMPTY_VALUES);
  }, [open, genre, reset]);

  const nameField = register('name');
  const slugField = register('slug');

  function handleNameChange(event) {
    nameField.onChange(event);
    if (!isEditing && !getFieldState('slug').isDirty) {
      setValue('slug', slugifyText(event.target.value), { shouldValidate: false, shouldDirty: false });
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md" closeLabel="Đóng biểu mẫu thể loại">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa thể loại' : 'Thêm thể loại mới'}</DialogTitle>
          <DialogDescription>
            {isEditing ? 'Cập nhật tên hoặc slug của thể loại phim.' : 'Tạo thể loại mới để gắn cho danh mục phim.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-4">
          <FormField id="genre-name" label="Tên thể loại" required error={errors.name?.message}>
            <Input
              id="genre-name"
              placeholder="Ví dụ: Khoa học viễn tưởng"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'genre-name-error' : undefined}
              {...nameField}
              onChange={handleNameChange}
            />
          </FormField>

          <FormField
            id="genre-slug"
            label="Đường dẫn tĩnh (Slug)"
            required
            hint="Chỉ gồm chữ thường, chữ số và dấu gạch ngang."
            error={errors.slug?.message}
          >
            <Input
              id="genre-slug"
              placeholder="khoa-hoc-vien-tuong"
              aria-invalid={Boolean(errors.slug)}
              aria-describedby={errors.slug ? 'genre-slug-error' : 'genre-slug-hint'}
              {...slugField}
            />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo thể loại'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
