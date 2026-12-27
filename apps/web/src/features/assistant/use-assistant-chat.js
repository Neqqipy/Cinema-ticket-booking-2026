import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { askAssistant } from '@/features/assistant/assistant-api';

function toErrorMessage(error) {
  if (error?.code === 'NETWORK_ERROR') {
    return 'Không kết nối được với trợ lý. Bạn kiểm tra mạng rồi thử lại nhé.';
  }
  return error?.message || 'Trợ lý đang gặp sự cố, bạn vui lòng thử lại sau nhé';
}

/** Hội thoại với trợ lý ảo, chỉ giữ trong bộ nhớ: tải lại trang là bắt đầu lại. */
export function useAssistantChat() {
  const [messages, setMessages] = useState([]);
  const nextId = useRef(1);
  const mutation = useMutation({
    mutationFn: askAssistant,
    onSuccess: (reply) => append('assistant', reply),
  });

  function append(role, content) {
    const id = nextId.current;
    nextId.current += 1;
    setMessages((current) => [...current, { id, role, content }]);
  }

  function send(text) {
    const message = text.trim();
    if (!message || mutation.isPending) return;
    append('user', message);
    mutation.mutate({ message, history: messages });
  }

  function retry() {
    if (mutation.isError) mutation.mutate(mutation.variables);
  }

  return {
    messages,
    send,
    retry,
    isPending: mutation.isPending,
    errorMessage: mutation.isError ? toErrorMessage(mutation.error) : '',
  };
}
