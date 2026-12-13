import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import { comparePassword, createToken, hashPassword } from '../utils/auth.js';
import type { UserRecord } from '../types.js';

const router = Router();
const credentials = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(160),
  password: z.string().min(8).max(100)
});
const loginCredentials = credentials.omit({ name: true });

function publicUser(user: UserRecord) {
  return { id: user.id, name: user.name, email: user.email, role: user.role };
}

router.post('/register', async (req, res, next) => {
  try {
    const input = credentials.parse(req.body);
    const db = await getDb();
    const existing = await db.get<UserRecord>('SELECT id FROM users WHERE email = ?', input.email);
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists' });
      return;
    }
    const result = await db.run(
      'INSERT INTO users (name, email, password_hash, role, created_at) VALUES (?, ?, ?, ?, ?)',
      input.name,
      input.email.toLowerCase(),
      await hashPassword(input.password),
      'user',
      new Date().toISOString()
    );
    const user: UserRecord = { id: result.lastID!, name: input.name, email: input.email.toLowerCase(), role: 'user' };
    res.status(201).json({ user: publicUser(user), token: createToken(user) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid registration data', details: error.flatten().fieldErrors });
      return;
    }
    next(error);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const input = loginCredentials.parse(req.body);
    const db = await getDb();
    const row = await db.get<UserRecord & { password_hash: string }>(
      'SELECT id, name, email, role, password_hash FROM users WHERE email = ?',
      input.email.toLowerCase()
    );
    if (!row || !(await comparePassword(input.password, row.password_hash))) {
      res.status(401).json({ error: 'Invalid email or password' });
      return;
    }
    const user: UserRecord = { id: row.id, name: row.name, email: row.email, role: row.role };
    res.json({ user: publicUser(user), token: createToken(user) });
  } catch (error) {
    if (error instanceof z.ZodError) {
      res.status(400).json({ error: 'Invalid login data', details: error.flatten().fieldErrors });
      return;
    }
    next(error);
  }
});

export default router;

