import fs from 'node:fs';
import path from 'node:path';
import sqlite3 from 'sqlite3';
import { open, type Database } from 'sqlite';
import { config } from './config.js';

export type AppDatabase = Database<sqlite3.Database, sqlite3.Statement>;

let database: AppDatabase | undefined;

export async function getDb(): Promise<AppDatabase> {
  if (!database) {
    fs.mkdirSync(path.dirname(config.databaseFile), { recursive: true });
    database = await open({ filename: config.databaseFile, driver: sqlite3.Database });
    await database.exec('PRAGMA foreign_keys = ON;');
    await migrate(database);
  }
  return database;
}

export async function migrate(db: AppDatabase): Promise<void> {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT NOT NULL COLLATE NOCASE UNIQUE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_code TEXT NOT NULL COLLATE NOCASE UNIQUE,
      name TEXT NOT NULL,
      venue TEXT NOT NULL,
      category TEXT NOT NULL,
      starts_at TEXT NOT NULL,
      ticket_price REAL NOT NULL CHECK (ticket_price >= 0),
      seats_available INTEGER NOT NULL CHECK (seats_available >= 0),
      total_seats INTEGER NOT NULL DEFAULT 0 CHECK (total_seats >= 0),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS bookings (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users(id),
      event_id INTEGER NOT NULL REFERENCES events(id),
      tickets INTEGER NOT NULL CHECK (tickets >= 1),
      total_price REAL NOT NULL CHECK (total_price >= 0),
      selected_seats TEXT NOT NULL DEFAULT '[]',
      booked_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled'))
    );

    CREATE INDEX IF NOT EXISTS idx_events_starts_at ON events(starts_at);
    CREATE INDEX IF NOT EXISTS idx_bookings_user_id ON bookings(user_id);
  `);

  // Keep databases created before seat selection was introduced compatible.
  try { await db.exec("ALTER TABLE events ADD COLUMN total_seats INTEGER NOT NULL DEFAULT 0"); } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('duplicate column')) throw error;
  }
  try { await db.exec("ALTER TABLE bookings ADD COLUMN selected_seats TEXT NOT NULL DEFAULT '[]'"); } catch (error) {
    if (!(error instanceof Error) || !error.message.includes('duplicate column')) throw error;
  }
  await db.run('UPDATE events SET total_seats = seats_available WHERE total_seats = 0');
}

export async function closeDb(): Promise<void> {
  if (database) {
    await database.close();
    database = undefined;
  }
}

