// Package database owns SQLite connections, site settings and schema migrations.

package database

import (
	"context"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"time"

	_ "modernc.org/sqlite"
)

// SiteSettings is the public, non-personal configuration consumed by React.
type SiteSettings struct {
	BackgroundCycleSeconds  int  `json:"backgroundCycleSeconds"`
	BackgroundMotionEnabled bool `json:"backgroundMotionEnabled"`
}

func Open(path string) (*sql.DB, error) {
	if path == "" {
		return nil, fmt.Errorf("empty database path")
	}
	if path != ":memory:" {
		if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
			return nil, fmt.Errorf("create database directory: %w", err)
		}
	}
	db, err := sql.Open("sqlite", path)
	if err != nil {
		return nil, err
	}
	// A single connection keeps connection-level PRAGMAs consistent.
	db.SetMaxOpenConns(1)
	db.SetMaxIdleConns(1)
	ctx, cancel := context.WithTimeout(context.Background(), 15*time.Second)
	defer cancel()
	for _, stmt := range []string{
		"PRAGMA foreign_keys = ON",
		"PRAGMA busy_timeout = 5000",
		"PRAGMA journal_mode = WAL",
	} {
		if _, err = db.ExecContext(ctx, stmt); err != nil {
			db.Close()
			return nil, fmt.Errorf("configure SQLite: %w", err)
		}
	}
	if err = migrate(ctx, db); err != nil {
		db.Close()
		return nil, fmt.Errorf("migrate SQLite: %w", err)
	}
	return db, nil
}

// migrate is idempotent, atomic, and preserves existing settings on restart.
func migrate(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for _, stmt := range []string{
		"CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)",
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (1)",
		`CREATE TABLE IF NOT EXISTS site_settings (
      id INTEGER PRIMARY KEY CHECK (id = 1),
      background_cycle_seconds INTEGER NOT NULL CHECK (typeof(background_cycle_seconds) = 'integer' AND background_cycle_seconds BETWEEN 30 AND 300),
      background_motion_enabled INTEGER NOT NULL CHECK (background_motion_enabled IN (0, 1))
    )`,
		"INSERT OR IGNORE INTO site_settings (id, background_cycle_seconds, background_motion_enabled) VALUES (1, 96, 1)",
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (2)",
		`CREATE TABLE IF NOT EXISTS students (
    reboot_id INTEGER PRIMARY KEY CHECK(reboot_id > 0),
    login TEXT NOT NULL,
    added_by INTEGER NOT NULL,
    added_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
  )`,
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (3)",
		`CREATE TABLE IF NOT EXISTS labs (
          id INTEGER PRIMARY KEY,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          theme TEXT NOT NULL,
          revision INTEGER NOT NULL DEFAULT 1
        )`,
		`CREATE TABLE IF NOT EXISTS lab_members (
          lab_id INTEGER NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
          student_id INTEGER NOT NULL REFERENCES students(reboot_id) ON DELETE CASCADE,
          PRIMARY KEY(lab_id, student_id)
        )`,
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (4)",
		`CREATE TABLE IF NOT EXISTS lab_maps (
          lab_id INTEGER PRIMARY KEY REFERENCES labs(id) ON DELETE CASCADE,
          branches TEXT NOT NULL
        )`,
		`CREATE TABLE IF NOT EXISTS lab_winners (
          lab_id INTEGER NOT NULL,
          project TEXT NOT NULL,
          student_id INTEGER NOT NULL,
          PRIMARY KEY (lab_id,project),
          FOREIGN KEY(lab_id,student_id) REFERENCES lab_members(lab_id,student_id) ON DELETE CASCADE
        )`,
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (5)",
		`CREATE TABLE IF NOT EXISTS student_groups (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          name TEXT NOT NULL UNIQUE COLLATE NOCASE,
          revision INTEGER NOT NULL DEFAULT 1
        )`,
		`CREATE TABLE IF NOT EXISTS group_members (
          group_id INTEGER NOT NULL REFERENCES student_groups(id) ON DELETE CASCADE,
          student_id INTEGER NOT NULL REFERENCES students(reboot_id) ON DELETE CASCADE,
          PRIMARY KEY(group_id, student_id)
        )`,
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (6)",
		`CREATE TABLE IF NOT EXISTS lab_events (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          lab_id INTEGER NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
          organizer INTEGER NOT NULL,
          title TEXT NOT NULL,
          starts INTEGER NOT NULL,
          ends INTEGER NOT NULL,
          location TEXT NOT NULL,
          note TEXT NOT NULL,
          revision INTEGER NOT NULL DEFAULT 1
        )`,
		"CREATE INDEX IF NOT EXISTS lab_events_lab ON lab_events(lab_id)",
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (7)",
		`CREATE TABLE IF NOT EXISTS lab_posts (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          lab_id INTEGER NOT NULL REFERENCES labs(id) ON DELETE CASCADE,
          kind TEXT NOT NULL,
          author TEXT NOT NULL,
          created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          due TEXT NOT NULL,
          filename TEXT NOT NULL,
          media TEXT NOT NULL,
          content BLOB
        )`,
		"CREATE INDEX IF NOT EXISTS lab_posts_feed ON lab_posts(lab_id,id)",
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (8)",
		`CREATE TABLE IF NOT EXISTS submissions (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          task_id INTEGER NOT NULL REFERENCES lab_posts(id) ON DELETE CASCADE,
          student_id INTEGER NOT NULL REFERENCES students(reboot_id) ON DELETE CASCADE,
          created TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ','now')),
          body TEXT NOT NULL,
          filename TEXT NOT NULL,
          media TEXT NOT NULL,
          content BLOB,
          reviewed TEXT,
          grade REAL CHECK(grade BETWEEN 0 AND 100),
          feedback TEXT NOT NULL DEFAULT '',
          UNIQUE(task_id,student_id),
          CHECK(body<>'' OR length(content)>0 AND content IS NOT NULL)
        )`,
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (9)",
		`CREATE TABLE IF NOT EXISTS post_images (
          post_id INTEGER NOT NULL REFERENCES lab_posts(id) ON DELETE CASCADE,
          position INTEGER NOT NULL,
          media TEXT NOT NULL,
          content BLOB NOT NULL,
          PRIMARY KEY(post_id,position)
        )`,
		"INSERT OR IGNORE INTO schema_migrations (version) VALUES (10)",
	} {
		if _, err := tx.ExecContext(ctx, stmt); err != nil {
			return err
		}
	}
	return tx.Commit()
}

func ReadSiteSettings(ctx context.Context, db *sql.DB) (SiteSettings, error) {
	var settings SiteSettings
	var motion int
	err := db.QueryRowContext(ctx, "SELECT background_cycle_seconds, background_motion_enabled FROM site_settings WHERE id = 1").Scan(&settings.BackgroundCycleSeconds, &motion)
	if err != nil {
		return SiteSettings{}, err
	}
	settings.BackgroundMotionEnabled = motion == 1
	return settings, nil
}
