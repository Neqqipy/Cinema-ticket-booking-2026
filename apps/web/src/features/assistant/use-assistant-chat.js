import { useRef, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { askAssistant } from '@/features/assistant/assistant-api';

function toErrorMessage(error) {
  if (error?.code === 'NETWORK_ERROR') {
    return 'Không kết nối được với trợ lý. Bạn kiểm tra mạng rồi thử lại nhé.';
  }
  return error?.message || 'Trợ lý đang gặp sự cố, bạn vui lòng thử lại sau nhé';
}

/** Chỉ giữ các câu hỏi đã có câu trả lời; câu gửi lỗi không được đưa vào lịch sử. */
function toAnsweredHistory(messages) {
  return messages.filter(({ role }, index) => role === 'assistant' || messages[index + 1]?.role === 'assistant');
}

/** Hội thoại với trợ lý ảo, chỉ giữ trong bộ nhớ: tải lại trang là bắt đầu lại. */
export function useAssistantChat() {
  const [messages, setMessages] = useState([]);
  const nextId = useRef(1);
  // Chặn bấm đúp ngay cả khi giao diện chưa kịp vẽ lại trạng thái đang chờ.
  const inFlight = useRef(false);
  const mutation = useMutation({
    mutationFn: askAssistant,
    onSuccess: (reply) => append('assistant', reply),
    onSettled: () => {
      inFlight.current = false;
    },
  });

  function append(role, content) {
    const id = nextId.current;
    nextId.current += 1;
    setMessages((current) => [...current, { id, role, content }]);
  }

  function ask(variables) {
    inFlight.current = true;
    mutation.mutate(variables);
  }

  function send(text) {
    const message = text.trim();
    if (!message || inFlight.current) return;
    append('user', message);
    ask({ message, history: toAnsweredHistory(messages) });
  }

  function retry() {
    if (mutation.isError && !inFlight.current) ask(mutation.variables);
  }

  return {
    messages,
    send,
    retry,
    isPending: mutation.isPending,
    errorMessage: mutation.isError ? toErrorMessage(mutation.error) : '',
  };
}
