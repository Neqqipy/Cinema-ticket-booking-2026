import { z } from './openapi.js';
import { PaginationMetaSchema, PaginationQuerySchema } from './common.js';

export const AUDITORIUM_FORMATS = Object.freeze(['2D', '3D', 'IMAX']);
export const SEAT_TYPES = Object.freeze(['standard', 'vip', 'couple']);
export const ROW_LABEL_REGEX = /^[A-Z]$/;

/** Chuyển nhãn hàng 1 ký tự (A..Z) sang chỉ số 0-based (0..25). */
function rowLabelToIndex(label) {
  return label.charCodeAt(0) - 65;
}

function addRowZoneIssues(ctx, { vipRows, coupleRows, rowCount }) {
  const maxRowLabel = rowCount ? String.fromCharCode(64 + rowCount) : null;

  if (rowCount && vipRows) {
    vipRows.forEach((label, idx) => {
      if (rowLabelToIndex(label) >= rowCount) {
        ctx.addIssue({
          code: 'custom',
          path: ['vipRows', idx],
          message: `Hàng "${label}" vượt quá số hàng của phòng chiếu (hợp lệ: A–${maxRowLabel})`,
        });
      }
    });
  }

  if (rowCount && coupleRows) {
    coupleRows.forEach((label, idx) => {
      if (rowLabelToIndex(label) >= rowCount) {
        ctx.addIssue({
          code: 'custom',
          path: ['coupleRows', idx],
          message: `Hàng "${label}" vượt quá số hàng của phòng chiếu (hợp lệ: A–${maxRowLabel})`,
        });
      }
    });
  }

  if (vipRows && coupleRows) {
    const vipSet = new Set(vipRows);
    coupleRows.forEach((label, idx) => {
      if (vipSet.has(label)) {
        ctx.addIssue({
          code: 'custom',
          path: ['coupleRows', idx],
          message: `Hàng "${label}" không thể đồng thời thuộc cả vipRows và coupleRows`,
        });
      }
    });
  }
}

export const AUDITORIUM_SORT_FIELDS = Object.freeze(['name', '-name', 'format', '-format', 'createdAt', '-createdAt']);

const booleanQuerySchema = z.preprocess((val) => {
  if (val === 'true' || val === true) return true;
  if (val === 'false' || val === false) return false;
  return val;
}, z.boolean());

export const AuditoriumIdParamSchema = z
  .object({
    id: z.uuid('ID phòng chiếu không đúng định dạng UUID').openapi({
      example: '22222222-2222-4222-8222-222222222201',
      description: 'Định danh UUID của phòng chiếu',
    }),
  })
  .openapi('AuditoriumIdParam');

export const SeatParamSchema = z
  .object({
    id: z.uuid('ID phòng chiếu không đúng định dạng UUID').openapi({
      example: '22222222-2222-4222-8222-222222222201',
    }),
    seatId: z.uuid('ID ghế không đúng định dạng UUID').openapi({
      example: '33333333-3333-4333-8333-333333333301',
    }),
  })
  .openapi('SeatParam');

export const AuditoriumSchema = z
  .object({
    id: z.uuid().openapi({ example: '22222222-2222-4222-8222-222222222201' }),
    cinemaId: z.uuid().openapi({ example: '11111111-1111-4111-8111-111111111101' }),
    name: z.string().min(1).max(100).openapi({ example: 'Phòng 1 - IMAX' }),
    format: z.enum(AUDITORIUM_FORMATS).openapi({ example: 'IMAX' }),
    rowCount: z.number().int().min(1).max(26).openapi({ example: 8 }),
    colCount: z.number().int().min(1).max(40).openapi({ example: 10 }),
    isActive: z.boolean().openapi({ example: true }),
    createdAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
    updatedAt: z.union([z.string(), z.date()]).openapi({ example: '2026-12-20T10:00:00.000Z' }),
  })
  .openapi('Auditorium');

export const CreateAuditoriumBodySchema = z
  .object({
    cinemaId: z.uuid('cinemaId không đúng định dạng UUID').openapi({
      example: '11111111-1111-4111-8111-111111111101',
    }),
    name: z
      .string()
      .trim()
      .min(1, 'Tên phòng chiếu không được rỗng')
      .max(100, 'Tên phòng chiếu tối đa 100 ký tự')
      .openapi({ example: 'Phòng 1 - IMAX' }),
    format: z.enum(AUDITORIUM_FORMATS, { error: 'Định dạng phòng chiếu phải là 2D, 3D hoặc IMAX' }).openapi({
      example: 'IMAX',
    }),
    rowCount: z
      .number()
      .int('Số hàng phải là số nguyên')
      .min(1, 'Số hàng tối thiểu là 1')
      .max(26, 'Số hàng tối đa là 26')
      .openapi({ example: 8 }),
    colCount: z
      .number()
      .int('Số cột phải là số nguyên')
      .min(1, 'Số cột tối thiểu là 1')
      .max(40, 'Số cột tối đa là 40')
      .openapi({ example: 10 }),
    isActive: z.boolean().default(true).openapi({ example: true }),
    generateSeats: z.boolean().default(true).openapi({
      example: true,
      description: 'Tự động sinh ma trận ghế theo kích thước rowCount × colCount khi tạo phòng chiếu',
    }),
    vipRows: z
      .array(z.string().trim().toUpperCase().regex(ROW_LABEL_REGEX, 'Nhãn hàng phải là 1 chữ in hoa (A-Z)'))
      .optional()
      .openapi({ example: ['D', 'E', 'F', 'G'], description: 'Danh sách nhãn hàng VIP (tùy chọn)' }),
    coupleRows: z
      .array(z.string().trim().toUpperCase().regex(ROW_LABEL_REGEX, 'Nhãn hàng phải là 1 chữ in hoa (A-Z)'))
      .optional()
      .openapi({ example: ['H'], description: 'Danh sách nhãn hàng ghế đôi (tùy chọn)' }),
  })
  .superRefine((data, ctx) => {
    addRowZoneIssues(ctx, {
      vipRows: data.vipRows,
      coupleRows: data.coupleRows,
      rowCount: data.rowCount,
    });
  })
  .openapi('CreateAuditoriumBody');

export const UpdateAuditoriumBodySchema = z
  .object({
    name: z.string().trim().min(1, 'Tên phòng chiếu không được rỗng').max(100).optional(),
    format: z.enum(AUDITORIUM_FORMATS, { error: 'Định dạng phòng chiếu phải là 2D, 3D hoặc IMAX' }).optional(),
    rowCount: z.number().int().min(1).max(26).optional(),
    colCount: z.number().int().min(1).max(40).optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật',
  })
  .openapi('UpdateAuditoriumBody');

export const ListAuditoriumsQuerySchema = PaginationQuerySchema.extend({
  cinemaId: z.uuid('cinemaId không đúng định dạng UUID').optional(),
  format: z.enum(AUDITORIUM_FORMATS).optional(),
  isActive: booleanQuerySchema.optional(),
  sort: z
    .enum(AUDITORIUM_SORT_FIELDS, {
      error: `Trường sắp xếp không hợp lệ. Chỉ chấp nhận: ${AUDITORIUM_SORT_FIELDS.join(', ')}`,
    })
    .default('name'),
}).openapi('ListAuditoriumsQuery');

export const SeatSchema = z
  .object({
    id: z.uuid().openapi({ example: '33333333-3333-4333-8333-333333333301' }),
    auditoriumId: z.uuid().openapi({ example: '22222222-2222-4222-8222-222222222201' }),
    rowLabel: z.string().regex(ROW_LABEL_REGEX).openapi({ example: 'A' }),
    seatNumber: z.number().int().min(1).max(40).openapi({ example: 1 }),
    seatType: z.enum(SEAT_TYPES).openapi({ example: 'standard' }),
    coupleGroup: z.string().max(20).nullable().openapi({ example: null }),
    isActive: z.boolean().openapi({ example: true }),
  })
  .openapi('Seat');

export const SeatInputSchema = z
  .object({
    rowLabel: z.string().trim().toUpperCase().regex(ROW_LABEL_REGEX, 'Nhãn hàng phải là 1 chữ in hoa (A-Z)'),
    seatNumber: z.number().int().min(1, 'Số ghế tối thiểu là 1').max(40, 'Số ghế tối đa là 40'),
    seatType: z.enum(SEAT_TYPES, { error: 'Loại ghế phải là standard, vip hoặc couple' }),
    coupleGroup: z.string().trim().min(1).max(20).nullable().optional(),
    isActive: z.boolean().default(true),
  })
  .superRefine((seat, ctx) => {
    const hasGroup = typeof seat.coupleGroup === 'string' && seat.coupleGroup.trim().length > 0;
    if (seat.seatType === 'couple' && !hasGroup) {
      ctx.addIssue({
        code: 'custom',
        path: ['coupleGroup'],
        message: 'Ghế đôi (couple) bắt buộc phải có mã nhóm coupleGroup',
      });
    }
    if (seat.seatType !== 'couple' && hasGroup) {
      ctx.addIssue({
        code: 'custom',
        path: ['coupleGroup'],
        message: 'Chỉ ghế loại couple mới được phép có coupleGroup',
      });
    }
  })
  .openapi('SeatInput');

export const ReplaceSeatLayoutBodySchema = z
  .object({
    autoGenerate: z.boolean().optional().openapi({
      example: false,
      description: 'Đặt true để yêu cầu hệ thống tự động sinh lại ma trận ghế theo kích thước phòng chiếu',
    }),
    seats: z.array(SeatInputSchema).min(1, 'Danh sách ghế phải có ít nhất 1 ghế').optional(),
    vipRows: z
      .array(z.string().trim().toUpperCase().regex(ROW_LABEL_REGEX, 'Nhãn hàng phải là 1 chữ in hoa (A-Z)'))
      .optional(),
    coupleRows: z
      .array(z.string().trim().toUpperCase().regex(ROW_LABEL_REGEX, 'Nhãn hàng phải là 1 chữ in hoa (A-Z)'))
      .optional(),
  })
  .superRefine((data, ctx) => {
    const hasSeats = Array.isArray(data.seats) && data.seats.length > 0;
    const isAutoGenerate = data.autoGenerate === true;
    const hasZoneConfig = data.vipRows !== undefined || data.coupleRows !== undefined;

    if (!hasSeats && !isAutoGenerate) {
      ctx.addIssue({
        code: 'custom',
        path: [],
        message: 'Phải cung cấp danh sách seats cụ thể hoặc đặt autoGenerate: true để tự sinh sơ đồ ghế',
      });
    }

    if (hasSeats && (isAutoGenerate || hasZoneConfig)) {
      ctx.addIssue({
        code: 'custom',
        path: ['seats'],
        message: 'Không thể truyền đồng thời seats với autoGenerate, vipRows hoặc coupleRows',
      });
    }

    addRowZoneIssues(ctx, {
      vipRows: data.vipRows,
      coupleRows: data.coupleRows,
    });
  })
  .openapi('ReplaceSeatLayoutBody');

export const UpdateSeatBodySchema = z
  .object({
    seatType: z.enum(SEAT_TYPES).optional(),
    coupleGroup: z.string().trim().min(1).max(20).nullable().optional(),
    isActive: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: 'Cần cung cấp ít nhất một trường để cập nhật ghế',
  })
  .openapi('UpdateSeatBody');

export const SeatSummarySchema = z
  .object({
    total: z.number().int().min(0),
    active: z.number().int().min(0),
    standard: z.number().int().min(0),
    vip: z.number().int().min(0),
    couple: z.number().int().min(0),
  })
  .openapi('SeatSummary');

export const SeatMatrixRowSchema = z
  .object({
    rowLabel: z.string().regex(ROW_LABEL_REGEX),
    seats: z.array(SeatSchema),
  })
  .openapi('SeatMatrixRow');

export const SeatMatrixResponseSchema = z
  .object({
    data: z.object({
      auditorium: AuditoriumSchema,
      summary: SeatSummarySchema,
      matrix: z.array(SeatMatrixRowSchema),
      seats: z.array(SeatSchema),
    }),
  })
  .openapi('SeatMatrixResponse');

export const AuditoriumListResponseSchema = z
  .object({
    data: z.array(AuditoriumSchema),
    meta: PaginationMetaSchema,
  })
  .openapi('AuditoriumListResponse');

export const AuditoriumSingleResponseSchema = z
  .object({
    data: AuditoriumSchema,
    seatSummary: SeatSummarySchema.optional(),
  })
  .openapi('AuditoriumSingleResponse');

export const SeatSingleResponseSchema = z
  .object({
    data: SeatSchema,
  })
  .openapi('SeatSingleResponse');
