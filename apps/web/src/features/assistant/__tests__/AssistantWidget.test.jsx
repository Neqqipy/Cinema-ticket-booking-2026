import { QueryClientProvider } from '@tanstack/react-query';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AssistantChatBodySchema } from '@cinema/shared-schemas/assistant';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AssistantWidget } from '@/features/assistant/AssistantWidget';
import { createQueryClient } from '@/lib/query-client';

const fetchMock = vi.fn();

function jsonResponse(status, body) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

function sentBody(callIndex) {
  return JSON.parse(fetchMock.mock.calls[callIndex][1].body);
}

async function openWidget() {
  const user = userEvent.setup();
  render(
    <QueryClientProvider client={createQueryClient()}>
      <AssistantWidget />
    </QueryClientProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Mở trợ lý ảo' }));
  await screen.findByRole('dialog', { name: 'Trợ lý CineVN' });
  return user;
}

describe('AssistantWidget', () => {
  beforeEach(() => vi.stubGlobal('fetch', fetchMock));
  afterEach(() => {
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('gửi câu hỏi, hiện câu trả lời và gửi kèm lịch sử ở câu sau', async () => {
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'Đang chiếu: Mèo Con Du Ký' } }));
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'Từ 75.000 đ' } }));
    const user = await openWidget();
    const input = screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });
    expect(input).toHaveFocus();

    await user.type(input, 'Có phim gì?{Enter}');
    expect(await screen.findByText('Đang chiếu: Mèo Con Du Ký')).toBeInTheDocument();
    expect(input).toHaveValue('');
    expect(sentBody(0)).toEqual({ message: 'Có phim gì?', history: [] });

    await user.type(input, 'Giá vé?{Enter}');
    expect(await screen.findByText('Từ 75.000 đ')).toBeInTheDocument();
    expect(sentBody(1)).toEqual({
      message: 'Giá vé?',
      history: [
        { role: 'user', content: 'Có phim gì?' },
        { role: 'assistant', content: 'Đang chiếu: Mèo Con Du Ký' },
      ],
    });
  });

  it('hiện lỗi thân thiện từ server và thử lại đúng câu hỏi cũ', async () => {
    fetchMock.mockImplementationOnce(async () =>
      jsonResponse(504, { error: { code: 'ASSISTANT_TIMEOUT', message: 'Trợ lý trả lời hơi lâu' } }),
    );
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'Có 2 suất tối nay' } }));
    const user = await openWidget();

    await user.click(screen.getByRole('button', { name: 'Hôm nay có suất chiếu nào?' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Trợ lý trả lời hơi lâu');

    await user.click(screen.getByRole('button', { name: 'Thử lại' }));
    expect(await screen.findByText('Có 2 suất tối nay')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sentBody(1)).toEqual(sentBody(0));
    expect(screen.getAllByText('Hôm nay có suất chiếu nào?')).toHaveLength(1);
  });

  it('hỏi câu khác sau lượt lỗi thì không gửi kèm câu chưa có trả lời', async () => {
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'Chào bạn' } }));
    fetchMock.mockImplementationOnce(async () =>
      jsonResponse(503, { error: { code: 'ASSISTANT_BUSY', message: 'Trợ lý đang bận' } }),
    );
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'Từ 75.000 đ' } }));
    const user = await openWidget();
    const input = screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });

    await user.type(input, 'Xin chào{Enter}');
    await screen.findByText('Chào bạn');
    await user.type(input, 'Câu bị lỗi{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Trợ lý đang bận');
    await user.type(input, 'Giá vé?{Enter}');

    expect(await screen.findByText('Từ 75.000 đ')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    expect(sentBody(2)).toEqual({
      message: 'Giá vé?',
      history: [
        { role: 'user', content: 'Xin chào' },
        { role: 'assistant', content: 'Chào bạn' },
      ],
    });
  });

  it('bấm đúp Thử lại chỉ gửi một lần', async () => {
    fetchMock.mockImplementationOnce(async () =>
      jsonResponse(503, { error: { code: 'ASSISTANT_BUSY', message: 'Trợ lý đang bận' } }),
    );
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const user = await openWidget();
    await user.click(screen.getByRole('button', { name: 'Giá vé bao nhiêu?' }));
    const retryButton = await screen.findByRole('button', { name: 'Thử lại' });

    act(() => {
      retryButton.click();
      retryButton.click();
    });
    expect(await screen.findByRole('status')).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('câu trả lời quá dài được cắt còn 4000 ký tự khi gửi lại trong lịch sử', async () => {
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'a'.repeat(4500) } }));
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: 'Từ 75.000 đ' } }));
    const user = await openWidget();
    const input = screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });
    await user.type(input, 'Xin chào{Enter}');
    await screen.findByText('a'.repeat(4500));
    await user.type(input, 'Giá vé?{Enter}');

    await screen.findByText('Từ 75.000 đ');
    expect(sentBody(1).history[1].content).toHaveLength(4000);
    expect(AssistantChatBodySchema.safeParse(sentBody(1)).success).toBe(true);
  });

  it('ẩn nút mở khi khung chat đã hiện, đóng thì trả focus về nút', async () => {
    const user = await openWidget();
    expect(screen.queryByRole('button', { name: 'Mở trợ lý ảo' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Đóng trợ lý ảo' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Mở trợ lý ảo' })).toHaveFocus());
  });

  it('mất mạng thì báo lỗi, ô nhập vẫn dùng được', async () => {
    fetchMock.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    const user = await openWidget();
    const input = screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });

    await user.type(input, 'Xin chào{Enter}');
    expect(await screen.findByRole('alert')).toHaveTextContent('Không kết nối được với trợ lý');
    expect(input).toBeEnabled();
  });

  it('không gửi câu trống, chặn gửi khi đang chờ', async () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    const user = await openWidget();
    const input = screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' });
    expect(screen.getByRole('button', { name: 'Gửi câu hỏi' })).toBeDisabled();

    await user.type(input, '   {Enter}');
    expect(fetchMock).not.toHaveBeenCalled();

    await user.type(input, 'Câu 1{Enter}');
    expect(await screen.findByRole('status')).toHaveTextContent('Trợ lý đang trả lời');
    await user.type(input, 'Câu 2{Enter}');
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(input).toHaveValue('Câu 2');
  });

  it('đóng bằng Escape, mở lại vẫn còn hội thoại', async () => {
    fetchMock.mockImplementationOnce(async () => jsonResponse(200, { data: { reply: '<b>Chào</b>' } }));
    const user = await openWidget();
    await user.type(screen.getByRole('textbox', { name: 'Câu hỏi cho trợ lý' }), 'Xin chào{Enter}');
    // Nội dung từ mô hình hiển thị dạng chữ thường, không thành HTML.
    expect(await screen.findByText('<b>Chào</b>')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const openButton = screen.getByRole('button', { name: 'Mở trợ lý ảo' });
    await waitFor(() => expect(openButton).toHaveFocus());
    await user.click(openButton);
    expect(await screen.findByText('<b>Chào</b>')).toBeInTheDocument();
  });
});
