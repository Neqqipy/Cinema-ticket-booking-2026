import { useEffect, useId, useRef, useState } from 'react';
import { Film, Loader2, Search, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useMovieAutocompleteQuery } from '@/features/catalog/catalog-api';
import { cn } from '@/lib/utils';

const STATUS_LABELS = {
  now_showing: 'Đang chiếu',
  coming_soon: 'Sắp chiếu',
  ended: 'Ngừng chiếu',
};

export function MovieAutocompleteSearch({
  initialValue = '',
  placeholder = 'Tìm tên phim đang chiếu hoặc sắp chiếu...',
  debounceMs = 250,
  onSelectMovie,
  onSubmitQuery,
  className,
}) {
  const inputId = useId();
  const listboxId = `${inputId}-listbox`;
  const containerRef = useRef(null);

  const [inputValue, setInputValue] = useState(initialValue);
  const [debouncedQuery, setDebouncedQuery] = useState(initialValue.trim());
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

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
  const suggestions = autocompleteQuery.data?.data ?? [];
  const showDropdown = isOpen && debouncedQuery.length >= 1;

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
    if (showDropdown && activeIndex >= 0 && suggestions[activeIndex]) {
      handleSelect(suggestions[activeIndex]);
      return;
    }
    setIsOpen(false);
    setActiveIndex(-1);
    if (typeof onSubmitQuery === 'function') {
      onSubmitQuery(inputValue.trim());
    }
  }

  function handleKeyDown(event) {
    if (!showDropdown || suggestions.length === 0) {
      if (event.key === 'Escape') {
        setIsOpen(false);
      }
      return;
    }

    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % suggestions.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? suggestions.length - 1 : prev - 1));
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
            type="search"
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
              className="absolute top-1/2 right-2.5 inline-flex size-6 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-secondary hover:text-foreground cursor-pointer"
            >
              <X className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
        <Button type="submit" className="h-11 shrink-0 px-4">
          Tìm kiếm
        </Button>
      </form>

      {showDropdown ? (
        <div
          id={listboxId}
          role="listbox"
          aria-label="Gợi ý phim"
          className="absolute right-0 left-0 z-40 mt-1.5 overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        >
          {autocompleteQuery.isFetching && suggestions.length === 0 ? (
            <div className="flex items-center gap-2 px-4 py-3 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin text-primary" aria-hidden="true" />
              <span>Đang tìm gợi ý phim...</span>
            </div>
          ) : autocompleteQuery.isError ? (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              Không thể tải gợi ý lúc này. Nhấn Enter để tìm kiếm trực tiếp.
            </div>
          ) : suggestions.length === 0 ? (
            <div className="px-4 py-3 text-xs text-muted-foreground">
              Không có gợi ý khớp với &ldquo;{debouncedQuery}&rdquo;. Nhấn Enter để tìm trong toàn bộ danh mục.
            </div>
          ) : (
            <ul className="divide-y divide-border/60 py-1">
              {suggestions.map((movie, index) => {
                const isActive = index === activeIndex;
                return (
                  <li key={movie.id} id={`${listboxId}-option-${index}`} role="option" aria-selected={isActive}>
                    <button
                      type="button"
                      onMouseEnter={() => setActiveIndex(index)}
                      onClick={() => handleSelect(movie)}
                      className={cn(
                        'flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-colors cursor-pointer',
                        isActive ? 'bg-secondary text-foreground' : 'hover:bg-secondary/60',
                      )}
                    >
                      <span className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/10 text-primary">
                        <Film className="size-4" aria-hidden="true" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-semibold text-foreground">{movie.title}</p>
                        <p className="text-xs text-muted-foreground">
                          {STATUS_LABELS[movie.status] ?? movie.status}
                          {movie.releaseDate ? ` · Khởi chiếu ${movie.releaseDate}` : ''}
                        </p>
                      </div>
                      {movie.ageRating ? (
                        <Badge variant="outline" className="shrink-0 text-[11px]">
                          {movie.ageRating}
                        </Badge>
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
