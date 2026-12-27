import { useEffect, useRef, useState } from 'react';
import { SendHorizontal } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { MESSAGE_MAX_LENGTH } from '@/features/assistant/assistant-api';
import { cn } from '@/lib/utils';

const SUGGESTIONS = ['Phim nào đang chiếu?', 'Hôm nay có suất chiếu nào?', 'Giá vé bao nhiêu?', 'Hủy vé thế nào?'];

const bubbleClass = 'max-w-[85%] rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words';

function MessageBubble({ role, content }) {
  const isUser = role === 'user';
  return (
    <li className={cn('flex', isUser ? 'justify-end' : 'justify-start')}>
      <p
        className={cn(
          bubbleClass,
          isUser
            ? 'rounded-br-md bg-primary text-primary-foreground'
            : 'rounded-bl-md bg-secondary text-secondary-foreground',
        )}
      >
        <span className="sr-only">{isUser ? 'Bạn: ' : 'Trợ lý: '}</span>
        {content}
      </p>
    </li>
  );
}

export function AssistantPanel({ onOpenChange, onShown, onCloseAutoFocus, chat }) {
  const { messages, send, retry, isPending, errorMessage } = chat;
  const [draft, setDraft] = useState('');
  const inputRef = useRef(null);
  const listRef = useRef(null);

  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, isPending, errorMessage]);

  function handleSubmit(event) {
    event.preventDefault();
    if (!draft.trim() || isPending) return;
    send(draft);
    setDraft('');
  }

  return (
    // Không khóa trang phía sau: khách vừa hỏi vừa xem lịch chiếu được.
    <Sheet open modal={false} onOpenChange={onOpenChange}>
      <SheetContent
        closeLabel="Đóng trợ lý ảo"
        className="inset-x-2 inset-y-auto bottom-2 h-[min(36rem,calc(100dvh-5rem))] w-auto max-w-none gap-0 overflow-hidden rounded-2xl border p-0 sm:right-6 sm:bottom-6 sm:left-auto sm:w-96"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          inputRef.current?.focus();
          onShown();
        }}
        onCloseAutoFocus={onCloseAutoFocus}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <SheetHeader className="border-b border-border py-4 pr-14 pl-4">
          <SheetTitle>Trợ lý CineVN</SheetTitle>
          <SheetDescription className="text-xs">Hỏi về phim, suất chiếu, giá vé và cách đặt, hủy vé.</SheetDescription>
        </SheetHeader>

        <div ref={listRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain p-4">
          <ul role="log" aria-label="Nội dung trò chuyện" className="space-y-3">
            <MessageBubble role="assistant" content="Chào bạn! Mình giúp gì được cho bạn?" />
            {messages.map((message) => (
              <MessageBubble key={message.id} role={message.role} content={message.content} />
            ))}
          </ul>

          {messages.length === 0 ? (
            <div className="flex flex-wrap gap-2">
              {SUGGESTIONS.map((suggestion) => (
                <Button
                  key={suggestion}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-full"
                  onClick={() => {
                    send(suggestion);
                    inputRef.current?.focus();
                  }}
                >
                  {suggestion}
                </Button>
              ))}
            </div>
          ) : null}

          {isPending ? (
            <p role="status" className="animate-pulse text-sm text-muted-foreground motion-reduce:animate-none">
              Trợ lý đang trả lời...
            </p>
          ) : null}

          {errorMessage ? (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-foreground"
            >
              <span className="min-w-0 flex-1 basis-40">{errorMessage}</span>
              <Button type="button" variant="outline" size="sm" onClick={retry}>
                Thử lại
              </Button>
            </div>
          ) : null}
        </div>

        <form onSubmit={handleSubmit} className="space-y-2 border-t border-border p-3">
          <div className="flex gap-2">
            {/* Cỡ chữ 16px trên di động để iOS không tự phóng to trang khi chạm vào ô nhập. */}
            <Input
              ref={inputRef}
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              maxLength={MESSAGE_MAX_LENGTH}
              placeholder="Nhập câu hỏi..."
              aria-label="Câu hỏi cho trợ lý"
              autoComplete="off"
              enterKeyHint="send"
              className="min-w-0 text-base sm:text-sm"
            />
            <Button
              type="submit"
              size="icon"
              aria-label="Gửi câu hỏi"
              disabled={isPending || !draft.trim()}
              className="shrink-0"
            >
              <SendHorizontal className="size-4" aria-hidden="true" />
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            Trợ lý AI có thể trả lời sai. Đừng nhập email, số điện thoại hay mã đặt chỗ.
          </p>
        </form>
      </SheetContent>
    </Sheet>
  );
}
