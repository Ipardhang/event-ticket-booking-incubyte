import request from 'supertest';
import bcrypt from 'bcryptjs';
import { beforeAll, beforeEach, afterAll, describe, expect, it } from 'vitest';

process.env.DATABASE_FILE = ':memory:';
process.env.JWT_SECRET = 'test-secret';

const { createApp } = await import('../src/app.js');
const { getDb, closeDb } = await import('../src/db.js');
const { hashPassword } = await import('../src/utils/auth.js');
const app = createApp();

let userToken = '';
let adminToken = '';
let eventId = 0;

async function login(email: string, password: string) {
  const response = await request(app).post('/api/auth/login').send({ email, password });
  return response.body.token as string;
}

async function createEvent(overrides: Record<string, unknown> = {}) {
  const response = await request(app).post('/api/events').set('Authorization', `Bearer ${adminToken}`).send({
    event_code: `EVT-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    name: 'Test Concert',
    venue: 'Test Arena',
    category: 'concert',
    starts_at: new Date(Date.now() + 86400000).toISOString(),
    ticket_price: 100,
    seats_available: 10,
    ...overrides
  });
  eventId = response.body.event.id;
  return response;
}

beforeAll(async () => {
  const db = await getDb();
  await db.run('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)', 'Admin', 'admin@test.com', await hashPassword('test-admin-password'), 'admin', new Date().toISOString());
  adminToken = await login('admin@test.com', 'test-admin-password');
});

beforeEach(async () => {
  const db = await getDb();
  await db.exec('DELETE FROM bookings; DELETE FROM events; DELETE FROM users WHERE role = \'user\';');
  await db.run('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)', 'A User', 'user@test.com', await hashPassword('Password@123'), 'user', new Date().toISOString());
  userToken = await login('user@test.com', 'Password@123');
  adminToken = await login('admin@test.com', 'test-admin-password');
});

afterAll(async () => closeDb());

describe('authentication', () => {
  it('registers a user and returns a JWT', async () => {
    const response = await request(app).post('/api/auth/register').send({ name: 'New Person', email: 'new@test.com', password: 'Password@123' });
    expect(response.status).toBe(201);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.user.email).toBe('new@test.com');
  });

  it('rejects duplicate email addresses', async () => {
    const response = await request(app).post('/api/auth/register').send({ name: 'Duplicate', email: 'user@test.com', password: 'Password@123' });
    expect(response.status).toBe(409);
  });
});

describe('event administration', () => {
  it('allows admins to create events and rejects duplicate event codes', async () => {
    const first = await createEvent({ event_code: 'UNIQUE-1' });
    const duplicate = await request(app).post('/api/events').set('Authorization', `Bearer ${adminToken}`).send({
      event_code: 'UNIQUE-1', name: 'Another', venue: 'Venue', category: 'theatre',
      starts_at: new Date(Date.now() + 86400000).toISOString(), ticket_price: 50, seats_available: 5
    });
    expect(first.status).toBe(201);
    expect(duplicate.status).toBe(409);
  });

  it('prevents normal users from managing events', async () => {
    const response = await request(app).post('/api/events').set('Authorization', `Bearer ${userToken}`).send({});
    expect(response.status).toBe(403);
  });
});

describe('booking business rules', () => {
  it('books tickets, decrements seats, and preserves the booking total', async () => {
    await createEvent({ ticket_price: 250, seats_available: 4 });
    const booking = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 2 });
    expect(booking.status).toBe(201);
    expect(booking.body.booking.total_price).toBe(500);
    const events = await request(app).get('/api/events').set('Authorization', `Bearer ${userToken}`);
    expect(events.body.events[0].seats_available).toBe(2);
  });

  it('stores selected seats and prevents booking an occupied seat', async () => {
    await createEvent({ seats_available: 5 });
    const first = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 2, seats: ['A1', 'A2'] });
    expect(first.status).toBe(201);
    expect(JSON.parse(first.body.booking.selected_seats)).toEqual(['A1', 'A2']);
    const second = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 1, seats: ['A2'] });
    expect(second.status).toBe(409);
    expect(second.body.error).toMatch(/selected seats/i);
  });

  it('rejects bookings that exceed available seats without changing seats', async () => {
    await createEvent({ seats_available: 2 });
    const booking = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 3 });
    expect(booking.status).toBe(409);
    const events = await request(app).get('/api/events').set('Authorization', `Bearer ${userToken}`);
    expect(events.body.events[0].seats_available).toBe(2);
  });

  it('rejects past events', async () => {
    await createEvent({ starts_at: new Date(Date.now() - 1000).toISOString() });
    const booking = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 1 });
    expect(booking.status).toBe(409);
  });

  it('allows the owner to cancel once and restores seats', async () => {
    await createEvent({ seats_available: 5 });
    const booking = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 2 });
    const cancelled = await request(app).post(`/api/bookings/${booking.body.booking.id}/cancel`).set('Authorization', `Bearer ${userToken}`);
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.booking.status).toBe('cancelled');
    const repeated = await request(app).post(`/api/bookings/${booking.body.booking.id}/cancel`).set('Authorization', `Bearer ${userToken}`);
    expect(repeated.status).toBe(409);
    const events = await request(app).get('/api/events').set('Authorization', `Bearer ${userToken}`);
    expect(events.body.events[0].seats_available).toBe(5);
  });

  it('prevents a different user from cancelling the booking', async () => {
    await createEvent();
    const booking = await request(app).post(`/api/events/${eventId}/book`).set('Authorization', `Bearer ${userToken}`).send({ tickets: 1 });
    const db = await getDb();
    await db.run('INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)', 'Other', 'other@test.com', await bcrypt.hash('Password@123', 12), 'user', new Date().toISOString());
    const otherToken = await login('other@test.com', 'Password@123');
    const response = await request(app).post(`/api/bookings/${booking.body.booking.id}/cancel`).set('Authorization', `Bearer ${otherToken}`);
    expect(response.status).toBe(403);
  });
});

