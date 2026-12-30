BEGIN IMMEDIATE;
CREATE TABLE IF NOT EXISTS plus_codes (
  id TEXT PRIMARY KEY, verifier TEXT UNIQUE NOT NULL,
  expires INTEGER NOT NULL, max_uses INTEGER NOT NULL CHECK(max_uses BETWEEN 1 AND 100),
  disabled INTEGER DEFAULT 0 CHECK(disabled IN (0,1))
);
CREATE TABLE IF NOT EXISTS plus_invites (
  code_id TEXT REFERENCES plus_codes(id), user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY(code_id,user_id)
);
CREATE TABLE IF NOT EXISTS plus_orders (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code_id TEXT REFERENCES plus_codes(id),
  amount INTEGER NOT NULL CHECK((amount=10000 AND code_id IS NULL) OR (amount=0 AND code_id IS NOT NULL)),
  status TEXT NOT NULL CHECK(status IN ('pending','paid','failed','refunded','complimentary')),
  created INTEGER NOT NULL, activated INTEGER, expires INTEGER,
  UNIQUE(user_id,code_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS plus_pending ON plus_orders(user_id) WHERE status='pending';
CREATE INDEX IF NOT EXISTS plus_owner ON plus_orders(user_id,expires);
CREATE TABLE IF NOT EXISTS plus_events (
  id TEXT PRIMARY KEY, order_id TEXT NOT NULL REFERENCES plus_orders(id) ON DELETE CASCADE,
  outcome TEXT NOT NULL, received INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS plus_entries (
  user_id TEXT REFERENCES users(id) ON DELETE CASCADE, item TEXT NOT NULL,
  content TEXT NOT NULL, updated INTEGER NOT NULL, PRIMARY KEY(user_id,item)
);
CREATE TABLE IF NOT EXISTS plus_finance (
  id INTEGER PRIMARY KEY CHECK(id=1), costs INTEGER NOT NULL CHECK(costs>=0),
  fees INTEGER NOT NULL CHECK(fees>=0), percentage INTEGER NOT NULL CHECK(percentage BETWEEN 0 AND 100)
);
INSERT OR IGNORE INTO plus_finance VALUES (1,0,0,0);
COMMIT;
