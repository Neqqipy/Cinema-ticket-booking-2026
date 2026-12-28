import { useMemo, useState } from 'react';
import { Clock } from 'lucide-react';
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
import {
  DEFAULT_CLEANING_MINUTES,
  estimateShowtimeEndsAtIso,
  getMinVnDateTimeLocal,
  isoUtcToVnDateTimeLocal,
  vnDateTimeLocalToIsoUtc,
} from '@/features/manager-ops/datetime-vn';
import { formatDateTime } from '@/lib/intl';

const SELECT_CLASS =
  'h-10 w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60';

function ShowtimeFormBody({
  showtime,
  cinemas,
  auditoriums,
  availableMovies,
  lockedCinemaId,
  isPending,
  onClose,
  onSubmit,
}) {
  const isEditing = Boolean(showtime);

  const initialCinemaId = showtime ? lockedCinemaId || showtime.cinemaId || '' : lockedCinemaId || cinemas[0]?.id || '';
  const initialAuditoriumId = showtime
    ? showtime.auditoriumId || ''
    : (auditoriums.find((item) => item.isActive !== false && (!initialCinemaId || item.cinemaId === initialCinemaId))
        ?.id ?? '');
  const initialMovieId = showtime ? showtime.movieId || '' : (availableMovies[0]?.id ?? '');
  const initialStartsAt = showtime ? isoUtcToVnDateTimeLocal(showtime.startsAt) : getMinVnDateTimeLocal(new Date(), 60);

  const [cinemaId, setCinemaId] = useState(initialCinemaId);
  const [auditoriumId, setAuditoriumId] = useState(initialAuditoriumId);
  const [movieId, setMovieId] = useState(initialMovieId);
  const [startsAtLocal, setStartsAtLocal] = useState(initialStartsAt);
  const [errors, setErrors] = useState({});
  const [submitError, setSubmitError] = useState('');

  const filteredAuditoriums = useMemo(() => {
    const activeList = auditoriums.filter((item) => item.isActive !== false || item.id === showtime?.auditoriumId);
    if (!cinemaId) {
      return activeList;
    }
    return activeList.filter((item) => item.cinemaId === cinemaId);
  }, [auditoriums, cinemaId, showtime?.auditoriumId]);

  const selectedMovie = useMemo(() => availableMovies.find((item) => item.id === movieId), [availableMovies, movieId]);
  const selectedAuditorium = useMemo(
    () => filteredAuditoriums.find((item) => item.id === auditoriumId),
    [filteredAuditoriums, auditoriumId],
  );

  const estimatedEndsAtIso = useMemo(
    () => estimateShowtimeEndsAtIso(startsAtLocal, selectedMovie?.durationMinutes, DEFAULT_CLEANING_MINUTES),
    [startsAtLocal, selectedMovie?.durationMinutes],
  );

  function handleCinemaChange(nextCinemaId) {
    setCinemaId(nextCinemaId);
    const firstMatching = auditoriums.find(
      (item) => item.isActive !== false && (!nextCinemaId || item.cinemaId === nextCinemaId),
    );
    setAuditoriumId(firstMatching?.id || '');
  }

  async function handleSubmit(event) {
    event.preventDefault();
    const nextErrors = {};

    if (!auditoriumId) {
      nextErrors.auditoriumId = 'Vui lòng chọn phòng chiếu.';
    }
    if (!movieId) {
      nextErrors.movieId = 'Vui lòng chọn phim.';
    }
    const startsAtIso = vnDateTimeLocalToIsoUtc(startsAtLocal);
    if (!startsAtIso) {
      nextErrors.startsAt = 'Vui lòng chọn ngày giờ bắt đầu hợp lệ.';
    } else if (Date.parse(startsAtIso) <= Date.now()) {
      nextErrors.startsAt = 'Thời gian bắt đầu suất chiếu phải lớn hơn thời điểm hiện tại.';
    }

    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      return;
    }

    setErrors({});
    setSubmitError('');

    try {
      await onSubmit({
        cinemaId: lockedCinemaId || cinemaId || undefined,
        auditoriumId,
        movieId,
        startsAt: startsAtIso,
        format: selectedAuditorium?.format,
      });
      onClose();
    } catch (err) {
      setSubmitError(err?.message || 'Không thể lưu suất chiếu. Vui lòng kiểm tra lại dữ liệu.');
    }
  }

  const minDateTimeLocal = getMinVnDateTimeLocal(new Date(), 1);

  return (
    <form onSubmit={handleSubmit} className="space-y-4" noValidate>
      {submitError ? (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs font-medium text-destructive dark:text-red-400"
        >
          {submitError}
        </div>
      ) : null}

      {!lockedCinemaId ? (
        <FormField id="showtime-cinema" label="Cụm rạp" required>
          <select
            id="showtime-cinema"
            value={cinemaId}
            onChange={(event) => handleCinemaChange(event.target.value)}
            className={SELECT_CLASS}
          >
            <option value="">Chọn cụm rạp...</option>
            {cinemas.map((cinema) => (
              <option key={cinema.id} value={cinema.id}>
                {cinema.name}
              </option>
            ))}
          </select>
        </FormField>
      ) : null}

      <FormField id="showtime-auditorium" label="Phòng chiếu" required error={errors.auditoriumId}>
        <select
          id="showtime-auditorium"
          value={auditoriumId}
          aria-invalid={Boolean(errors.auditoriumId)}
          aria-describedby={errors.auditoriumId ? 'showtime-auditorium-error' : undefined}
          onChange={(event) => setAuditoriumId(event.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">Chọn phòng chiếu...</option>
          {filteredAuditoriums.map((aud) => (
            <option key={aud.id} value={aud.id}>
              {aud.name} ({aud.format})
            </option>
          ))}
        </select>
      </FormField>

      <FormField id="showtime-movie" label="Phim chiếu" required error={errors.movieId}>
        <select
          id="showtime-movie"
          value={movieId}
          aria-invalid={Boolean(errors.movieId)}
          aria-describedby={errors.movieId ? 'showtime-movie-error' : undefined}
          onChange={(event) => setMovieId(event.target.value)}
          className={SELECT_CLASS}
        >
          <option value="">Chọn phim...</option>
          {availableMovies.map((movie) => (
            <option key={movie.id} value={movie.id}>
              {movie.title} ({movie.durationMinutes} phút)
            </option>
          ))}
        </select>
      </FormField>

      <FormField
        id="showtime-starts-at"
        label="Giờ bắt đầu"
        required
        error={errors.startsAt}
        hint="Suất mới tạo ở trạng thái Nháp; hệ thống tự cộng thời lượng phim và 15 phút dọn phòng."
      >
        <Input
          id="showtime-starts-at"
          type="datetime-local"
          min={minDateTimeLocal}
          aria-invalid={Boolean(errors.startsAt)}
          aria-describedby={errors.startsAt ? 'showtime-starts-at-error' : 'showtime-starts-at-hint'}
          value={startsAtLocal}
          onChange={(event) => setStartsAtLocal(event.target.value)}
        />
      </FormField>

      {estimatedEndsAtIso ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-secondary/40 px-3 py-2 text-xs text-muted-foreground">
          <Clock className="size-4 shrink-0 text-primary" aria-hidden="true" />
          <span>
            Dự kiến kết thúc (gồm {DEFAULT_CLEANING_MINUTES} phút dọn phòng):{' '}
            <strong className="font-mono text-foreground">{formatDateTime(estimatedEndsAtIso)}</strong>
          </span>
        </div>
      ) : null}

      <DialogFooter className="gap-2 pt-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={isPending}>
          Đóng
        </Button>
        <Button type="submit" disabled={isPending}>
          {isPending ? 'Đang lưu...' : isEditing ? 'Lưu thay đổi' : 'Tạo suất chiếu'}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function ShowtimeFormDialog({
  open,
  onOpenChange,
  showtime,
  cinemas,
  auditoriums,
  movies,
  lockedCinemaId,
  isPending,
  onSubmit,
}) {
  const isEditing = Boolean(showtime);

  const availableMovies = useMemo(
    () => movies.filter((item) => item.status !== 'ended' || item.id === showtime?.movieId),
    [movies, showtime?.movieId],
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{isEditing ? 'Chỉnh sửa suất chiếu nháp' : 'Tạo suất chiếu mới'}</DialogTitle>
          <DialogDescription>Nhập thời gian theo giờ Việt Nam để lập lịch suất chiếu mới.</DialogDescription>
        </DialogHeader>

        {open ? (
          <ShowtimeFormBody
            key={`${showtime?.id ?? 'new'}-${lockedCinemaId || 'all'}`}
            showtime={showtime}
            cinemas={cinemas}
            auditoriums={auditoriums}
            availableMovies={availableMovies}
            lockedCinemaId={lockedCinemaId}
            isPending={isPending}
            onClose={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
