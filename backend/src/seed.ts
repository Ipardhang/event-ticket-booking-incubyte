import { getDb } from './db.js';
import { hashPassword } from './utils/auth.js';

const db = await getDb();
const adminEmail = process.env.ADMIN_EMAIL ?? 'admin@evently.dev';
const adminPassword = process.env.ADMIN_PASSWORD;
if (!adminPassword) {
  throw new Error('ADMIN_PASSWORD is required. Run with ADMIN_PASSWORD="your-private-password" npm run db:seed');
}
const passwordHash = await hashPassword(adminPassword);
await db.run(
  `INSERT INTO users (name, email, password_hash, role, created_at)
   VALUES (?, ?, ?, 'admin', ?)
   ON CONFLICT(email) DO UPDATE SET password_hash = excluded.password_hash, role = 'admin'`,
  'Evently Admin', adminEmail, passwordHash, new Date().toISOString()
);

const existing = await db.get<{ count: number }>('SELECT COUNT(*) AS count FROM events');
if (!existing?.count) {
  const sampleEvents = [
    ['EVT-101', 'Indie Waves Live', 'The Grand Arena', 'concert', '2027-02-14T19:30:00.000Z', 1499, 250],
    ['EVT-102', 'Future of Work Summit', 'Tech Park Convention Hall', 'conference', '2027-03-10T09:00:00.000Z', 2999, 500],
    ['EVT-103', 'City Football Finals', 'Riverside Stadium', 'sports', '2027-04-05T17:00:00.000Z', 899, 1000]
  ];
  for (const event of sampleEvents) {
    await db.run(
      'INSERT INTO events (event_code, name, venue, category, starts_at, ticket_price, seats_available, total_seats, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ...event, event[6], new Date().toISOString()
    );
  }
}
console.log(`Database seeded. Admin account: ${adminEmail}`);

