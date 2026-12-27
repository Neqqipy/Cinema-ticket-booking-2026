import { lazy, Suspense, useRef, useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAssistantChat } from '@/features/assistant/use-assistant-chat';

const AssistantPanel = lazy(() =>
  import('@/features/assistant/AssistantPanel').then((mod) => ({ default: mod.AssistantPanel })),
);

/** Nút nổi mở khung chat trợ lý ảo (Issue #119). Khung chat chỉ tải khi khách bấm mở lần đầu. */
export function AssistantWidget() {
  const [open, setOpen] = useState(false);
  const [panelShown, setPanelShown] = useState(false);
  const triggerRef = useRef(null);
  const chat = useAssistantChat();
  const isLoadingPanel = open && !panelShown;

  function handleOpenChange(nextOpen) {
    setOpen(nextOpen);
    if (!nextOpen) setPanelShown(false);
  }

  return (
    <>
      {/* Nút luôn còn trong trang để nhận lại focus khi đóng, chỉ ẩn khi khung chat đã hiện. */}
      <Button
        ref={triggerRef}
        type="button"
        size="icon"
        aria-label="Mở trợ lý ảo"
        aria-haspopup="dialog"
        aria-busy={isLoadingPanel}
        hidden={panelShown}
        onClick={() => setOpen(true)}
        className="fixed right-4 bottom-4 z-30 size-12 rounded-full shadow-lg sm:right-6 sm:bottom-6"
      >
        {isLoadingPanel ? (
          <Loader2 className="size-6 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        ) : (
          <MessageCircle className="size-6" aria-hidden="true" />
        )}
      </Button>
      {open ? (
        <Suspense fallback={null}>
          <AssistantPanel
            onOpenChange={handleOpenChange}
            onShown={() => setPanelShown(true)}
            onCloseAutoFocus={() => triggerRef.current?.focus()}
            chat={chat}
          />
        </Suspense>
      ) : null}
    </>
  );
}
