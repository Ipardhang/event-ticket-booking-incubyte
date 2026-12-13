export interface User { id: number; name: string; email: string; role: 'user' | 'admin'; }
export interface Event { id: number; event_code: string; name: string; venue: string; category: string; starts_at: string; ticket_price: number; seats_available: number; total_seats: number; }
export interface Booking { id: number; event_id: number; tickets: number; total_price: number; selected_seats: string; booked_at: string; status: 'confirmed' | 'cancelled'; event_name: string; venue: string; starts_at: string; }
export interface SeatMap { event_id: number; total_seats: number; seats: string[]; occupied_seats: string[]; available_seats: string[]; }

const authHeaders = (): Record<string, string> => {
  const token = localStorage.getItem('evently_token');
  return token ? { Authorization: `Bearer ${token}` } : {};
};

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json', ...authHeaders() };
  if (options.headers) Object.assign(headers, options.headers);
  const response = await fetch(url, {
    ...options,
    headers
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.error ?? 'Something went wrong');
  return body as T;
}

export const api = {
  login: (data: { email: string; password: string }) => request<{ token: string; user: User }>('/api/auth/login', { method: 'POST', body: JSON.stringify(data) }),
  register: (data: { name: string; email: string; password: string }) => request<{ token: string; user: User }>('/api/auth/register', { method: 'POST', body: JSON.stringify(data) }),
  events: (filters = '') => request<{ events: Event[] }>(filters ? `/api/events/search?${filters}` : '/api/events'),
  seats: (id: number) => request<SeatMap>(`/api/events/${id}/seats`),
  addEvent: (event: Omit<Event, 'id'>) => request<{ event: Event }>('/api/events', { method: 'POST', body: JSON.stringify(event) }),
  deleteEvent: (id: number) => request<void>(`/api/events/${id}`, { method: 'DELETE' }),
  addSeats: (id: number, seats: number) => request<{ event: Event }>(`/api/events/${id}/add-seats`, { method: 'POST', body: JSON.stringify({ seats }) }),
  book: (id: number, seats: string[]) => request<{ booking: Booking }>(`/api/events/${id}/book`, { method: 'POST', body: JSON.stringify({ tickets: seats.length, seats }) }),
  bookings: () => request<{ bookings: Booking[] }>('/api/bookings/me'),
  cancel: (id: number) => request<{ booking: Booking }>(`/api/bookings/${id}/cancel`, { method: 'POST' })
};

