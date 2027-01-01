ALTER TABLE accounts ADD COLUMN credential_version integer NOT NULL DEFAULT 0;
ALTER TABLE accounts ADD COLUMN recovery_hash text;
ALTER TABLE accounts ADD COLUMN recovery_expires_at bigint;
ALTER TABLE demo_sessions ADD COLUMN credential_version integer NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN student_code text;
CREATE UNIQUE INDEX students_code_unique ON students(student_code);
