# Evently - Event Ticket Booking System

Evently is a full-stack event ticket booking application built for the Incubyte TDD assessment. It supports JWT authentication, role-based admin management, event discovery, BookMyShow-style seat selection, event detail modals, ticket booking, booking cancellation, SQLite persistence, and a responsive React/Tailwind interface.

## Technology

- Backend: Node.js, TypeScript, Express, SQLite, JWT, bcrypt
- Frontend: React, TypeScript, Vite, Tailwind CSS
- Testing: Vitest, Supertest

## Project structure

```text
backend/   Express REST API, database schema, seed data, integration tests
frontend/  React single-page application
prompts/   Unedited AI conversation exports used during development
```

## Run locally

Prerequisite: Node.js 20+ and npm.

### Backend

```bash
cd backend
npm install
cp .env.example .env
ADMIN_EMAIL=admin@evently.dev ADMIN_PASSWORD='choose-a-private-password' npm run db:seed
npm run dev
```

The API runs at `http://localhost:4000`.

The seed command creates the admin account using the private `ADMIN_EMAIL` and `ADMIN_PASSWORD` values supplied in your terminal. Do not commit these values.

### Frontend

Open another terminal:

```bash
cd frontend
npm install
npm run dev
```

The web application runs at `http://localhost:5173`.

### Test and build

```bash
cd backend
npm test
npm run test:coverage
npm run build

cd ../frontend
npm run build
```

## API overview

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/register` | Public |
| POST | `/api/auth/login` | Public |
| GET | `/api/events` | Authenticated |
| GET | `/api/events/search` | Authenticated |
| GET | `/api/events/:id/seats` | Authenticated |
| POST | `/api/events` | Admin |
| PUT | `/api/events/:id` | Admin |
| DELETE | `/api/events/:id` | Admin |
| POST | `/api/events/:id/book` | Authenticated |
| POST | `/api/events/:id/add-seats` | Admin |
| GET | `/api/bookings/me` | Authenticated |
| POST | `/api/bookings/:id/cancel` | Booking owner |

## Business rules implemented

- Event codes are unique.
- Ticket quantities are whole numbers greater than zero.
- A booking cannot exceed the current seat count.
- Past or already-started events cannot be booked.
- Booking totals preserve the ticket price at booking time.
- Only the booking owner can cancel a booking, and only before the event starts.
- Cancellation is idempotency-safe: a cancelled booking cannot be cancelled again.
- Cancellation restores the tickets to the event seat count.
- Selected seats are stored with each booking and cannot be reserved twice.
- Admin-only event management is protected by JWT role checks.

## TDD and Git workflow

The backend tests describe authentication, event-code uniqueness, booking validation, seat decrement, ownership protection, and cancellation restoration. The intended commit sequence is:

1. Add failing business-rule tests.
2. Implement the API until the tests pass.
3. Refactor validation, database access, and route handlers.
4. Add the frontend and documentation.

## My AI Usage

I used ChatGPT as an AI development assistant. I used it to break down the assessment, propose a maintainable full-stack structure, draft initial test cases, explain API and database decisions, review edge cases, and help debug build or test failures. I manually reviewed the generated code, adjusted validation and transaction logic, ran the test suite, and made the final implementation decisions. AI accelerated repetitive work, but I remained responsible for understanding, testing, and verifying the code.

## Prompts and transparency

Before submission, add the complete, unedited AI conversation export(s) used for this assessment to the `prompts/` directory. Credentials, personal information, and local machine paths may be redacted if needed. The placeholder instructions in that folder must be replaced or accompanied by the actual exports.

## Submission checklist

- [ ] Add screenshots to `screenshots/` and link them here.
- [ ] Export every AI conversation into `prompts/` without summarising it.
- [ ] Run `npm test` and save the output as a test report.
- [ ] Review the Git history and keep descriptive commits.
- [ ] Create a fresh public repository or Git bundle.

