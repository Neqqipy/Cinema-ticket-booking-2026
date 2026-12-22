import { useMemo, useState } from 'react';
import { Clock, Film, Pencil, Plus, Tags, Trash2 } from 'lucide-react';
import { DataTable, useDataTableUrlState } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/dialog';
import { useToast } from '@/components/ui/toast-context';
import {
  useAdminGenresQuery,
  useAdminMoviesQuery,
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

const MOVIE_FILTER_DEFINITIONS = {
  genre: { defaultValue: '' },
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
        'relative aspect-[2/3] w-10 shrink-0 overflow-hidden rounded-lg border border-border/60 bg-gradient-to-br',
        THUMB_GRADIENTS[index % THUMB_GRADIENTS.length],
      )}
    >
      {showImage ? (
        <img
          src={posterUrl}
          alt={`Poster phim ${title}`}
          width={40}
          height={60}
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
  const [activeTab, setActiveTab] = useState('movies');

  const movieTableState = useDataTableUrlState({
    defaultPageSize: 10,
    sortableColumns: MOVIE_SORTABLE_COLUMNS,
    defaultSort: { key: 'createdAt', direction: 'desc' },
    filterDefinitions: MOVIE_FILTER_DEFINITIONS,
  });

  const moviesQuery = useAdminMoviesQuery(movieTableState.queryParams);
  const genresQuery = useAdminGenresQuery({ page: 1, pageSize: 100 });

  const movies = useMemo(() => moviesQuery.data?.data ?? [], [moviesQuery.data]);
  const moviesMeta = moviesQuery.data?.meta;
  const genres = useMemo(() => genresQuery.data?.data ?? [], [genresQuery.data]);

  const [movieDialogOpen, setMovieDialogOpen] = useState(false);
  const [editingMovie, setEditingMovie] = useState(null);
  const [deletingMovie, setDeletingMovie] = useState(null);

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

  const genreOptions = useMemo(
    () => [{ value: '', label: 'Tất cả thể loại' }, ...genres.map((g) => ({ value: g.slug, label: g.name }))],
    [genres],
  );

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
              <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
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
        render: (row) => (
          <div className="flex flex-wrap gap-1.5">
            {Array.isArray(row.genres) && row.genres.length > 0 ? (
              row.genres.map((g) => (
                <Badge key={g.id} variant="secondary" className="whitespace-nowrap">
                  {g.name}
                </Badge>
              ))
            ) : (
              <span className="text-xs text-muted-foreground">Chưa phân loại</span>
            )}
          </div>
        ),
      },
      {
        key: 'durationMinutes',
        header: 'Thời lượng',
        sortable: true,
        cellClassName: 'whitespace-nowrap',
        render: (row) => (
          <span className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
            <Clock className="size-3.5 shrink-0" aria-hidden="true" />
            {row.durationMinutes} phút
          </span>
        ),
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
    [],
  );

  const genreColumns = useMemo(
    () => [
      {
        key: 'name',
        header: 'Tên thể loại',
        render: (row) => <span className="font-semibold text-foreground">{row.name}</span>,
      },
      {
        key: 'slug',
        header: 'Slug',
        render: (row) => <span className="font-mono text-xs text-muted-foreground">{row.slug}</span>,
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
              aria-label={`Chỉnh sửa thể loại ${row.name}`}
              onClick={() => {
                setEditingGenre(row);
                setGenreDialogOpen(true);
              }}
            >
              <Pencil className="size-4" aria-hidden="true" />
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Xóa thể loại ${row.name}`}
              className="text-destructive hover:bg-destructive/10 hover:text-destructive"
              onClick={() => setDeletingGenre(row)}
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </Button>
          </div>
        ),
      },
    ],
    [],
  );

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-black tracking-tight text-foreground sm:text-3xl">Quản lý Phim & Thể loại</h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Thêm, cập nhật poster cố định tỉ lệ 2:3, thời lượng, thể loại và trạng thái phát hành.
            </p>
          </div>
          {activeTab === 'movies' ? (
            <Button
              type="button"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => {
                setEditingMovie(null);
                setMovieDialogOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm phim mới
            </Button>
          ) : (
            <Button
              type="button"
              className="w-full shrink-0 sm:w-auto"
              onClick={() => {
                setEditingGenre(null);
                setGenreDialogOpen(true);
              }}
            >
              <Plus className="size-4" aria-hidden="true" />
              Thêm thể loại mới
            </Button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Phân mục phim và thể loại"
          className="inline-flex self-start rounded-xl border border-border bg-secondary/40 p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'movies'}
            onClick={() => setActiveTab('movies')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
              activeTab === 'movies'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Film className="size-4" aria-hidden="true" />
            <span>Danh mục phim</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'genres'}
            onClick={() => setActiveTab('genres')}
            className={cn(
              'inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-sm font-semibold transition-colors cursor-pointer',
              activeTab === 'genres'
                ? 'bg-card text-foreground shadow-xs'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            <Tags className="size-4" aria-hidden="true" />
            <span>Thể loại ({genres.length})</span>
          </button>
        </div>
      </header>

      {activeTab === 'movies' ? (
        <DataTable
          caption="Bảng danh mục phim"
          columns={movieColumns}
          data={movies}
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
            placeholder: 'Tìm theo tên phim, đạo diễn...',
            ariaLabel: 'Tìm kiếm phim',
          }}
          filters={[
            {
              key: 'genre',
              label: 'Thể loại',
              value: movieTableState.state.filters.genre ?? '',
              onChange: (value) => movieTableState.setFilter('genre', value),
              options: genreOptions,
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
                  page: moviesMeta.page,
                  pageSize: moviesMeta.pageSize,
                  totalItems: moviesMeta.total,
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
      ) : (
        <DataTable
          caption="Bảng danh sách thể loại phim"
          columns={genreColumns}
          data={genres}
          rowKey="id"
          isLoading={genresQuery.isLoading}
          isFetching={genresQuery.isFetching}
          error={genresQuery.error}
          onRetry={() => genresQuery.refetch()}
          emptyState={{
            title: 'Chưa có thể loại nào',
            description: 'Bấm "Thêm thể loại mới" để tạo thể loại phim.',
          }}
        />
      )}

      <MovieFormDialog
        open={movieDialogOpen}
        onOpenChange={(open) => {
          setMovieDialogOpen(open);
          if (!open) setEditingMovie(null);
        }}
        movie={editingMovie}
        genres={genres}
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
