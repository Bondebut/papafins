CREATE TABLE languages (code TEXT PRIMARY KEY, name_th TEXT NOT NULL, name_en TEXT NOT NULL, native TEXT NOT NULL);
INSERT INTO languages VALUES ('en','อังกฤษ','English','English'),('th','ไทย','Thai','ไทย');

CREATE TABLE genres (slug TEXT PRIMARY KEY, name_th TEXT NOT NULL, name_en TEXT NOT NULL, pos INTEGER NOT NULL);
INSERT INTO genres VALUES ('mystery','ลึกลับ','Mystery',1),('romance','โรแมนติก','Romance',2),('drama','ดราม่า','Drama',3),
 ('thriller','ระทึกขวัญ','Thriller',4),('comedy','ตลก','Comedy',5),('fantasy','แฟนตาซี','Fantasy',6),('action','แอ็กชัน','Action',7),('horror','สยองขวัญ','Horror',8);

CREATE TABLE series (
  id INTEGER PRIMARY KEY, slug TEXT NOT NULL UNIQUE,
  title_th TEXT NOT NULL, title_en TEXT NOT NULL,
  synopsis_th TEXT NOT NULL DEFAULT '', synopsis_en TEXT NOT NULL DEFAULT '',
  warning_th TEXT NOT NULL DEFAULT '', warning_en TEXT NOT NULL DEFAULT '',
  genres TEXT NOT NULL DEFAULT '[]', cover TEXT,
  orig_lang TEXT NOT NULL DEFAULT 'en' REFERENCES languages(code),
  ai_made INTEGER NOT NULL DEFAULT 1, featured INTEGER NOT NULL DEFAULT 0, pos INTEGER NOT NULL DEFAULT 0,
  published_at TEXT, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);

-- live_version คือชุดไฟล์ที่ผู้ชมเห็น draft_version คือชุดที่ทีมงานกำลังเตรียม
CREATE TABLE episodes (
  id INTEGER PRIMARY KEY, series_id INTEGER NOT NULL REFERENCES series(id),
  number INTEGER NOT NULL, title_th TEXT NOT NULL DEFAULT '', title_en TEXT NOT NULL DEFAULT '',
  live_version INTEGER, draft_version INTEGER, last_version INTEGER NOT NULL DEFAULT 0, published_at TEXT,
  UNIQUE (series_id, number)
);

CREATE TABLE versions (
  episode_id INTEGER NOT NULL REFERENCES episodes(id) ON DELETE CASCADE, version INTEGER NOT NULL,
  duration REAL NOT NULL, renditions TEXT NOT NULL, ai_tool TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (episode_id, version)
);

CREATE TABLE tracks (
  episode_id INTEGER NOT NULL, version INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('audio','subs')), lang TEXT NOT NULL REFERENCES languages(code),
  status TEXT NOT NULL DEFAULT 'review' CHECK (status IN ('review','ready','published')),
  tool TEXT NOT NULL DEFAULT '', reviewer TEXT NOT NULL DEFAULT '',
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
  PRIMARY KEY (episode_id, version, kind, lang),
  FOREIGN KEY (episode_id, version) REFERENCES versions(episode_id, version) ON DELETE CASCADE
);

-- นับรวมรายวัน ไม่เก็บ IP หรือรหัสผู้ชม
CREATE TABLE stats (
  day TEXT NOT NULL, episode_id INTEGER NOT NULL, lang TEXT NOT NULL,
  plays INTEGER NOT NULL DEFAULT 0, completes INTEGER NOT NULL DEFAULT 0, errors INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, episode_id, lang)
);
CREATE TABLE error_window (bucket INTEGER PRIMARY KEY, errors INTEGER NOT NULL DEFAULT 0, plays INTEGER NOT NULL DEFAULT 0);

CREATE TABLE reports (
  id INTEGER PRIMARY KEY, episode_id INTEGER NOT NULL, kind TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', lang TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now'))
);
CREATE INDEX reports_status ON reports(status, id DESC);
