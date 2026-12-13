import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import { bookTickets, getSeatMap } from './bookings.js';
import type { EventRecord } from '../types.js';

const router = Router();
const eventInput = z.object({
  event_code: z.string().trim().min(2).max(30),
  name: z.string().trim().min(2).max(120),
  venue: z.string().trim().min(2).max(160),
  category: z.string().trim().min(2).max(60),
  starts_at: z.string().datetime(),
  ticket_price: z.number().nonnegative(),
  seats_available: z.number().int().nonnegative()
});
const seatsInput = z.object({ seats: z.number().int().min(1).max(100000) });
const ticketInput = z.object({ tickets: z.number().int().min(1).max(100000) });

function upcomingClause(): string {
  return "datetime(starts_at) > datetime('now')";
}

function sendEventError(res: Parameters<typeof requireAuth>[1], error: unknown): boolean {
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: 'Invalid event data', details: error.flatten().fieldErrors });
    return true;
  }
  if (error instanceof Error && error.message === 'DUPLICATE_EVENT_CODE') {
    res.status(409).json({ error: 'Event code must be unique' });
    return true;
  }
  if (error instanceof Error && error.message.includes('UNIQUE constraint failed: events.event_code')) {
    res.status(409).json({ error: 'Event code must be unique' });
    return true;
  }
  return false;
}

router.use(requireAuth);

router.get('/', async (_req, res, next) => {
  try {
    const db = await getDb();
    const events = await db.all<EventRecord[]>(`SELECT * FROM events WHERE ${upcomingClause()} ORDER BY starts_at ASC`);
    res.json({ events });
  } catch (error) {
    next(error);
  }
});

router.get('/search', async (req, res, next) => {
  try {
    const name = String(req.query.name ?? '').trim();
    const venue = String(req.query.venue ?? '').trim();
    const category = String(req.query.category ?? '').trim();
    const from = String(req.query.from ?? '').trim();
    const to = String(req.query.to ?? '').trim();
    const minPrice = req.query.minPrice === undefined ? undefined : Number(req.query.minPrice);
    const maxPrice = req.query.maxPrice === undefined ? undefined : Number(req.query.maxPrice);
    if ([minPrice, maxPrice].some((value) => value !== undefined && !Number.isFinite(value))) {
      res.status(400).json({ error: 'Price filters must be numbers' });
      return;
    }
    const clauses = [upcomingClause()];
    const params: unknown[] = [];
    if (name) { clauses.push('name LIKE ?'); params.push(`%${name}%`); }
    if (venue) { clauses.push('venue LIKE ?'); params.push(`%${venue}%`); }
    if (category) { clauses.push('category = ?'); params.push(category); }
    if (from) { clauses.push('starts_at >= ?'); params.push(from); }
    if (to) { clauses.push('starts_at <= ?'); params.push(to); }
    if (minPrice !== undefined) { clauses.push('ticket_price >= ?'); params.push(minPrice); }
    if (maxPrice !== undefined) { clauses.push('ticket_price <= ?'); params.push(maxPrice); }
    const db = await getDb();
    const events = await db.all<EventRecord[]>(`SELECT * FROM events WHERE ${clauses.join(' AND ')} ORDER BY starts_at ASC`, params);
    res.json({ events });
  } catch (error) {
    next(error);
  }
});

router.get('/:id/seats', async (req, res, next) => {
  try {
    res.json(await getSeatMap(Number(req.params.id)));
  } catch (error) {
    if (error instanceof Error && error.message === 'EVENT_NOT_FOUND') {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    next(error);
  }
});

router.post('/', requireAdmin, async (req, res, next) => {
  try {
    const input = eventInput.parse(req.body);
    const db = await getDb();
    const result = await db.run(
      'INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available, total_seats, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      input.event_code,
      input.name,
      input.venue,
      input.category,
      input.starts_at,
      input.ticket_price,
      input.seats_available,
      input.seats_available,
      new Date().toISOString()
    );
    const event = await db.get<EventRecord>('SELECT * FROM events WHERE id = ?', result.lastID);
    res.status(201).json({ event });
  } catch (error) {
    if (sendEventError(res, error)) return;
    next(error);
  }
});

router.put('/:id', requireAdmin, async (req, res, next) => {
  try {
    const input = eventInput.parse(req.body);
    const id = Number(req.params.id);
    const db = await getDb();
    const result = await db.run(
      'UPDATE events SET event_code = ?, name = ?, venue = ?, category = ?, starts_at = ?, ticket_price = ?, seats_available = ?, total_seats = ? WHERE id = ?',
      input.event_code, input.name, input.venue, input.category, input.starts_at, input.ticket_price, input.seats_available, input.seats_available, id
    );
    if (!result.changes) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    res.json({ event: await db.get<EventRecord>('SELECT * FROM events WHERE id = ?', id) });
  } catch (error) {
    if (sendEventError(res, error)) return;
    next(error);
  }
});

router.delete('/:id', requireAdmin, async (req, res, next) => {
  try {
    const db = await getDb();
    const result = await db.run('DELETE FROM events WHERE id = ?', Number(req.params.id));
    if (!result.changes) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    res.status(204).send();
  } catch (error) {
    if (error instanceof Error && error.message.includes('FOREIGN KEY')) {
      res.status(409).json({ error: 'Events with bookings cannot be deleted' });
      return;
    }
    next(error);
  }
});

router.post('/:id/add-seats', requireAdmin, async (req, res, next) => {
  try {
    const { seats } = seatsInput.parse(req.body);
    const db = await getDb();
    const result = await db.run('UPDATE events SET seats_available = seats_available + ?, total_seats = total_seats + ? WHERE id = ?', seats, seats, Number(req.params.id));
    if (!result.changes) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }
    res.json({ event: await db.get<EventRecord>('SELECT * FROM events WHERE id = ?', Number(req.params.id)) });
  } catch (error) {
    if (sendEventError(res, error)) return;
    next(error);
  }
});

router.post('/:id/book', async (req, res, next) => {
  try {
    const { tickets, seats } = z.object({ tickets: z.number().int().min(1).max(100000), seats: z.array(z.string()).optional() }).parse(req.body);
    const booking = await bookTickets(req.auth!.userId, Number(req.params.id), tickets, seats);
    res.status(201).json({ booking });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Tickets must be a whole number of at least 1' });
      return;
    }
    const known = error as Error & { status?: number };
    const messages: Record<string, string> = {
      EVENT_NOT_FOUND: 'Event not found',
      PAST_EVENT: 'Past or already-started events cannot be booked',
      INVALID_TICKETS: 'Tickets must be a whole number of at least 1',
      INSUFFICIENT_SEATS: 'Requested tickets exceed available seats'
      ,INVALID_SEATS: 'One or more selected seats are unavailable or invalid',
      SEATS_UNAVAILABLE: 'Not enough seats are available'
    };
    if (known.message in messages) {
      res.status(known.status ?? 400).json({ error: messages[known.message] });
      return;
    }
    next(error);
  }
});

export default router;

