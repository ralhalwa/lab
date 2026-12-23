package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"
)

type lab struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Theme    string   `json:"theme"`
	Revision int      `json:"revision"`
	Members  []string `json:"members"`
}

func listLabs(w http.ResponseWriter, r *http.Request, db *sql.DB, s session) {
	rows, err := db.QueryContext(r.Context(), `
 SELECT l.id,l.name,l.theme,l.revision,u.login FROM labs l
 LEFT JOIN lab_members m ON m.lab_id=l.id
 LEFT JOIN students u ON u.reboot_id=m.student_id
 WHERE ? OR EXISTS (SELECT 1 FROM lab_members mine WHERE mine.lab_id=l.id AND mine.student_id=?)
 ORDER BY l.id DESC,u.login COLLATE NOCASE`, s.Admin, s.ID)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer rows.Close()
	labs := []lab{}
	for rows.Next() {
		var item lab
		var login sql.NullString
		if rows.Scan(&item.ID, &item.Name, &item.Theme, &item.Revision, &login) != nil {
			w.WriteHeader(503)
			return
		}
		if len(labs) == 0 || labs[len(labs)-1].ID != item.ID {
			item.Members = []string{}
			labs = append(labs, item)
		}
		last := &labs[len(labs)-1]
		if login.Valid {
			last.Members = append(last.Members, login.String)
		}
	}
	if rows.Err() != nil {
		w.WriteHeader(503)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(labs)
}

func saveLab(w http.ResponseWriter, r *http.Request, db *sql.DB) {
	var item lab
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&item) != nil {
		w.WriteHeader(400)
		return
	}
	item.Name = strings.TrimSpace(item.Name)
	if item.Name == "" || utf8.RuneCountInString(item.Name) > 48 || item.ID < 0 || item.Members == nil ||
		(item.Theme != "orbit" && item.Theme != "pulse" && item.Theme != "nova") {
		w.WriteHeader(400)
		return
	}
	ctx := r.Context()
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer tx.Rollback()
	// Check revision before replacing the membership so simultaneous edits cannot overwrite each other.
	if item.ID == 0 {
		err = tx.QueryRowContext(ctx, "INSERT INTO labs(name,theme) VALUES(?,?) ON CONFLICT(name) DO NOTHING RETURNING id", item.Name, item.Theme).Scan(&item.ID)
	} else {
		err = tx.QueryRowContext(ctx, `UPDATE labs SET name=?,theme=?,revision=revision+1
 WHERE id=? AND revision=? AND NOT EXISTS(SELECT 1 FROM labs WHERE name=? AND id<>?) RETURNING id`,
			item.Name, item.Theme, item.ID, item.Revision, item.Name, item.ID).Scan(&item.ID)
	}
	if err == sql.ErrNoRows {
		w.WriteHeader(409)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	// Retain unchanged memberships so editing a ticket preserves its winners.
	members, err := json.Marshal(item.Members)
	if err != nil {
		w.WriteHeader(400)
		return
	}
	if _, err = tx.ExecContext(ctx, `DELETE FROM lab_members WHERE lab_id=? AND student_id NOT IN
	(SELECT reboot_id FROM students JOIN json_each(?) ON students.login=json_each.value)`, item.ID, string(members)); err != nil {
		w.WriteHeader(503)
		return
	}
	if _, err = tx.ExecContext(ctx, `INSERT OR IGNORE INTO lab_members(lab_id,student_id)
	SELECT ?,reboot_id FROM students JOIN json_each(?) ON students.login=json_each.value`, item.ID, string(members)); err != nil {
		w.WriteHeader(503)
		return
	}
	var count int
	if err = tx.QueryRowContext(ctx, "SELECT COUNT(*) FROM lab_members WHERE lab_id=?", item.ID).Scan(&count); err != nil {
		w.WriteHeader(503)
		return
	}
	if count != len(item.Members) {
		w.WriteHeader(400)
		return
	}
	if tx.Commit() != nil {
		w.WriteHeader(503)
		return
	}
	w.WriteHeader(204)
}

func deleteLab(w http.ResponseWriter, r *http.Request, db *sql.DB) {
	var target struct {
		ID       int64
		Name     string
		Revision int
	}
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&target) != nil ||
		target.ID <= 0 || target.Revision <= 0 || strings.TrimSpace(target.Name) == "" {
		w.WriteHeader(http.StatusBadRequest)
		return
	}
	// Matching the saved ticket avoids deleting a lab changed since confirmation.
	// SQLite removes lab records and meetings but preserves student access.
	var deleted int64
	err := db.QueryRowContext(r.Context(),
		"DELETE FROM labs WHERE id=? AND revision=? AND name=? COLLATE BINARY RETURNING id",
		target.ID, target.Revision, target.Name).Scan(&deleted)
	switch err {
	case sql.ErrNoRows:
		w.WriteHeader(http.StatusConflict)
	case nil:
		w.WriteHeader(http.StatusNoContent)
	default:
		w.WriteHeader(http.StatusServiceUnavailable)
	}
}
