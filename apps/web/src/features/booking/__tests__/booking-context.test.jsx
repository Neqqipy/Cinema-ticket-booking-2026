import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { BOOKING_CONTACT_MODE, BOOKING_STEP } from '@/features/booking/booking-constants';
import { BookingProvider } from '@/features/booking/BookingProvider';
import { useBooking } from '@/features/booking/booking-context';

const demoShowtime = { id: 'st-1', movieTitle: 'Đào, Phở và Piano', format: '2D' };
const demoSeat = { id: 'seat-c3', code: 'C3', seatType: 'vip', priceVnd: 120000 };
const demoCombo = { id: 'combo-1', name: 'Combo Đôi', unitPriceVnd: 89000 };

function BookingProbe() {
  const {
    state,
    seatsSubtotalVnd,
    concessionsSubtotalVnd,
    totalAmountVnd,
    selectShowtime,
    toggleSeat,
    setConcessionQty,
    setContact,
    nextStep,
    resetBooking,
  } = useBooking();

  return (
    <div>
      <p data-testid="step">{state.step}</p>
      <p data-testid="seats-count">{state.selectedSeats.length}</p>
      <p data-testid="contact-mode">{state.contact.mode}</p>
      <p data-testid="contact-email">{state.contact.email}</p>
      <p data-testid="seats-subtotal">{seatsSubtotalVnd}</p>
      <p data-testid="concessions-subtotal">{concessionsSubtotalVnd}</p>
      <p data-testid="total-vnd">{totalAmountVnd}</p>

      <button type="button" onClick={() => selectShowtime(demoShowtime)}>
        Chọn suất
      </button>
      <button type="button" onClick={() => toggleSeat(demoSeat)}>
        Chọn ghế C3
      </button>
      <button type="button" onClick={() => setConcessionQty({ ...demoCombo, quantity: 2 })}>
        Thêm combo
      </button>
      <button type="button" onClick={() => setContact({ fullName: 'Khách Nhập Tay', email: 'tay@example.com' })}>
        Nhập thông tin tay
      </button>
      <button type="button" onClick={() => nextStep()}>
        Tiếp tục
      </button>
      <button type="button" onClick={() => resetBooking()}>
        Đặt lại
      </button>
    </div>
  );
}

describe('BookingProvider và useBooking', () => {
  it('ném lỗi rõ ràng khi gọi useBooking bên ngoài BookingProvider', () => {
    const consoleError = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      expect(() => render(<BookingProbe />)).toThrow('useBooking phải được gọi bên trong BookingProvider');
    } finally {
      consoleError.mockRestore();
    }
  });

  it('đồng bộ state và tổng tiền VND qua Context khi component con dispatch action', async () => {
    const user = userEvent.setup();
    render(
      <BookingProvider>
        <BookingProbe />
      </BookingProvider>,
    );

    expect(screen.getByTestId('step')).toHaveTextContent(BOOKING_STEP.SHOWTIME);
    expect(screen.getByTestId('contact-mode')).toHaveTextContent(BOOKING_CONTACT_MODE.GUEST);

    await user.click(screen.getByRole('button', { name: 'Chọn suất' }));
    expect(screen.getByTestId('step')).toHaveTextContent(BOOKING_STEP.SEATS);

    await user.click(screen.getByRole('button', { name: 'Chọn ghế C3' }));
    await user.click(screen.getByRole('button', { name: 'Thêm combo' }));
    await user.click(screen.getByRole('button', { name: 'Tiếp tục' }));

    expect(screen.getByTestId('step')).toHaveTextContent(BOOKING_STEP.CONCESSIONS);
    expect(screen.getByTestId('seats-subtotal')).toHaveTextContent('120000');
    expect(screen.getByTestId('concessions-subtotal')).toHaveTextContent('178000');
    expect(screen.getByTestId('total-vnd')).toHaveTextContent('298000');

    await user.click(screen.getByRole('button', { name: 'Đặt lại' }));
    expect(screen.getByTestId('step')).toHaveTextContent(BOOKING_STEP.SHOWTIME);
    expect(screen.getByTestId('total-vnd')).toHaveTextContent('0');
  });

  it('tự điền contact khi người dùng đăng nhập và tự reset phiên đặt vé khi đăng xuất hoặc đổi tài khoản', async () => {
    const user = userEvent.setup();
    const customerA = { id: 'u-1', fullName: 'Nguyễn Văn An', email: 'an@cinemavn.demo', phone: '0901000004' };
    const customerB = { id: 'u-2', fullName: 'Phạm Thị Bình', email: 'binh@cinemavn.demo', phone: '0901000005' };

    const { rerender } = render(
      <BookingProvider user={null}>
        <BookingProbe />
      </BookingProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Chọn suất' }));
    await user.click(screen.getByRole('button', { name: 'Chọn ghế C3' }));

    // Khách vãng lai đăng nhập giữa chừng: giữ nguyên ghế đã chọn và tự điền thông tin liên hệ
    rerender(
      <BookingProvider user={customerA}>
        <BookingProbe />
      </BookingProvider>,
    );
    expect(screen.getByTestId('seats-count')).toHaveTextContent('1');
    expect(screen.getByTestId('contact-mode')).toHaveTextContent(BOOKING_CONTACT_MODE.CUSTOMER);
    expect(screen.getByTestId('contact-email')).toHaveTextContent('an@cinemavn.demo');

    // Chuyển sang tài khoản khác: tự reset phiên đặt vé và điền thông tin tài khoản mới
    rerender(
      <BookingProvider user={customerB}>
        <BookingProbe />
      </BookingProvider>,
    );
    expect(screen.getByTestId('step')).toHaveTextContent(BOOKING_STEP.SHOWTIME);
    expect(screen.getByTestId('seats-count')).toHaveTextContent('0');
    expect(screen.getByTestId('contact-email')).toHaveTextContent('binh@cinemavn.demo');

    // Đăng xuất: reset về khách vãng lai
    rerender(
      <BookingProvider user={null}>
        <BookingProbe />
      </BookingProvider>,
    );
    expect(screen.getByTestId('contact-mode')).toHaveTextContent(BOOKING_CONTACT_MODE.GUEST);
    expect(screen.getByTestId('contact-email')).toHaveTextContent('');
  });

  it('khi khách đã nhập tay contact rồi mới đăng nhập, giữ thông tin đã nhập và đổi mode sang customer', async () => {
    const user = userEvent.setup();
    const customer = { id: 'u-1', fullName: 'Nguyễn Văn An', email: 'an@cinemavn.demo' };

    const { rerender } = render(
      <BookingProvider user={null}>
        <BookingProbe />
      </BookingProvider>,
    );

    await user.click(screen.getByRole('button', { name: 'Nhập thông tin tay' }));
    expect(screen.getByTestId('contact-mode')).toHaveTextContent(BOOKING_CONTACT_MODE.GUEST);
    expect(screen.getByTestId('contact-email')).toHaveTextContent('tay@example.com');

    rerender(
      <BookingProvider user={customer}>
        <BookingProbe />
      </BookingProvider>,
    );
    expect(screen.getByTestId('contact-mode')).toHaveTextContent(BOOKING_CONTACT_MODE.CUSTOMER);
    expect(screen.getByTestId('contact-email')).toHaveTextContent('tay@example.com');
  });
});
