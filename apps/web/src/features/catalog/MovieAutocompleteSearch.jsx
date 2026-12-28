import { useEffect, useId, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { Film, Loader2, MapPin, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMovieAutocompleteQuery, usePublicCinemasQuery } from '@/features/catalog/catalog-api';
import { PATHS } from '@/routes/paths';
import { cn } from '@/lib/utils';

function normalizeSearchText(value) {
  return String(value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd');
}

const STATUS_LABELS = {
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
  ended: 'Ngừng chiếu',
};

export function MovieAutocompleteSearch({
  initialValue = '',
  placeholder = 'Tìm phim, rạp...',
  debounceMs = 250,
  onSelectMovie,
  onSubmitQuery,
  className,
}) {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const containerRef = useRef(null);
  const navigate = useNavigate();

  const [prevInitialValue, setPrevInitialValue] = useState(initialValue);
  const [inputValue, setInputValue] = useState(initialValue);
  const [debouncedQuery, setDebouncedQuery] = useState(initialValue.trim());
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [failedPosterUrls, setFailedPosterUrls] = useState(() => new Set());

  if (initialValue !== prevInitialValue) {
    setPrevInitialValue(initialValue);
    setInputValue(initialValue);
    setDebouncedQuery(initialValue.trim());
  }

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQuery(inputValue.trim());
    }, debounceMs);
    return () => clearTimeout(timer);
  }, [inputValue, debounceMs]);

  useEffect(() => {
    function handleOutsideClick(event) {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
        setActiveIndex(-1);
      }
    }
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const autocompleteQuery = useMovieAutocompleteQuery(debouncedQuery);
  const cinemasQuery = usePublicCinemasQuery();
  const suggestions = autocompleteQuery.data?.data ?? [];
  const matchingCinemas = (() => {
    const q = normalizeSearchText(debouncedQuery);
    if (!q) return [];
    return (cinemasQuery.data?.data ?? [])
      .filter(
        (c) =>
          normalizeSearchText(c.name).includes(q) ||
          normalizeSearchText(c.address).includes(q) ||
          normalizeSearchText(c.city).includes(q),
      )
      .slice(0, 4);
  })();
  const hasAnyResults = suggestions.length > 0 || matchingCinemas.length > 0;
  const combinedItems = [
    ...suggestions.map((movie) => ({ type: 'movie', item: movie })),
    ...matchingCinemas.map((cinema) => ({ type: 'cinema', item: cinema })),
  ];
  const showDropdown = isOpen && debouncedQuery.length >= 1;

  useEffect(() => {
    if (!showDropdown || activeIndex < 0) return;
    const activeEl = document.getElementById(`${listboxId}-option-${activeIndex}`);
    if (typeof activeEl?.scrollIntoView === 'function') {
      activeEl.scrollIntoView({ block: 'nearest' });
    }
  }, [showDropdown, activeIndex, listboxId]);

  function handleSelectCinema(cinema) {
    setInputValue(cinema.name);
    setIsOpen(false);
    setActiveIndex(-1);
    navigate(`${PATHS.showtimes}?cinemaId=${encodeURIComponent(cinema.id)}`);
  }

  const liveAnnouncement = !showDropdown
    ? ''
    : autocompleteQuery.isFetching && !hasAnyResults
      ? 'Đang tìm gợi ý phim và cụm rạp'
      : autocompleteQuery.isError && matchingCinemas.length === 0
        ? 'Đã xảy ra lỗi khi tải gợi ý.'
        : !hasAnyResults
          ? `Không có gợi ý khớp với ${debouncedQuery}`
          : `Có ${suggestions.length} gợi ý phim và ${matchingCinemas.length} cụm rạp`;

  function handleSelect(movie) {
    setInputValue(movie.title);
    setIsOpen(false);
    setActiveIndex(-1);
    if (typeof onSelectMovie === 'function') {
      onSelectMovie(movie);
    }
  }

  function handleFormSubmit(event) {
    event.preventDefault();
    if (showDropdown && activeIndex >= 0 && combinedItems[activeIndex]) {
      const selected = combinedItems[activeIndex];
      if (selected.type === 'cinema') {
        handleSelectCinema(selected.item);
      } else {
        handleSelect(selected.item);
      }
      return;
    }
    setIsOpen(false);
    setActiveIndex(-1);
    if (typeof onSubmitQuery === 'function') {
      onSubmitQuery(inputValue.trim());
    }
  }

  function handleKeyDown(event) {
    if (!showDropdown || combinedItems.length === 0) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % combinedItems.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? combinedItems.length - 1 : prev - 1));
    } else if (event.key === 'Escape') {
      setIsOpen(false);
      setActiveIndex(-1);
    }
  }

  function handleClear() {
    setInputValue('');
    setDebouncedQuery('');
    setIsOpen(false);
    setActiveIndex(-1);
    if (typeof onSubmitQuery === 'function') {
      onSubmitQuery('');
    }
  }

  return (
    <div ref={containerRef} className={cn('relative w-full', className)}>
      <form onSubmit={handleFormSubmit} role="search" className="flex items-center gap-2">
        <div className="relative flex-1">
          <label htmlFor={inputId} className="sr-only">
            Tìm kiếm phim theo tên
          </label>
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            id={inputId}
            type="text"
            enterKeyHint="search"
            autoComplete="off"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded={showDropdown}
            aria-controls={showDropdown ? listboxId : undefined}
            aria-activedescendant={showDropdown && activeIndex >= 0 ? `${listboxId}-option-${activeIndex}` : undefined}
            value={inputValue}
            placeholder={placeholder}
            onFocus={() => setIsOpen(true)}
            onChange={(event) => {
              setInputValue(event.target.value);
              setIsOpen(true);
              setActiveIndex(-1);
            }}
            onKeyDown={handleKeyDown}
            className="h-11 pr-9 pl-9"
          />
          {inputValue ? (
            <button
              type="button"
              onClick={handleClear}
              aria-label="Xóa từ khóa tìm kiếm"
              className="absolute top-1/2 right-2.5 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <Button type="submit" className="h-11 shrink-0 px-3 sm:px-4">
          Tìm kiếm
        </Button>
      </form>

      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {showDropdown ? (
        <div className="absolute right-0 left-0 z-30 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-lg">
          {autocompleteQuery.isFetching && suggestions.length === 0 ? (
            <div className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
              <span>Đang tìm gợi ý phim...</span>
            </div>
          ) : autocompleteQuery.isError ? (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              Không thể tải gợi ý lúc này. Nhấn Enter để tìm kiếm trực tiếp.
            </div>
          ) : null}

          {!autocompleteQuery.isFetching && !autocompleteQuery.isError && !hasAnyResults ? (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              Không có gợi ý khớp với &ldquo;{debouncedQuery}&rdquo;. Nhấn Enter để tìm trong toàn bộ danh mục.
            </div>
          ) : null}

          {hasAnyResults ? (
            <ul
              id={listboxId}
              role="listbox"
              aria-label="Gợi ý phim và cụm rạp"
              className="max-h-80 divide-y divide-border/60 overflow-y-auto py-1"
            >
              {suggestions.map((movie, index) => {
                const isActive = index === activeIndex;
                return (
                  <li
                    key={movie.id}
                    id={`${listboxId}-option-${index}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(index)}
                    onClick={() => handleSelect(movie)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors',
                      isActive ? 'bg-secondary text-foreground' : 'hover:bg-secondary/60',
                    )}
                  >
                    {movie.posterUrl && !failedPosterUrls.has(movie.posterUrl) ? (
                      <img
                        src={movie.posterUrl}
                        alt=""
                        width={36}
                        height={54}
                        loading="lazy"
                        decoding="async"
                        onError={() =>
                          setFailedPosterUrls((prev) => {
                            const next = new Set(prev);
                            next.add(movie.posterUrl);
                            return next;
                          })
                        }
                        className="aspect-[2/3] w-9 shrink-0 rounded-md border border-border/60 object-cover shadow-2xs"
                      />
                    ) : (
                      <span className="inline-flex aspect-[2/3] w-9 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <Film className="size-4" aria-hidden="true" />
                      </span>
                    )}
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{movie.title}</p>
                      <p className="text-xs text-muted-foreground">
                        {STATUS_LABELS[movie.status] ?? movie.status}
                        {typeof movie.durationMinutes === 'number' ? ` · ${movie.durationMinutes} phút` : ''}
                      </p>
                    </div>
                    {movie.ageRating ? (
                      <Badge variant="outline" className="shrink-0 text-[11px]">
                        {movie.ageRating}
                      </Badge>
                    ) : null}
                  </li>
                );
              })}

              {matchingCinemas.length > 0 ? (
                <li
                  role="presentation"
                  className="px-3.5 py-1.5 text-[11px] font-bold tracking-wider text-muted-foreground uppercase"
                >
                  Cụm rạp
                </li>
              ) : null}
              {matchingCinemas.map((cinema, cinemaIdx) => {
                const optionIndex = suggestions.length + cinemaIdx;
                const isActive = optionIndex === activeIndex;
                return (
                  <li
                    key={cinema.id}
                    id={`${listboxId}-option-${optionIndex}`}
                    role="option"
                    aria-selected={isActive}
                    onMouseDown={(event) => event.preventDefault()}
                    onMouseEnter={() => setActiveIndex(optionIndex)}
                    onClick={() => handleSelectCinema(cinema)}
                    className={cn(
                      'flex w-full cursor-pointer items-center gap-3 px-3.5 py-2.5 text-left transition-colors',
                      isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-secondary/60',
                    )}
                  >
                    <span className="inline-flex size-9 shrink-0 items-center justify-center rounded-md bg-warning/15 text-warning">
                      <MapPin className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-foreground">{cinema.name}</p>
                      <p className="truncate text-xs text-muted-foreground">
                        {cinema.address || cinema.city || 'Hệ thống rạp CineVN'}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
