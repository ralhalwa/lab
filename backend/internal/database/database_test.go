package database_test

import (
	"context"
	"database/sql"
	"path/filepath"
	"testing"

	"lab.local/backend/internal/database"
)

func TestSiteSettingsPersistAfterRestart(t *testing.T) {
	path := filepath.Join(t.TempDir(), "lab.db")
	db, err := database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defaults, err := database.ReadSiteSettings(context.Background(), db)
	if err != nil || defaults.BackgroundCycleSeconds != 96 || !defaults.BackgroundMotionEnabled {
		t.Fatalf("default settings = %+v, err=%v", defaults, err)
	}
	if _, err := db.Exec("UPDATE site_settings SET background_cycle_seconds=144, background_motion_enabled=0 WHERE id=1"); err != nil {
		t.Fatal(err)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	db, err = database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	persisted, err := database.ReadSiteSettings(context.Background(), db)
	if err != nil || persisted.BackgroundCycleSeconds != 144 || persisted.BackgroundMotionEnabled {
		t.Fatalf("persisted settings = %+v, err=%v", persisted, err)
	}
	var count int
	if err := db.QueryRow("SELECT count(*) FROM schema_migrations WHERE version IN (1,2)").Scan(&count); err != nil || count != 2 {
		t.Fatalf("migration count=%d, err=%v", count, err)
	}
	if _, err := db.Exec("UPDATE site_settings SET background_cycle_seconds=1 WHERE id=1"); err == nil {
		t.Fatal("invalid animation speed was accepted")
	}
}

func TestVersionOneDatabaseIsMigrated(t *testing.T) {
	path := filepath.Join(t.TempDir(), "old.db")
	old, err := sql.Open("sqlite", path)
	if err != nil {
		t.Fatal(err)
	}
	if _, err = old.Exec("CREATE TABLE schema_migrations (version INTEGER PRIMARY KEY, applied_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP); INSERT INTO schema_migrations(version) VALUES (1)"); err != nil {
		t.Fatal(err)
	}
	if err := old.Close(); err != nil {
		t.Fatal(err)
	}
	db, err := database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	settings, err := database.ReadSiteSettings(context.Background(), db)
	if err != nil || settings.BackgroundCycleSeconds != 96 {
		t.Fatalf("settings = %+v, err=%v", settings, err)
	}
}
