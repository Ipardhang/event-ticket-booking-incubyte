import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import type { Role, UserRecord } from '../types.js';

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 12);
}

export async function comparePassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export function createToken(user: UserRecord): string {
  return jwt.sign({ sub: user.id, name: user.name, email: user.email, role: user.role }, config.jwtSecret, {
    expiresIn: '2h'
  });
}

export function verifyToken(token: string): { sub: number; name: string; email: string; role: Role } {
  return jwt.verify(token, config.jwtSecret) as unknown as { sub: number; name: string; email: string; role: Role };
}

