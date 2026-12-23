import { useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { Film } from 'lucide-react';
import { useForm, useWatch } from 'react-hook-form';
import { CATALOG_SLUG_REGEX, MOVIE_AGE_RATINGS, MOVIE_STATUSES } from '@cinema/shared-schemas/catalog';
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
import { slugifyText } from '@/features/admin-catalog/api';

function isValidMediaUrlOrEmpty(val) {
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

const MovieFormSchema = z.object({
  title: z.string().trim().min(1, 'Tên phim không được để trống').max(200, 'Tên phim tối đa 200 ký tự'),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Slug tối thiểu 2 ký tự')
    .max(220, 'Slug tối đa 220 ký tự')
    .regex(CATALOG_SLUG_REGEX, 'Slug chỉ gồm chữ thường, chữ số và dấu gạch ngang'),
  description: z.string().trim().max(5000, 'Mô tả tối đa 5000 ký tự').default(''),
  director: z.string().trim().max(150, 'Tên đạo diễn tối đa 150 ký tự').default(''),
  castMembers: z.string().trim().max(2000, 'Danh sách diễn viên tối đa 2000 ký tự').default(''),
  durationMinutes: z.coerce
    .number({ error: 'Thời lượng phải là số nguyên dương' })
    .int('Thời lượng phải là số nguyên')
    .min(1, 'Thời lượng tối thiểu 1 phút')
    .max(600, 'Thời lượng tối đa 600 phút'),
  releaseDate: z
    .string()
    .trim()
    .refine((val) => !val || /^\d{4}-\d{2}-\d{2}$/.test(val), 'Ngày khởi chiếu phải đúng định dạng YYYY-MM-DD')
    .default(''),
  ageRating: z.enum(MOVIE_AGE_RATINGS, { error: 'Nhãn độ tuổi không hợp lệ' }),
  language: z.string().trim().min(1, 'Ngôn ngữ không được để trống').max(50, 'Ngôn ngữ tối đa 50 ký tự'),
  posterUrl: z
    .string()
    .trim()
    .max(1000, 'Đường dẫn poster tối đa 1000 ký tự')
    .refine(isValidMediaUrlOrEmpty, 'URL poster chỉ chấp nhận http(s):// hợp lệ hoặc đường dẫn bắt đầu bằng /')
    .default(''),
  status: z.enum(MOVIE_STATUSES, { error: 'Trạng thái phát hành không hợp lệ' }),
  genreIds: z.array(z.string()).max(20, 'Tối đa 20 thể loại cho một phim').default([]),
});

const STATUS_LABELS = {
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
  ended: 'Ngừng chiếu',
};

const EMPTY_VALUES = {
  title: '',
  slug: '',
  description: '',
  director: '',
  castMembers: '',
  durationMinutes: 120,
  releaseDate: '',
  ageRating: 'T13',
  language: 'Tiếng Việt',
  posterUrl: '',
  status: 'now_showing',
  genreIds: [],
};

function PosterPreview({ url }) {
  const [failedUrl, setFailedUrl] = useState(null);
  const trimmed = (url ?? '').trim();
  const canRender = Boolean(trimmed) && isValidMediaUrlOrEmpty(trimmed) && failedUrl !== trimmed;

  return (
    <div className="relative aspect-[2/3] w-20 shrink-0 overflow-hidden rounded-lg border border-border bg-gradient-to-br from-rose-950/90 via-slate-900 to-slate-950">
      {canRender ? (
        <img
          src={trimmed}
          alt="Xem trước poster phim"
          width={80}
          height={120}
          onError={() => setFailedUrl(trimmed)}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full flex-col items-center justify-center gap-1 p-1 text-center text-white/50">
          <Film className="size-5" aria-hidden="true" />
          <span className="text-[10px] leading-tight">2:3</span>
        </div>
      )}
    </div>
  );
}

export function MovieFormDialog({
  open,
  onOpenChange,
  movie = null,
  genres = [],
  onManageGenres,
  isPending = false,
  onSubmit,
}) {
  const isEditing = Boolean(movie);

  const {
    register,
    handleSubmit,
    reset,
    setValue,
    getFieldState,
    control,
    formState: { errors },
  } = useForm({
    resolver: zodResolver(MovieFormSchema),
    defaultValues: EMPTY_VALUES,
  });

  const watchedPosterUrl = useWatch({ control, name: 'posterUrl' });
  const watchedGenreIds = useWatch({ control, name: 'genreIds' }) ?? [];

  useEffect(() => {
    if (!open) {
      return;
    }
    reset(
      movie
        ? {
            title: movie.title ?? '',
            slug: movie.slug ?? '',
            description: movie.description ?? '',
            director: movie.director ?? '',
            castMembers: movie.castMembers ?? '',
            durationMinutes: movie.durationMinutes ?? 120,
            releaseDate: movie.releaseDate ?? '',
            ageRating: movie.ageRating ?? 'T13',
            language: movie.language ?? 'Tiếng Việt',
            posterUrl: movie.posterUrl ?? '',
            status: movie.status ?? 'now_showing',
            genreIds: Array.isArray(movie.genres) ? movie.genres.map((g) => g.id) : [],
          }
        : EMPTY_VALUES,
    );
  }, [open, movie, reset]);

  const titleField = register('title');
  const slugField = register('slug');

  function handleTitleChange(event) {
    titleField.onChange(event);
    if (!isEditing && !getFieldState('slug').isDirty) {
      setValue('slug', slugifyText(event.target.value), { shouldValidate: false, shouldDirty: false });
    }
  }

  function toggleGenre(genreId) {
    const next = watchedGenreIds.includes(genreId)
      ? watchedGenreIds.filter((id) => id !== genreId)
      : [...watchedGenreIds, genreId];
    setValue('genreIds', next, { shouldValidate: true });
  }

  function handleValidSubmit(values) {
    onSubmit({
      title: values.title,
      slug: values.slug,
      description: values.description || '',
      director: values.director || null,
      castMembers: values.castMembers || null,
      durationMinutes: values.durationMinutes,
      releaseDate: values.releaseDate || null,
      ageRating: values.ageRating,
      language: values.language,
      posterUrl: values.posterUrl || null,
      status: values.status,
      genreIds: values.genreIds,
    });
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl" closeLabel="Đóng biểu mẫu phim">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa phim' : 'Thêm phim mới'}</DialogTitle>
          <DialogDescription>
            Nhập đầy đủ thông tin phim, URL poster hợp lệ (tỉ lệ 2:3) và chọn thể loại tương ứng.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(handleValidSubmit)} noValidate className="flex flex-col gap-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="movie-title" label="Tên phim" required error={errors.title?.message}>
              <Input
                id="movie-title"
                placeholder="Ví dụ: Lật Mặt 8: Vòng Tay Nắng"
                aria-invalid={Boolean(errors.title)}
                aria-describedby={errors.title ? 'movie-title-error' : undefined}
                {...titleField}
                onChange={handleTitleChange}
              />
            </FormField>

            <FormField id="movie-slug" label="Đường dẫn tĩnh (Slug)" required error={errors.slug?.message}>
              <Input
                id="movie-slug"
                placeholder="lat-mat-8-vong-tay-nang"
                aria-invalid={Boolean(errors.slug)}
                aria-describedby={errors.slug ? 'movie-slug-error' : undefined}
                {...slugField}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <FormField id="movie-duration" label="Thời lượng (phút)" required error={errors.durationMinutes?.message}>
              <Input
                id="movie-duration"
                type="number"
                min={1}
                max={600}
                aria-invalid={Boolean(errors.durationMinutes)}
                aria-describedby={errors.durationMinutes ? 'movie-duration-error' : undefined}
                {...register('durationMinutes')}
              />
            </FormField>

            <FormField id="movie-age" label="Nhãn độ tuổi" required error={errors.ageRating?.message}>
              <select
                id="movie-age"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register('ageRating')}
              >
                {MOVIE_AGE_RATINGS.map((rating) => (
                  <option key={rating} value={rating}>
                    {rating}
                  </option>
                ))}
              </select>
            </FormField>

            <FormField id="movie-status" label="Trạng thái phát hành" required error={errors.status?.message}>
              <select
                id="movie-status"
                className="flex h-10 w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                {...register('status')}
              >
                {MOVIE_STATUSES.map((st) => (
                  <option key={st} value={st}>
                    {STATUS_LABELS[st]}
                  </option>
                ))}
              </select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="movie-release" label="Ngày khởi chiếu" error={errors.releaseDate?.message}>
              <Input
                id="movie-release"
                type="date"
                aria-invalid={Boolean(errors.releaseDate)}
                aria-describedby={errors.releaseDate ? 'movie-release-error' : undefined}
                {...register('releaseDate')}
              />
            </FormField>

            <FormField id="movie-language" label="Ngôn ngữ" required error={errors.language?.message}>
              <Input
                id="movie-language"
                placeholder="Tiếng Việt"
                aria-invalid={Boolean(errors.language)}
                aria-describedby={errors.language ? 'movie-language-error' : undefined}
                {...register('language')}
              />
            </FormField>
          </div>

          <div className="flex items-start gap-3">
            <PosterPreview url={watchedPosterUrl} />
            <FormField
              id="movie-poster"
              label="Đường dẫn ảnh Poster"
              hint="Nhận http(s):// hợp lệ hoặc đường dẫn nội bộ /images/posters/..."
              error={errors.posterUrl?.message}
              className="flex-1"
            >
              <Input
                id="movie-poster"
                placeholder="https://example.com/poster.jpg hoặc /images/posters/phim.jpg"
                aria-invalid={Boolean(errors.posterUrl)}
                aria-describedby={errors.posterUrl ? 'movie-poster-error' : 'movie-poster-hint'}
                {...register('posterUrl')}
              />
            </FormField>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <FormField id="movie-director" label="Đạo diễn" error={errors.director?.message}>
              <Input id="movie-director" placeholder="Ví dụ: Lý Hải" {...register('director')} />
            </FormField>

            <FormField id="movie-cast" label="Diễn viên chính" error={errors.castMembers?.message}>
              <Input id="movie-cast" placeholder="Nguyễn A, Trần B..." {...register('castMembers')} />
            </FormField>
          </div>

          <fieldset className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <legend className="text-sm font-medium text-foreground">Thể loại phim</legend>
              {typeof onManageGenres === 'function' ? (
                <button
                  type="button"
                  onClick={onManageGenres}
                  className="text-xs font-semibold text-primary hover:underline cursor-pointer"
                >
                  Quản lý thể loại
                </button>
              ) : null}
            </div>
            {genres.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {genres.map((genre) => {
                  const checked = watchedGenreIds.includes(genre.id);
                  return (
                    <label
                      key={genre.id}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-secondary/40 px-2.5 py-1.5 text-xs font-medium text-foreground cursor-pointer hover:bg-secondary"
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleGenre(genre.id)}
                        className="size-3.5 accent-primary cursor-pointer"
                      />
                      <span>{genre.name}</span>
                    </label>
                  );
                })}
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">Chưa có thể loại nào.</p>
            )}
          </fieldset>

          <FormField id="movie-description" label="Mô tả nội dung" error={errors.description?.message}>
            <textarea
              id="movie-description"
              rows={3}
              placeholder="Tóm tắt ngắn nội dung bộ phim..."
              className="flex w-full rounded-lg border border-input bg-card px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              {...register('description')}
            />
          </FormField>

          <DialogFooter>
            <Button type="button" variant="outline" disabled={isPending} onClick={() => onOpenChange(false)}>
              Hủy
            </Button>
            <Button type="submit" disabled={isPending}>
              {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo phim mới'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
