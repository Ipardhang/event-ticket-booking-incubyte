import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import { requireAuth } from '../middleware/auth.js';
import type { BookingRecord, EventRecord } from '../types.js';

const router = Router();
const ticketInput = z.object({
  tickets: z.number().int().min(1).max(100000),
  seats: z.array(z.string().trim().min(2).max(5)).optional()
});

router.use(requireAuth);

router.get('/me', async (req, res, next) => {
  try {
    const db = await getDb();
    const bookings = await db.all<BookingRecord[]>(
      `SELECT b.*, e.name AS event_name, e.venue, e.starts_at
       FROM bookings b JOIN events e ON e.id = b.event_id
       WHERE b.user_id = ? ORDER BY b.booked_at DESC`,
      req.auth!.userId
    );
    res.json({ bookings });
  } catch (error) {
    next(error);
  }
});

router.post('/:id/cancel', async (req, res, next) => {
  const bookingId = Number(req.params.id);
  try {
    const db = await getDb();
    await db.exec('BEGIN IMMEDIATE TRANSACTION');
    const booking = await db.get<BookingRecord & EventRecord>(
      `SELECT b.*, e.starts_at, e.seats_available FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.id = ?`,
      bookingId
    );
    if (!booking) {
      await db.exec('ROLLBACK');
      res.status(404).json({ error: 'Booking not found' });
      return;
    }
    if (booking.user_id !== req.auth!.userId) {
      await db.exec('ROLLBACK');
      res.status(403).json({ error: 'You can cancel only your own bookings' });
      return;
    }
    if (booking.status === 'cancelled') {
      await db.exec('ROLLBACK');
      res.status(409).json({ error: 'Booking has already been cancelled' });
      return;
    }
    if (new Date(booking.starts_at).getTime() <= Date.now()) {
      await db.exec('ROLLBACK');
      res.status(409).json({ error: 'Bookings cannot be cancelled after the event starts' });
      return;
    }
    await db.run("UPDATE bookings SET status = 'cancelled' WHERE id = ?", bookingId);
    await db.run('UPDATE events SET seats_available = seats_available + ? WHERE id = ?', booking.tickets, booking.event_id);
    await db.exec('COMMIT');
    res.json({ booking: { ...booking, status: 'cancelled' } });
  } catch (error) {
    try { await (await getDb()).exec('ROLLBACK'); } catch { /* transaction may already be closed */ }
    next(error);
  }
});

function rowLabel(index: number): string {
  let value = index + 1;
  let label = '';
  while (value > 0) {
    value -= 1;
    label = String.fromCharCode(65 + (value % 26)) + label;
    value = Math.floor(value / 26);
  }
  return label;
}

export function seatLabels(totalSeats: number): string[] {
  return Array.from({ length: totalSeats }, (_, index) => `${rowLabel(Math.floor(index / 10))}${(index % 10) + 1}`);
}

export async function getSeatMap(eventId: number) {
  const db = await getDb();
  const event = await db.get<EventRecord>('SELECT * FROM events WHERE id = ?', eventId);
  if (!event) throw Object.assign(new Error('EVENT_NOT_FOUND'), { status: 404 });
  const bookings = await db.all<{ selected_seats: string }[]>(
    "SELECT selected_seats FROM bookings WHERE event_id = ? AND status = 'confirmed'", eventId
  );
  const occupied = bookings.flatMap((booking) => {
    try { return JSON.parse(booking.selected_seats || '[]') as string[]; } catch { return []; }
  });
  const seats = seatLabels(event.total_seats);
  return { event_id: event.id, total_seats: event.total_seats, seats, occupied_seats: occupied, available_seats: seats.filter((seat) => !occupied.includes(seat)) };
}

export async function bookTickets(userId: number, eventId: number, tickets: number, requestedSeats?: string[]): Promise<BookingRecord> {
  const db = await getDb();
  await db.exec('BEGIN IMMEDIATE TRANSACTION');
  try {
    const event = await db.get<EventRecord>('SELECT * FROM events WHERE id = ?', eventId);
    if (!event) throw Object.assign(new Error('EVENT_NOT_FOUND'), { status: 404 });
    if (new Date(event.starts_at).getTime() <= Date.now()) throw Object.assign(new Error('PAST_EVENT'), { status: 409 });
    if (!Number.isInteger(tickets) || tickets < 1) throw Object.assign(new Error('INVALID_TICKETS'), { status: 400 });
    if (tickets > event.seats_available) throw Object.assign(new Error('INSUFFICIENT_SEATS'), { status: 409 });

    const validSeats = new Set(seatLabels(event.total_seats));
    const occupiedRows = await db.all<{ selected_seats: string }[]>(
      "SELECT selected_seats FROM bookings WHERE event_id = ? AND status = 'confirmed'", eventId
    );
    const occupied = new Set(occupiedRows.flatMap((row) => {
      try { return JSON.parse(row.selected_seats || '[]') as string[]; } catch { return []; }
    }));
    const seats = requestedSeats?.length ? requestedSeats.map((seat) => seat.trim().toUpperCase()) : [];
    if (seats.length && (seats.length !== tickets || new Set(seats).size !== seats.length || seats.some((seat) => !validSeats.has(seat) || occupied.has(seat)))) {
      throw Object.assign(new Error('INVALID_SEATS'), { status: 409 });
    }
    const selectedSeats = seats.length ? seats : [...validSeats].filter((seat) => !occupied.has(seat)).slice(0, tickets);
    if (selectedSeats.length !== tickets) throw Object.assign(new Error('SEATS_UNAVAILABLE'), { status: 409 });

    await db.run('UPDATE events SET seats_available = seats_available - ? WHERE id = ?', tickets, eventId);
    const result = await db.run(
      "INSERT INTO bookings (user_id, event_id, tickets, total_price, selected_seats, booked_at, status) VALUES (?, ?, ?, ?, ?, ?, 'confirmed')",
      userId, eventId, tickets, event.ticket_price * tickets, JSON.stringify(selectedSeats), new Date().toISOString()
    );
    const booking = await db.get<BookingRecord>(
      `SELECT b.*, e.name AS event_name, e.venue, e.starts_at FROM bookings b JOIN events e ON e.id = b.event_id WHERE b.id = ?`,
      result.lastID
    );
    await db.exec('COMMIT');
    return booking!;
  } catch (error) {
    await db.exec('ROLLBACK');
    throw error;
  }
}

export default router;

