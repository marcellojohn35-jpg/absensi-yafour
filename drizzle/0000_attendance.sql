CREATE TABLE attendance (
  student_id INTEGER NOT NULL CHECK(student_id BETWEEN 1 AND 8),
  day TEXT NOT NULL,
  time TEXT NOT NULL,
  status TEXT NOT NULL CHECK(status IN ('Hadir','Terlambat')),
  PRIMARY KEY(student_id, day)
);
--> statement-breakpoint
CREATE TABLE approval_decisions (
  request_id INTEGER PRIMARY KEY CHECK(request_id IN (1,2)),
  decision TEXT NOT NULL CHECK(decision IN ('Disetujui','Ditolak'))
);
