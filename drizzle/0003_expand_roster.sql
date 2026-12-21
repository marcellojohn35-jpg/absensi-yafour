CREATE TABLE attendance_new (
  student_id INTEGER NOT NULL CHECK(student_id BETWEEN 1 AND 458),
  day TEXT NOT NULL,
  time TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Hadir','Terlambat')),
  PRIMARY KEY(student_id, day)
);
--> statement-breakpoint
INSERT INTO attendance_new SELECT student_id, day, time, status FROM attendance;
--> statement-breakpoint
DROP TABLE attendance;
--> statement-breakpoint
ALTER TABLE attendance_new RENAME TO attendance;
--> statement-breakpoint
CREATE INDEX attendance_day_idx ON attendance(day,student_id);
