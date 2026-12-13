import type { NextFunction, Request, Response } from 'express';
import { verifyToken } from '../utils/auth.js';
import type { Role } from '../types.js';

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: number; name: string; email: string; role: Role };
    }
  }
}

export function requireAuth(req: Request, res: Response, next: NextFunction): void {
  const header = req.header('authorization');
  if (!header?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token is required' });
    return;
  }

  try {
    const token = header.slice('Bearer '.length);
    const payload = verifyToken(token);
    req.auth = { userId: Number(payload.sub), name: payload.name, email: payload.email, role: payload.role };
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
}

export function requireAdmin(req: Request, res: Response, next: NextFunction): void {
  if (req.auth?.role !== 'admin') {
    res.status(403).json({ error: 'Admin access is required' });
    return;
  }
  next();
}

