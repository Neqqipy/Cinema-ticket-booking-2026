import { lazy, Suspense, useState } from 'react';
import { MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAssistantChat } from '@/features/assistant/use-assistant-chat';

const AssistantPanel = lazy(() =>
  import('@/features/assistant/AssistantPanel').then((mod) => ({ default: mod.AssistantPanel })),
);

/** Nút nổi mở khung chat trợ lý ảo (Issue #119). Khung chat chỉ tải khi khách bấm mở lần đầu. */
export function AssistantWidget() {
  const [open, setOpen] = useState(false);
  const chat = useAssistantChat();

  return (
    <>
      {open ? null : (
        <Button
          type="button"
          size="icon"
          aria-label="Mở trợ lý ảo"
          aria-haspopup="dialog"
          onClick={() => setOpen(true)}
          className="fixed right-4 bottom-4 z-30 size-12 rounded-full shadow-lg sm:right-6 sm:bottom-6"
        >
          <MessageCircle className="size-6" aria-hidden="true" />
        </Button>
      )}
      {open ? (
        <Suspense fallback={null}>
          <AssistantPanel onOpenChange={setOpen} chat={chat} />
        </Suspense>
      ) : null}
    </>
  );
}
