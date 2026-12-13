# Test Report

Command executed:

```bash
cd backend
npm test
```

Result: **PASS**

- Test files: 1 passed
- Tests: 10 passed, 0 failed
- Coverage areas: registration, duplicate accounts, JWT login, admin authorization, unique event codes, booking totals, seat validation, selected-seat collision protection, past-event protection, cancellation restoration, repeated cancellation protection, and booking ownership.

Production builds also passed:

```bash
cd backend && npm run build
cd frontend && npm run build
```

