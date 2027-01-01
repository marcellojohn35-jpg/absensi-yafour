CREATE TABLE guardian_codes(code_hash TEXT PRIMARY KEY,student_id INTEGER NOT NULL,expires_at BIGINT NOT NULL,used_at BIGINT);
CREATE TABLE guardian_devices(id TEXT PRIMARY KEY,token_hash TEXT NOT NULL UNIQUE,student_id INTEGER NOT NULL,endpoint TEXT NOT NULL UNIQUE,label TEXT NOT NULL,created_at BIGINT NOT NULL,last_test BIGINT NOT NULL DEFAULT 0,last_status TEXT NOT NULL DEFAULT 'registered');
CREATE INDEX guardian_devices_student ON guardian_devices(student_id);
