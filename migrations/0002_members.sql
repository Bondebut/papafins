-- สมาชิก แพ็กเกจ และการรับเงิน เวลาทั้งหมดเป็นวินาที unix
-- ตอนที่เลขเกิน free_eps เป็นของสมาชิก และเริ่มล็อกเมื่อมีแพ็กเกจที่เปิดขายอย่างน้อยหนึ่งรายการ
ALTER TABLE series ADD COLUMN free_eps INTEGER NOT NULL DEFAULT 1;

-- เลขผู้ใช้ไม่ใช้ซ้ำหลังลบบัญชี member_until คำนวณใหม่จาก payments เสมอ sub มีค่าเฉพาะช่วงที่ยังผูกบัตรอยู่
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL UNIQUE, pass TEXT NOT NULL,
  member_until INTEGER NOT NULL DEFAULT 0, renews INTEGER NOT NULL DEFAULT 0,
  customer TEXT UNIQUE, sub TEXT, checked_at INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (unixepoch())
);

-- เก็บเฉพาะค่าแฮชของโทเค็น
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE resets (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at INTEGER NOT NULL);

-- ราคาเป็นสตางค์
CREATE TABLE plans (
  id INTEGER PRIMARY KEY, name_th TEXT NOT NULL, name_en TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price >= 1000), months INTEGER NOT NULL CHECK (months BETWEEN 1 AND 12),
  active INTEGER NOT NULL DEFAULT 0
);

-- บัญชีรายการรับเงิน ลบบัญชีผู้ใช้แล้วรายการยังอยู่โดยไม่ผูกกับใคร
-- until คือรอบที่บัตรจ่ายถึงวันนั้น ถ้าเป็น 0 ให้ต่อจากวันหมดอายุเดิมไป months เดือน
CREATE TABLE payments (
  id INTEGER PRIMARY KEY, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, plan_id INTEGER REFERENCES plans(id),
  via TEXT NOT NULL CHECK (via IN ('staff','test','stripe')), method TEXT NOT NULL DEFAULT '', ref TEXT NOT NULL UNIQUE,
  amount INTEGER NOT NULL DEFAULT 0, months INTEGER NOT NULL DEFAULT 0, until INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','void','closed')),
  note TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL DEFAULT (unixepoch()), paid_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX payments_user ON payments(user_id, status);
CREATE INDEX payments_status ON payments(status, id DESC);
