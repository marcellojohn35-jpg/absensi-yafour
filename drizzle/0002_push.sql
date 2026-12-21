CREATE TABLE push_subscriptions (
 endpoint TEXT PRIMARY KEY NOT NULL,
 owner_id TEXT NOT NULL,
 account_id TEXT NOT NULL,
 student_id INTEGER NOT NULL,
 created_at INTEGER NOT NULL,
 last_test INTEGER NOT NULL DEFAULT 0,
 last_status TEXT NOT NULL DEFAULT 'registered'
);
--> statement-breakpoint
CREATE INDEX push_student_idx ON push_subscriptions(student_id);
