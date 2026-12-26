import { QrCode } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useQrDataUrl } from '@/features/booking-lookup/use-qr-data-url';
import { formatDateTime } from '@/lib/intl';

/** Hộp thoại mã QR để đưa cho nhân viên khi vào rạp. */
export function TicketQrDialog({ booking, onClose }) {
  const qrDataUrl = useQrDataUrl(booking.qrPayload);
  const seats = booking.tickets.map((ticket) => ticket.seatCode).join(', ');

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-sm rounded-2xl text-center" closeLabel="Đóng mã QR">
        <DialogHeader className="px-6 text-center">
          <DialogTitle>Mã QR của vé</DialogTitle>
          <DialogDescription>Đưa mã này cho nhân viên khi vào rạp.</DialogDescription>
        </DialogHeader>
        <div className="mx-auto flex size-52 items-center justify-center rounded-2xl border border-border bg-white p-2">
          {qrDataUrl ? (
            <img src={qrDataUrl} alt={`Mã QR vé ${booking.bookingCode}`} width="192" height="192" className="size-48" />
          ) : (
            <QrCode className="size-16 text-slate-400" aria-hidden="true" />
          )}
        </div>
        <div className="space-y-1">
          <p className="font-mono text-sm font-bold text-foreground">#{booking.bookingCode}</p>
          <p className="font-bold text-foreground">{booking.showtime.movie.title}</p>
          <p className="text-sm text-muted-foreground">
            {formatDateTime(booking.showtime.startsAt)}
            {seats ? ` · Ghế ${seats}` : ''}
          </p>
        </div>
        <DialogClose asChild>
          <Button type="button" variant="outline" className="w-full rounded-xl">
            Đóng
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
