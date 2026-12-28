import { useMemo, useState } from 'react';
import { Clock, Film, Pencil, Plus, Trash2 } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  ConfirmDialog,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import {
  useAdminGenresQuery,
  useAdminMoviesQuery,
  useAdminShowtimeFormatsQuery,
  useCreateGenreMutation,
  useCreateMovieMutation,
  useDeleteGenreMutation,
  useDeleteMovieMutation,
  useUpdateGenreMutation,
  useUpdateMovieMutation,
} from '@/features/admin-catalog/api';
import { GenreFormDialog } from '@/features/admin-catalog/GenreFormDialog';
import { MovieFormDialog } from '@/features/admin-catalog/MovieFormDialog';
import { formatDate } from '@/lib/intl';
import { cn } from '@/lib/utils';

const MOVIE_SORTABLE_COLUMNS = ['title', 'durationMinutes', 'releaseDate', 'createdAt'];
const MOVIE_PAGE_SIZE_OPTIONS = [5, 10, 20];
const FORMAT_ORDER = ['2D', '3D', 'IMAX'];

const MOVIE_FILTER_DEFINITIONS = {
  genreSlug: { defaultValue: '' },
  format: { defaultValue: '', allowedValues: ['2D', '3D', 'IMAX'] },
  status: { defaultValue: '', allowedValues: ['now_showing', 'coming_soon', 'ended'] },
};

const MOVIE_STATUS_META = {
  now_showing: { label: 'Đang chiếu', variant: 'success' },
  coming_soon: { label: 'Sắp chiếu', variant: 'warning' },
  ended: { label: 'Ngừng chiếu', variant: 'secondary' },
};

const THUMB_GRADIENTS = [
  'from-indigo-900/90 via-blue-950 to-slate-950',
  'from-rose-900/90 via-fuchsia-950 to-slate-950',
  'from-amber-900/90 via-orange-950 to-slate-950',
  'from-emerald-900/90 via-teal-950 to-slate-950',
];

function MovieThumb({ posterUrl, title, index }) {
  const [imgFailed, setImgFailed] = useState(false);
  const showImage = Boolean(posterUrl) && !imgFailed;

  return (
    <div
      className={cn(
        'relative aspect-[2/3] w-9 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-gradient-to-br',
        THUMB_GRADIENTS[index % THUMB_GRADIENTS.length],
      )}
    >
      {showImage ? (
        <img
          src={posterUrl}
          alt={`Poster phim ${title}`}
          width={36}
          height={54}
          loading="lazy"
          decoding="async"
          onError={() => setImgFailed(true)}
          className="size-full object-cover"
        />
      ) : (
        <div className="flex size-full items-center justify-center">
          <Film className="size-4 text-white/50" aria-hidden="true" />
        </div>
      )}
    </div>
  );
}

export function AdminMoviesPage() {
  const toast = useToast();

  const movieTableState = useDataTableUrlState({
    defaultPageSize: 5,
    pageSizeOptions: MOVIE_PAGE_SIZE_OPTIONS,
    sortableColumns: MOVIE_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: 'desc' },
    filterDefinitions: MOVIE_FILTER_DEFINITIONS,
  });

  const selectedFormat = movieTableState.state.filters.format ?? '';
  const moviesQueryParams = useMemo(() => {
    if (!selectedFormat) {
      return movieTableState.queryParams;
    }
    return { ...movieTableState.queryParams, page: 1, pageSize: 100 };
  }, [movieTableState.queryParams, selectedFormat]);

  const moviesQuery = useAdminMoviesQuery(moviesQueryParams);
  const genresQuery = useAdminGenresQuery({ page: 1, pageSize: 100 });
  const showtimesQuery = useAdminShowtimeFormatsQuery();

  const movies = useMemo(() => moviesQuery.data?.data ?? [], [moviesQuery.data]);
  const moviesMeta = moviesQuery.data?.meta;
  const genres = useMemo(() => genresQuery.data?.data ?? [], [genresQuery.data]);

  const formatsByMovieId = useMemo(() => {
    const map = new Map();
    const list = showtimesQuery.data?.data ?? [];
    for (const st of list) {
      if (!st.movieId || !st.format) {
        continue;
      }
      if (!map.has(st.movieId)) {
        map.set(st.movieId, new Set());
      }
      map.get(st.movieId).add(st.format);
    }
    const result = new Map();
    for (const [movieId, set] of map.entries()) {
      const sorted = [...set].sort((a, b) => FORMAT_ORDER.indexOf(a) - FORMAT_ORDER.indexOf(b));
      result.set(movieId, sorted);
    }
    return result;
  }, [showtimesQuery.data]);

  const genreOptions = useMemo(
    () => [{ value: '', label: 'Tất cả thể loại' }, ...genres.map((g) => ({ value: g.slug, label: g.name }))],
    [genres],
  );

  const formatFilteredMovies = useMemo(() => {
    if (!selectedFormat) {
      return movies;
    }
    return movies.filter((movie) => (formatsByMovieId.get(movie.id) ?? []).includes(selectedFormat));
  }, [movies, selectedFormat, formatsByMovieId]);

  const displayedMovies = useMemo(() => {
    if (!selectedFormat) {
      return movies;
    }
    const start = (movieTableState.state.page - 1) * movieTableState.state.pageSize;
    return formatFilteredMovies.slice(start, start + movieTableState.state.pageSize);
  }, [selectedFormat, movies, formatFilteredMovies, movieTableState.state.page, movieTableState.state.pageSize]);

  const [movieDialogOpen, setMovieDialogOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState(null);
  const [deletingMovie, setDeletingMovie] = useState(null);

  const [genresManagerOpen, setGenresManagerOpen] = useState(false);
  const [genreDialogOpen, setGenreDialogOpen] = useState(false);
  const [editingGenre, setEditingGenre] = useState(null);
  const [deletingGenre, setDeletingGenre] = useState(null);

  const createMovieMutation = useCreateMovieMutation();
  const updateMovieMutation = useUpdateMovieMutation();
  const deleteMovieMutation = useDeleteMovieMutation();

  const createGenreMutation = useCreateGenreMutation();
  const updateGenreMutation = useUpdateGenreMutation();
  const deleteGenreMutation = useDeleteGenreMutation();

  async function handleMovieSubmit(values) {
    try {
      if (editingMovie) {
        await updateMovieMutation.mutateAsync({ id: editingMovie.id, payload: values });
        toast.success('Đã cập nhật phim', values.title);
      } else {
        await createMovieMutation.mutateAsync(values);
        toast.success('Đã thêm phim mới', values.title);
      }
      setMovieDialogOpen(false);
      setEditingMovie(null);
    } catch (err) {
      toast.error(editingMovie ? 'Cập nhật phim thất bại' : 'Thêm phim thất bại', err?.message);
    }
  }

  async function handleConfirmDeleteMovie() {
    if (!deletingMovie) {
      return;
    }
    try {
      await deleteMovieMutation.mutateAsync(deletingMovie.id);
      toast.success('Đã xóa phim', deletingMovie.title);
      setDeletingMovie(null);
    } catch (err) {
      toast.error('Xóa phim thất bại', err?.message);
    }
  }

  async function handleGenreSubmit(values) {
    try {
      if (editingGenre) {
        await updateGenreMutation.mutateAsync({ id: editingGenre.id, payload: values });
        toast.success('Đã cập nhật thể loại', values.name);
      } else {
        await createGenreMutation.mutateAsync(values);
        toast.success('Đã thêm thể loại mới', values.name);
      }
      setGenreDialogOpen(false);
      setEditingGenre(null);
    } catch (err) {
      toast.error(editingGenre ? 'Cập nhật thể loại thất bại' : 'Thêm thể loại thất bại', err?.message);
    }
  }

  async function handleConfirmDeleteGenre() {
    if (!deletingGenre) {
      return;
    }
    try {
      await deleteGenreMutation.mutateAsync(deletingGenre.id);
      toast.success('Đã xóa thể loại', deletingGenre.name);
      setDeletingGenre(null);
    } catch (err) {
      toast.error('Xóa thể loại thất bại', err?.message);
    }
  }

  const movieColumns = useMemo(
    () => [
      {
        key: 'title',
        header: 'Phim',
        sortable: true,
        render: (row, rowIndex) => (
          <div className="flex items-center gap-3">
            <MovieThumb posterUrl={row.posterUrl} title={row.title} index={rowIndex} />
            <div className="min-w-0">
              <p className="truncate font-bold tracking-tight text-foreground uppercase">{row.title}</p>
              <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                <Badge variant="default" className="rounded-md bg-rose-600 px-1.5 py-0 text-[11px] whitespace-nowrap">
                  {row.ageRating}
                </Badge>
                {row.releaseDate ? <span>{formatDate(`${row.releaseDate}T00:00:00+07:00`)}</span> : null}
              </div>
            </div>
          </div>
        ),
      },
      {
        key: 'genres',
        header: 'Thể loại',
        render: (row) => {
          const genres = Array.isArray(row.genres) ? row.genres : [];
          if (genres.length === 0) {
            return <span className="text-xs text-muted-foreground">Chưa phân loại</span>;
          }
          return (
            <div className="flex max-w-[190px] flex-wrap items-center gap-1.5">
              {genres.map((g) => (
                <Badge key={g.id} variant="secondary" className="whitespace-nowrap">
                  {g.name}
                </Badge>
              ))}
            </div>
          );
        },
      },
      {
        key: 'durationMinutes',
        header: 'Thời lượng',
        sortable: true,
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground tabular-nums">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            {row.durationMinutes} phút
          </span>
        ),
      },
      {
        key: 'formats',
        header: 'Định dạng',
        render: (row) => {
          const formats = formatsByMovieId.get(row.id) ?? [];
          if (formats.length === 0) {
            return <span className="text-xs text-muted-foreground">-</span>;
          }
          return (
            <div className="flex flex-wrap gap-1.5">
              {formats.map((fmt) => (
                <Badge key={fmt} variant="outline" className="font-mono text-[11px] whitespace-nowrap">
                  {fmt}
                </Badge>
              ))}
            </div>
          );
        },
      },
      {
        key: 'status',
        header: 'Trạng thái',
        render: (row) => {
          const meta = MOVIE_STATUS_META[row.status] ?? { label: row.status, variant: 'secondary' };
          return (
            <Badge variant={meta.variant} className="shrink-0 whitespace-nowrap">
              {meta.label}
            </Badge>
          );
        },
      },
      {
        key: 'actions',
        header: 'Thao tác',
        align: 'right',
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <div className="inline-flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Chỉnh sửa phim ${row.title}`}
              onClick={() => {
                setEditingMovie(row);
                setMovieDialogOpen(true);
              }}
            >
              <Pencil className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Xóa phim ${row.title}`}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setDeletingMovie(row)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [formatsByMovieId],
  );

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">Quản lý Phim & Thể loại</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Thêm, cập nhật poster cố định tỉ lệ 2:3, thời lượng, định dạng chiếu và trạng thái phát hành.
          </p>
        </div>

        <Button
          type="button"
          className="w-full shrink-0 sm:w-auto"
          onClick={() => {
            setEditingMovie(null);
            setMovieDialogOpen(true);
          }}
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Thêm phim mới</span>
        </Button>
      </header>

      <DataTable
        caption="Bảng danh mục phim"
        compactCardLayout="grid"
        columns={movieColumns}
        data={displayedMovies}
        rowKey="id"
        isLoading={moviesQuery.isLoading}
        isFetching={moviesQuery.isFetching}
        error={moviesQuery.error}
        onRetry={() => moviesQuery.refetch()}
        sort={movieTableState.state.sort}
        sortableColumns={MOVIE_SORTABLE_COLUMNS}
        onSortChange={movieTableState.setSort}
        hasActiveFilters={movieTableState.hasActiveFilters}
        onResetFilters={movieTableState.resetFilters}
        search={{
          value: movieTableState.state.search,
          onChange: movieTableState.setSearch,
          placeholder: 'Tìm theo tên phim, thể loại...',
          ariaLabel: 'Tìm kiếm phim',
        }}
        filters={[
          {
            key: 'genreSlug',
            label: 'Thể loại',
            value: movieTableState.state.filters.genreSlug ?? '',
            onChange: (value) => movieTableState.setFilter('genreSlug', value),
            options: genreOptions,
          },
          {
            key: 'format',
            label: 'Định dạng',
            value: selectedFormat,
            onChange: (value) => movieTableState.setFilter('format', value),
            options: [
              { value: '', label: 'Tất cả định dạng' },
              { value: '2D', label: '2D' },
              { value: '3D', label: '3D' },
              { value: 'IMAX', label: 'IMAX' },
            ],
          },
          {
            key: 'status',
            label: 'Trạng thái',
            value: movieTableState.state.filters.status ?? '',
            onChange: (value) => movieTableState.setFilter('status', value),
            options: [
              { value: '', label: 'Tất cả trạng thái' },
              { value: 'now_showing', label: 'Đang chiếu' },
              { value: 'coming_soon', label: 'Sắp chiếu' },
              { value: 'ended', label: 'Ngừng chiếu' },
            ],
          },
        ]}
        pagination={
          moviesMeta
            ? {
                page: selectedFormat ? movieTableState.state.page : moviesMeta.page,
                pageSize: selectedFormat ? movieTableState.state.pageSize : moviesMeta.pageSize,
                pageSizeOptions: MOVIE_PAGE_SIZE_OPTIONS,
                totalItems: selectedFormat ? formatFilteredMovies.length : moviesMeta.total,
                onPageChange: movieTableState.setPage,
                onPageSizeChange: movieTableState.setPageSize,
              }
            : undefined
        }
        emptyState={{
          title: 'Chưa có phim nào',
          description: 'Bấm "Thêm phim mới" để khởi tạo danh mục phim.',
        }}
      />

      {/* Hộp thoại quản lý danh sách Thể loại */}
      <Dialog open={genresManagerOpen} onOpenChange={setGenresManagerOpen}>
        <DialogContent className="max-w-lg" closeLabel="Đóng quản lý thể loại">
          <DialogHeader>
            <DialogTitle>Quản lý thể loại phim</DialogTitle>
            <DialogDescription>Thêm, sửa hoặc xóa các thể loại dùng để phân loại danh mục phim.</DialogDescription>
          </DialogHeader>

          <div className="flex justify-end">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setEditingGenre(null);
                setGenreDialogOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm thể loại mới
            </Button>
          </div>

          <div className="max-h-80 divide-y divide-border overflow-y-auto rounded-lg border border-border">
            {genres.length === 0 ? (
              <p className="p-4 text-center text-sm text-muted-foreground">Chưa có thể loại nào.</p>
            ) : (
              genres.map((genre) => (
                <div key={genre.id} className="flex items-center justify-between gap-2 px-3.5 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{genre.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{genre.slug}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Chỉnh sửa thể loại ${genre.name}`}
                      onClick={() => {
                        setEditingGenre(genre);
                        setGenreDialogOpen(true);
                      }}
                    >
                      <Pencil className="size-4" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Xóa thể loại ${genre.name}`}
                      className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                      onClick={() => setDeletingGenre(genre)}
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              ))
            )}
          </div>
        </DialogContent>
      </Dialog>

      <MovieFormDialog
        open={movieDialogOpen}
        onOpenChange={(open) => {
          setMovieDialogOpen(open);
          if (!open) setEditingMovie(null);
        }}
        movie={editingMovie}
        genres={genres}
        onManageGenres={() => setGenresManagerOpen(true)}
        isPending={createMovieMutation.isPending || updateMovieMutation.isPending}
        onSubmit={handleMovieSubmit}
      />

      <ConfirmDialog
        open={Boolean(deletingMovie)}
        onOpenChange={(open) => {
          if (!open) setDeletingMovie(null);
        }}
        title="Xác nhận xóa phim"
        description={
          deletingMovie ? `Bạn có chắc muốn xóa phim "${deletingMovie.title}"? Thao tác này không thể hoàn tác.` : ''
        }
        confirmLabel="Xóa phim"
        isPending={deleteMovieMutation.isPending}
        onConfirm={handleConfirmDeleteMovie}
      />

      <GenreFormDialog
        open={genreDialogOpen}
        onOpenChange={(open) => {
          setGenreDialogOpen(open);
          if (!open) setEditingGenre(null);
        }}
        genre={editingGenre}
        isPending={createGenreMutation.isPending || updateGenreMutation.isPending}
        onSubmit={handleGenreSubmit}
      />

      <ConfirmDialog
        open={Boolean(deletingGenre)}
        onOpenChange={(open) => {
          if (!open) setDeletingGenre(null);
        }}
        title="Xác nhận xóa thể loại"
        description={
          deletingGenre ? `Bạn có chắc muốn xóa thể loại "${deletingGenre.name}"? Thao tác này không thể hoàn tác.` : ''
        }
        confirmLabel="Xóa thể loại"
        isPending={deleteGenreMutation.isPending}
        onConfirm={handleConfirmDeleteGenre}
      />
    </div>
  );
}
