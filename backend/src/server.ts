import { createApp } from './app.js';
import { config } from './config.js';
import { getDb } from './db.js';

await getDb();
createApp().listen(config.port, () => {
  console.log(`Evently API listening on http://localhost:${config.port}`);
});

