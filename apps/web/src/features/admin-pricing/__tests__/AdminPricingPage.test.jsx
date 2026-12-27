import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ToastProvider } from '@/components/ui/toast';
import { authStore } from '@/features/auth/auth-store';
import { AdminPricingPage } from '@/pages/AdminPricingPage';

const RULE_1 = {
  id: '66666666-6666-4666-8666-666666666601',
  name: '2D · VIP · Ngày thường · Tối (17:00-22:00)',
  format: '2D',
  seatType: 'vip',
  dayType: 'weekday',
  timeSlot: 'evening',
  startTime: '17:00:00',
  endTime: '22:00:00',
  priceVnd: 95000,
  priority: 0,
  isActive: true,
};

const COMBO_1 = {
  id: '77777777-7777-4777-8777-777777777701',
  code: 'COMBO_COUPLE',
  name: 'Combo Couple (1 Bắp Lớn + 2 Nước)',
  description: 'Phù hợp 2 người xem phim.',
  priceVnd: 119000,
  imageUrl: '/images/concessions/combo-couple.jpg',
  isAvailable: true,
};

function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/admin/pricing']}>
          <AdminPricingPage />
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>,
  );
}

describe('AdminPricingPage (#29)', () => {
  let fetchMock;
  let rulesDb;
  let concessionsDb;

  beforeEach(() => {
    rulesDb = [RULE_1];
    concessionsDb = [COMBO_1];

    authStore.setSession({
      user: { id: 'admin-1', email: 'admin@cinemavn.vn', fullName: 'Quản trị', role: 'admin', cinemaId: null },
      accessToken: 'admin-jwt-29',
    });

    fetchMock = vi.fn(async (input, init = {}) => {
      const url = new URL(typeof input === 'string' ? input : input.url);
      const method = (init.method ?? 'GET').toUpperCase();
      const body = init.body ? JSON.parse(init.body) : null;

      if (url.pathname.endsWith('/pricing-rules') && method === 'GET') {
        return jsonResponse({
          data: rulesDb,
          meta: { page: 1, pageSize: 10, total: rulesDb.length, totalPages: 1 },
        });
      }

      if (url.pathname.includes('/pricing-rules/') && method === 'PATCH') {
        const id = url.pathname.split('/').pop();
        rulesDb = rulesDb.map((r) => (r.id === id ? { ...r, ...body } : r));
        return jsonResponse({ data: rulesDb.find((r) => r.id === id) });
      }

      if (url.pathname.includes('/pricing-rules/') && method === 'DELETE') {
        return jsonResponse(
          { error: { code: 'CONFLICT', message: 'Quy tắc giá đang được tham chiếu, không thể xóa.' } },
          409,
        );
      }

      if (url.pathname.endsWith('/concessions') && method === 'GET') {
        return jsonResponse({
          data: concessionsDb,
          meta: { page: 1, pageSize: 10, total: concessionsDb.length, totalPages: 1 },
        });
      }

      if (url.pathname.endsWith('/concessions') && method === 'POST') {
        const created = { id: '77777777-7777-4777-8777-777777777702', ...body };
        concessionsDb = [...concessionsDb, created];
        return jsonResponse({ data: created }, 201);
      }

      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    authStore.clearSession();
  });

  it('hiển thị đơn giá Intl VND, chặn giá vé âm và cập nhật quy tắc giá VIP thành công', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('2D · VIP · Ngày thường · Tối')).toBeInTheDocument();
    expect(screen.queryByText(/\(17:00-22:00\)/)).not.toBeInTheDocument();
    expect(screen.getByText('17:00 - 22:00')).toBeInTheDocument();
    expect(screen.getByText(/95\.000 ₫/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Chỉnh sửa quy tắc giá 2D · VIP/i }));
    const dialog = await screen.findByRole('dialog');

    const priceInput = within(dialog).getByLabelText(/Đơn giá vé \(VND\)/i);
    await user.clear(priceInput);
    await user.type(priceInput, '-50000');
    await user.click(within(dialog).getByRole('button', { name: /Lưu thay đổi/i }));

    expect(await within(dialog).findByText('Giá vé không được âm')).toBeInTheDocument();

    await user.clear(priceInput);
    await user.type(priceInput, '145000');
    await user.click(within(dialog).getByRole('button', { name: /Lưu thay đổi/i }));

    expect(await screen.findByText('Đã cập nhật quy tắc giá vé')).toBeInTheDocument();
    expect(await screen.findByText(/145\.000 ₫/)).toBeInTheDocument();
  });

  it('chuyển tab Combo bắp nước, chặn giá combo âm và tạo combo mới thành công', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await screen.findByRole('tab', { name: /Combo bắp nước/i }));
    expect(await screen.findByText('Combo Couple (1 Bắp Lớn + 2 Nước)')).toBeInTheDocument();
    expect(screen.getByText(/119\.000 ₫/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Thêm combo mới/i }));
    const dialog = await screen.findByRole('dialog');

    await user.type(within(dialog).getByLabelText(/Mã combo/i), 'COMBO_SOLO');
    await user.type(within(dialog).getByLabelText(/Tên combo/i), 'Combo Solo');
    const priceInput = within(dialog).getByLabelText(/Giá bán \(VND\)/i);
    await user.clear(priceInput);
    await user.type(priceInput, '-10000');
    await user.click(within(dialog).getByRole('button', { name: /Tạo combo/i }));

    expect(await within(dialog).findByText('Giá bán không được âm')).toBeInTheDocument();

    await user.clear(priceInput);
    await user.type(priceInput, '89000');
    await user.click(within(dialog).getByRole('button', { name: /Tạo combo/i }));

    expect(await screen.findByText('Đã thêm combo bắp nước mới')).toBeInTheDocument();
    expect(await screen.findByText(/89\.000 ₫/)).toBeInTheDocument();

    const postCall = fetchMock.mock.calls.find(
      ([u, init]) => String(u).includes('/concessions') && (init?.method ?? 'GET') === 'POST',
    );
    expect(JSON.parse(postCall[1].body)).toMatchObject({
      code: 'COMBO_SOLO',
      description: '',
      isAvailable: true,
    });
  });

  it('hiển thị lỗi 409 thân thiện khi xóa quy tắc giá đang được tham chiếu', async () => {
    const user = userEvent.setup();
    renderPage();

    expect(await screen.findByText('2D · VIP · Ngày thường · Tối')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Xóa quy tắc giá 2D · VIP/i }));
    const confirmDialog = await screen.findByRole('dialog');
    await user.click(within(confirmDialog).getByRole('button', { name: /Xóa quy tắc giá/i }));

    expect(await screen.findByText('Xóa quy tắc giá thất bại')).toBeInTheDocument();
    expect(await screen.findByText('Quy tắc giá đang được tham chiếu, không thể xóa.')).toBeInTheDocument();
  });

  it('chuyển đổi và di chuyển focus giữa các tab bằng phím mũi tên nhiều lần liên tiếp', async () => {
    const user = userEvent.setup();
    renderPage();

    const rulesTab = await screen.findByRole('tab', { name: /Bảng giá vé/i });
    const concessionsTab = screen.getByRole('tab', { name: /Combo bắp nước/i });

    rulesTab.focus();
    expect(rulesTab).toHaveFocus();
    expect(rulesTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowRight}');
    expect(concessionsTab).toHaveFocus();
    expect(concessionsTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowRight}');
    expect(rulesTab).toHaveFocus();
    expect(rulesTab).toHaveAttribute('aria-selected', 'true');

    await user.keyboard('{ArrowLeft}');
    expect(concessionsTab).toHaveFocus();
    expect(concessionsTab).toHaveAttribute('aria-selected', 'true');
  });
});
