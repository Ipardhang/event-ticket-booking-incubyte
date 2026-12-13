export type Role = 'user' | 'admin';
export type BookingStatus = 'confirmed' | 'cancelled';

export interface UserRecord {
  id: number;
  name: string;
  email: string;
  role: Role;
}

export interface EventRecord {
  id: number;
  event_code: string;
  name: string;
  venue: string;
  category: string;
  starts_at: string;
  ticket_price: number;
  seats_available: number;
  total_seats: number;
}

export interface BookingRecord {
  id: number;
  user_id: number;
  event_id: number;
  tickets: number;
  total_price: number;
  booked_at: string;
  status: BookingStatus;
  event_name?: string;
  venue?: string;
  starts_at?: string;
  selected_seats?: string;
}

