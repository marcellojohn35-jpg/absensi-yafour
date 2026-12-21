CREATE TABLE students (
id INTEGER PRIMARY KEY AUTOINCREMENT,
name TEXT NOT NULL,
kelas TEXT NOT NULL,
active INTEGER NOT NULL DEFAULT 1 CHECK(active IN (0,1)),
token TEXT NOT NULL UNIQUE DEFAULT ('YF-' || lower(hex(randomblob(24))))
);
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (1,'Dina Pratama','X-1');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (2,'Raka Wijaya','XI-4');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (3,'Nadia Putri','XI-4');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (4,'Faris Aditya','XII-2');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (5,'Nala Sari','X-1');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (6,'Bayu Ramadhan','XI-4');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (7,'Alya Mutiara','XII-2');
--> statement-breakpoint
INSERT INTO students(id,name,kelas) VALUES (8,'Rian Saputra','X-1');
--> statement-breakpoint
WITH RECURSIVE seq(n) AS (SELECT 9 UNION ALL SELECT n+1 FROM seq WHERE n<458)
INSERT INTO students(id,name,kelas) SELECT n,printf('Siswa Demo %03d',n),CASE ((n-1)/4)%3 WHEN 0 THEN 'X' WHEN 1 THEN 'XI' ELSE 'XII' END || '-' || ((n-1)%4+1) FROM seq;
--> statement-breakpoint
CREATE TABLE accounts (
id TEXT PRIMARY KEY,role TEXT NOT NULL CHECK(role IN ('admin','guru','student','parent')),
student_id INTEGER REFERENCES students(id),salt TEXT NOT NULL,password_hash TEXT NOT NULL,
status TEXT NOT NULL CHECK(status IN ('pending','active','revoked')),must_change INTEGER NOT NULL DEFAULT 1,
created_at INTEGER NOT NULL,
CHECK((role IN ('student','parent') AND student_id IS NOT NULL) OR (role IN ('admin','guru') AND student_id IS NULL))
);
--> statement-breakpoint
CREATE TABLE schedule (weekday INTEGER PRIMARY KEY CHECK(weekday BETWEEN 0 AND 6),
enabled INTEGER NOT NULL CHECK(enabled IN (0,1)),cutoff TEXT NOT NULL);
--> statement-breakpoint
INSERT INTO schedule VALUES (0,0,'07:00'),(1,1,'07:00'),(2,1,'07:00'),(3,1,'07:00'),(4,1,'07:00'),(5,1,'07:00'),(6,0,'07:00');
--> statement-breakpoint
CREATE TABLE attendance_p0 (student_id INTEGER NOT NULL REFERENCES students(id), day TEXT NOT NULL,time TEXT NOT NULL,status TEXT NOT NULL CHECK(status IN ('Hadir','Terlambat')),PRIMARY KEY(student_id,day));
--> statement-breakpoint
INSERT INTO attendance_p0 SELECT student_id,day,time,status FROM attendance;
--> statement-breakpoint
DROP TABLE attendance;
--> statement-breakpoint
ALTER TABLE attendance_p0 RENAME TO attendance;
--> statement-breakpoint
CREATE INDEX attendance_day_idx ON attendance(day,student_id);
--> statement-breakpoint
DELETE FROM demo_sessions;
--> statement-breakpoint
DELETE FROM push_subscriptions;
--> statement-breakpoint
DELETE FROM demo_login_attempts;
