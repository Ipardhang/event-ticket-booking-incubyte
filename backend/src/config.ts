import 'dotenv/config';
import path from 'node:path';

export const config = {
  port: Number(process.env.PORT ?? 4000),
  jwtSecret: process.env.JWT_SECRET ?? 'development-only-secret-change-me',
  databaseFile: process.env.DATABASE_FILE === ':memory:'
    ? ':memory:'
    : path.resolve(process.cwd(), process.env.DATABASE_FILE ?? './data/evently.db')
};

