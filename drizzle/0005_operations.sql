ALTER TABLE attendance ADD COLUMN scanner_id TEXT;
--> statement-breakpoint
CREATE TABLE attendance_corrections (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 student_id INTEGER NOT NULL REFERENCES students(id),
 day TEXT NOT NULL,
 time TEXT NOT NULL,
 status TEXT NOT NULL CHECK(status IN ('Hadir','Terlambat','Izin','Sakit','Alpa')),
 reason TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX correction_lookup ON attendance_corrections(student_id,day,id DESC);
--> statement-breakpoint
CREATE VIEW effective_attendance AS
 SELECT c.student_id,c.day,c.time,c.status FROM attendance_corrections c
 WHERE c.id=(SELECT MAX(x.id) FROM attendance_corrections x WHERE x.student_id=c.student_id AND x.day=c.day)
 UNION ALL SELECT a.student_id,a.day,a.time,a.status FROM attendance a
 WHERE NOT EXISTS (SELECT 1 FROM attendance_corrections c WHERE c.student_id=a.student_id AND c.day=a.day);
--> statement-breakpoint
CREATE TABLE holiday_changes (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 day TEXT NOT NULL,
 closed INTEGER NOT NULL CHECK(closed IN (0,1)),
 reason TEXT NOT NULL,
 actor_id TEXT NOT NULL,
 created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX holiday_lookup ON holiday_changes(day,id DESC);
--> statement-breakpoint
CREATE VIEW school_holidays AS SELECT h.day,h.closed,h.reason FROM holiday_changes h
 WHERE h.id=(SELECT MAX(x.id) FROM holiday_changes x WHERE x.day=h.day);
