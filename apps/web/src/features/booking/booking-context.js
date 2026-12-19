import { createContext, useContext } from 'react';

export const BookingContext = createContext(null);

export function useBooking() {
  const context = useContext(BookingContext);
  if (!context) {
    throw new Error('useBooking phải được gọi bên trong BookingProvider');
  }
  return context;
}
