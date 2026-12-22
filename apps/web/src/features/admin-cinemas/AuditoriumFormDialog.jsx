import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { AUDITORIUM_FORMATS, ROW_LABEL_REGEX } from '@cinema/shared-schemas/auditorium';
import { z } from '@cinema/shared-schemas/openapi';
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
import { parseRowListInput } from '@/features/admin-cinemas/form-utils';

const AuditoriumFormSchema = z
  .object({
    name: z.string().trim().min(1, 'Tên phòng chiếu không được để trống').max(100, 'Tên phòng tối đa 100 ký tự'),
    format: z.enum(AUDITORIUM_FORMATS, { error: 'Định dạng phòng chiếu phải là 2D, 3D hoặc IMAX' }),
    rowCount: z.coerce
      .number({ error: 'Số hàng phải là số nguyên' })
      .int('Số hàng phải là số nguyên')
      .min(1, 'Số hàng tối thiểu là 1')
      .max(26, 'Số hàng tối đa là 26'),
    colCount: z.coerce
      .number({ error: 'Số cột phải là số nguyên' })
      .int('Số cột phải là số nguyên')
      .min(1, 'Số cột tối thiểu là 1')
      .max(40, 'Số cột tối đa là 40'),
    isActive: z.boolean().default(true),
    vipRowsText: z.string().optional().default(''),
    coupleRowsText: z.string().optional().default(''),
  })
  .superRefine((data, ctx) => {
    const vipRows = parseRowListInput(data.vipRowsText);
    const coupleRows = parseRowListInput(data.coupleRowsText);
    const maxRowLabel = String.fromCharCode(64 + data.rowCount);

    for (const label of vipRows) {
      if (!ROW_LABEL_REGEX.test(label) || label.charCodeAt(0) - 65 >= data.rowCount) {
        ctx.addIssue({
          code: 'custom',
          path: ['vipRowsText'],
          message: `Hàng VIP "${label}" không hợp lệ (chỉ nhận 1 chữ cái từ A đến ${maxRowLabel})`,
        });
        break;
      }
    }

    const vipSet = new Set(vipRows);
    for (const label of coupleRows) {
      if (!ROW_LABEL_REGEX.test(label) || label.charCodeAt(0) - 65 >= data.rowCount) {
        ctx.addIssue({
          code: 'custom',
          path: ['coupleRowsText'],
          message: `Hàng ghế đôi "${label}" không hợp lệ (chỉ nhận 1 chữ cái từ A đến ${maxRowLabel})`,
        });
        break;
      }
      if (vipSet.has(label)) {
        ctx.addIssue({
          code: 'custom',
          path: ['coupleRowsText'],
          message: `Hàng "${label}" không thể đồng thời là hàng VIP và hàng ghế đôi`,
        });
        break;
      }
    }
  });

const DEFAULT_VALUES = {
  name: '',
  format: '2D',
  rowCount: 8,
  colCount: 10,
  isActive: true,
  vipRowsText: 'D, E, F',
  coupleRowsText: 'H',
};

export function AuditoriumFormDialog({
  open,
  onOpenChange,
  cinemaName,
  auditorium = null,
  isPending = false,
  onSubmit,
}) {
  const isEditing = Boolean(auditorium);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(AuditoriumFormSchema),
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(
      auditorium
        ? {
            name: auditorium.name ?? '',
            format: auditorium.format ?? '2D',
            rowCount: auditorium.rowCount ?? 8,
            colCount: auditorium.colCount ?? 10,
            isActive: Boolean(auditorium.isActive),
            vipRowsText: '',
            coupleRowsText: '',
          }
        : DEFAULT_VALUES,
    );
  }, [open, auditorium, reset]);

  function handleValidSubmit(values) {
    if (isEditing) {
      onSubmit({
        name: values.name,
        format: values.format,
        rowCount: values.rowCount,
        colCount: values.colCount,
        isActive: values.isActive,
      });
      return;
    }

    const vipRows = parseRowListInput(values.vipRowsText);
    const coupleRows = parseRowListInput(values.coupleRowsText);
    const payload = {
      name: values.name,
      format: values.format,
      rowCount: values.rowCount,
      colCount: values.colCount,
      isActive: values.isActive,
      generateSeats: true,
    };
    if (vipRows.length > 0) {
      payload.vipRows = vipRows;
    }
    if (coupleRows.length > 0) {
      payload.coupleRows = coupleRows;
    }
    onSubmit(payload);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" closeLabel="Đóng biểu mẫu phòng chiếu">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa phòng chiếu' : 'Thêm phòng chiếu mới'}</DialogTitle>
          <DialogDescription>
            {cinemaName
              ? `Thuộc cụm rạp: ${cinemaName}`
              : 'Cấu hình tên phòng, định dạng chiếu và kích thước lưới ghế.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <FormField id="auditorium-name" label="Tên phòng chiếu" required error={errors.name?.message}>
            <Input
              id="auditorium-name"
              placeholder="Ví dụ: Phòng 1 - IMAX"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'auditorium-name-error' : undefined}
              {...register('name')}
            />
          </FormField>

          <FormField id="auditorium-format" label="Định dạng chiếu" required error={errors.format?.message}>
            <select
              id="auditorium-format"
              aria-invalid={Boolean(errors.format)}
              aria-describedby={errors.format ? 'auditorium-format-error' : undefined}
              className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              {...register('format')}
            >
              {AUDITORIUM_FORMATS.map((fmt) => (
                <option key={fmt} value={fmt}>
                  {fmt}
                </option>
              ))}
            </select>
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="auditorium-rows" label="Số hàng (1-26)" required error={errors.rowCount?.message}>
              <Input
                id="auditorium-rows"
                type="number"
                min={1}
                max={26}
                aria-invalid={Boolean(errors.rowCount)}
                aria-describedby={errors.rowCount ? 'auditorium-rows-error' : undefined}
                {...register('rowCount')}
              />
            </FormField>

            <FormField id="auditorium-cols" label="Số cột mỗi hàng (1-40)" required error={errors.colCount?.message}>
              <Input
                id="auditorium-cols"
                type="number"
                min={1}
                max={40}
                aria-invalid={Boolean(errors.colCount)}
                aria-describedby={errors.colCount ? 'auditorium-cols-error' : undefined}
                {...register('colCount')}
              />
            </FormField>
          </div>

          {!isEditing ? (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField
                id="auditorium-vip-rows"
                label="Hàng ghế VIP (tùy chọn)"
                hint="Nhập nhãn hàng cách nhau bởi dấu phẩy, vd: D, E, F"
                error={errors.vipRowsText?.message}
              >
                <Input
                  id="auditorium-vip-rows"
                  placeholder="D, E, F"
                  aria-invalid={Boolean(errors.vipRowsText)}
                  aria-describedby={errors.vipRowsText ? 'auditorium-vip-rows-error' : 'auditorium-vip-rows-hint'}
                  {...register('vipRowsText')}
                />
              </FormField>

              <FormField
                id="auditorium-couple-rows"
                label="Hàng ghế đôi (tùy chọn)"
                hint="Tự ghép cặp 2 ghế liền kề, vd: H"
                error={errors.coupleRowsText?.message}
              >
                <Input
                  id="auditorium-couple-rows"
                  placeholder="H"
                  aria-invalid={Boolean(errors.coupleRowsText)}
                  aria-describedby={
                    errors.coupleRowsText ? 'auditorium-couple-rows-error' : 'auditorium-couple-rows-hint'
                  }
                  {...register('coupleRowsText')}
                />
              </FormField>
            </div>
          ) : null}

          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="auditorium-active"
              type="checkbox"
              className="size-4 rounded border-input accent-primary cursor-pointer"
              {...register('isActive')}
            />
            <label htmlFor="auditorium-active" className="text-sm font-medium text-foreground cursor-pointer">
              Phòng chiếu đang hoạt động
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo phòng chiếu'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
