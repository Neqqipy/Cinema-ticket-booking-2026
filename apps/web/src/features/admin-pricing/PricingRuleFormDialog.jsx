import { useEffect } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { z } from '@cinema/shared-schemas/openapi';
import {
  normalizeTimeString,
  PRICING_DAY_TYPES,
  PRICING_END_TIME_REGEX,
  PRICING_FORMATS,
  PRICING_SEAT_TYPES,
  PRICING_START_TIME_REGEX,
  PRICING_TIME_SLOT_REGEX,
  timeStringToSeconds,
} from '@cinema/shared-schemas/pricing';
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
import { formatShortTime } from '@/features/admin-pricing/api';

const PricingRuleFormSchema = z
  .object({
    name: z.string().trim().min(2, 'Tên quy tắc giá tối thiểu 2 ký tự').max(150, 'Tên quy tắc giá tối đa 150 ký tự'),
    format: z.enum(PRICING_FORMATS, { error: 'Định dạng phòng chiếu phải là 2D, 3D hoặc IMAX' }),
    seatType: z.enum(PRICING_SEAT_TYPES, { error: 'Loại ghế phải là standard, vip hoặc couple' }),
    dayType: z.enum(PRICING_DAY_TYPES, { error: 'Loại ngày phải là weekday hoặc weekend' }),
    timeSlot: z
      .string()
      .trim()
      .toLowerCase()
      .min(2, 'Mã khung giờ tối thiểu 2 ký tự')
      .max(30, 'Mã khung giờ tối đa 30 ký tự')
      .regex(PRICING_TIME_SLOT_REGEX, 'Mã khung giờ phải dùng snake_case bắt đầu bằng chữ thường (a-z)'),
    startTime: z.string().trim().regex(PRICING_START_TIME_REGEX, 'Giờ bắt đầu phải theo định dạng HH:mm (00:00-23:59)'),
    endTime: z.string().trim().regex(PRICING_END_TIME_REGEX, 'Giờ kết thúc phải theo định dạng HH:mm (00:00-24:00)'),
    priceVnd: z.coerce
      .number({ error: 'Giá vé phải là số nguyên VND' })
      .int('Giá vé phải là số nguyên VND')
      .min(0, 'Giá vé không được âm'),
    priority: z.coerce.number({ error: 'Độ ưu tiên phải là số nguyên' }).int('Độ ưu tiên phải là số nguyên').default(0),
    isActive: z.boolean().default(true),
  })
  .superRefine((data, ctx) => {
    if (timeStringToSeconds(data.startTime) >= timeStringToSeconds(data.endTime)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endTime'],
        message: 'Giờ kết thúc phải lớn hơn giờ bắt đầu',
      });
    }
  });

const SEAT_TYPE_LABELS = {
  standard: 'Thường (Standard)',
  vip: 'VIP',
  couple: 'Ghế đôi (Couple)',
};

const DAY_TYPE_LABELS = {
  weekday: 'Ngày thường (T2-T6)',
  weekend: 'Cuối tuần (T7-CN)',
};

const DEFAULT_VALUES = {
  name: '',
  format: '2D',
  seatType: 'standard',
  dayType: 'weekday',
  timeSlot: 'evening',
  startTime: '17:00',
  endTime: '22:00',
  priceVnd: 95000,
  priority: 0,
  isActive: true,
};

export function PricingRuleFormDialog({ open, onOpenChange, rule = null, isPending = false, onSubmit }) {
  const isEditing = Boolean(rule);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(PricingRuleFormSchema),
    defaultValues: DEFAULT_VALUES,
  });

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(
      rule
        ? {
            name: rule.name ?? '',
            format: rule.format ?? '2D',
            seatType: rule.seatType ?? 'standard',
            dayType: rule.dayType ?? 'weekday',
            timeSlot: rule.timeSlot ?? 'evening',
            startTime: formatShortTime(rule.startTime),
            endTime: formatShortTime(rule.endTime),
            priceVnd: rule.priceVnd ?? 0,
            priority: rule.priority ?? 0,
            isActive: Boolean(rule.isActive),
          }
        : DEFAULT_VALUES,
    );
  }, [open, rule, reset]);

  function handleValidSubmit(values) {
    onSubmit({
      name: values.name,
      format: values.format,
      seatType: values.seatType,
      dayType: values.dayType,
      timeSlot: values.timeSlot,
      startTime: normalizeTimeString(values.startTime),
      endTime: normalizeTimeString(values.endTime),
      priceVnd: values.priceVnd,
      priority: values.priority,
      isActive: values.isActive,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg" closeLabel="Đóng biểu mẫu quy tắc giá">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa quy tắc giá vé' : 'Thêm quy tắc giá vé mới'}</DialogTitle>
          <DialogDescription>
            Thiết lập đơn giá VND theo định dạng phòng, loại ghế, loại ngày và khung giờ (Asia/Ho_Chi_Minh).
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <FormField id="rule-name" label="Tên quy tắc giá" required error={errors.name?.message}>
            <Input
              id="rule-name"
              placeholder="Ví dụ: 2D · VIP · Cuối tuần · Tối"
              aria-invalid={Boolean(errors.name)}
              aria-describedby={errors.name ? 'rule-name-error' : undefined}
              {...register('name')}
            />
          </FormField>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="rule-format" label="Định dạng" required error={errors.format?.message}>
              <select
                id="rule-format"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register('format')}
              >
                {PRICING_FORMATS.map((fmt) => (
                  <option key={fmt} value={fmt}>
                    {fmt}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="rule-seat-type" label="Loại ghế" required error={errors.seatType?.message}>
              <select
                id="rule-seat-type"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register('seatType')}
              >
                {PRICING_SEAT_TYPES.map((st) => (
                  <option key={st} value={st}>
                    {SEAT_TYPE_LABELS[st]}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="rule-day-type" label="Loại ngày" required error={errors.dayType?.message}>
              <select
                id="rule-day-type"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register('dayType')}
              >
                {PRICING_DAY_TYPES.map((dt) => (
                  <option key={dt} value={dt}>
                    {DAY_TYPE_LABELS[dt]}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField
              id="rule-timeslot"
              label="Mã khung giờ"
              required
              hint="vd: morning, evening, late_night"
              error={errors.timeSlot?.message}
            >
              <Input
                id="rule-timeslot"
                placeholder="evening"
                aria-invalid={Boolean(errors.timeSlot)}
                aria-describedby={errors.timeSlot ? 'rule-timeslot-error' : 'rule-timeslot-hint'}
                {...register('timeSlot')}
              />
            </FormField>

            <FormField
              id="rule-start-time"
              label="Giờ bắt đầu"
              required
              hint="Định dạng HH:mm"
              error={errors.startTime?.message}
            >
              <Input
                id="rule-start-time"
                placeholder="17:00"
                aria-invalid={Boolean(errors.startTime)}
                aria-describedby={errors.startTime ? 'rule-start-time-error' : 'rule-start-time-hint'}
                {...register('startTime')}
              />
            </FormField>

            <FormField
              id="rule-end-time"
              label="Giờ kết thúc"
              required
              hint="Hỗ trợ tới 24:00"
              error={errors.endTime?.message}
            >
              <Input
                id="rule-end-time"
                placeholder="22:00"
                aria-invalid={Boolean(errors.endTime)}
                aria-describedby={errors.endTime ? 'rule-end-time-error' : 'rule-end-time-hint'}
                {...register('endTime')}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="rule-price" label="Đơn giá vé (VND)" required error={errors.priceVnd?.message}>
              <Input
                id="rule-price"
                type="number"
                step={1000}
                aria-invalid={Boolean(errors.priceVnd)}
                aria-describedby={errors.priceVnd ? 'rule-price-error' : undefined}
                {...register('priceVnd')}
              />
            </FormField>

            <FormField id="rule-priority" label="Độ ưu tiên" error={errors.priority?.message}>
              <Input
                id="rule-priority"
                type="number"
                aria-invalid={Boolean(errors.priority)}
                aria-describedby={errors.priority ? 'rule-priority-error' : undefined}
                {...register('priority')}
              />
            </FormField>
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="rule-active"
              type="checkbox"
              className="size-4 rounded border-input accent-primary cursor-pointer"
              {...register('isActive')}
            />
            <label htmlFor="rule-active" className="text-sm font-medium text-foreground cursor-pointer">
              Áp dụng quy tắc giá này
            </label>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo quy tắc giá'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
