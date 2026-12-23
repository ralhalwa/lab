package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"
)

type studentGroup struct {
	ID       int64    `json:"id"`
	Name     string   `json:"name"`
	Revision int      `json:"revision"`
	Members  []string `json:"members"`
}

func manageGroups(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, action string) {
	if !s.Admin {
		w.WriteHeader(403)
		return
	}
	ctx := r.Context()
	if action == "groups" {
		rows, err := db.QueryContext(ctx, `SELECT g.id,g.name,g.revision,s.login FROM student_groups g
 LEFT JOIN group_members m ON m.group_id=g.id LEFT JOIN students s ON s.reboot_id=m.student_id
 ORDER BY g.id DESC,s.login COLLATE NOCASE`)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		defer rows.Close()
		groups := []studentGroup{}
		for rows.Next() {
			var group studentGroup
			var login sql.NullString
			if rows.Scan(&group.ID, &group.Name, &group.Revision, &login) != nil {
				w.WriteHeader(503)
				return
			}
			if len(groups) == 0 || groups[len(groups)-1].ID != group.ID {
				group.Members = []string{}
				groups = append(groups, group)
			}
			if login.Valid {
				last := &groups[len(groups)-1]
				last.Members = append(last.Members, login.String)
			}
		}
		if rows.Err() != nil {
			w.WriteHeader(503)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(groups)
		return
	}
	var group studentGroup
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&group) != nil {
		w.WriteHeader(400)
		return
	}
	group.Name = strings.TrimSpace(group.Name)
	if group.Name == "" || utf8.RuneCountInString(group.Name) > 48 || group.ID < 0 || (group.ID > 0 && group.Revision < 1) {
		w.WriteHeader(400)
		return
	}
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer tx.Rollback()
	switch {
	case action == "delete-group":
		err = tx.QueryRowContext(ctx, "DELETE FROM student_groups WHERE id=? AND revision=? AND name=? COLLATE BINARY RETURNING id", group.ID, group.Revision, group.Name).Scan(&group.ID)
	case len(group.Members) == 0:
		w.WriteHeader(400)
		return
	case group.ID == 0:
		err = tx.QueryRowContext(ctx, "INSERT INTO student_groups(name) VALUES(?) ON CONFLICT(name) DO NOTHING RETURNING id", group.Name).Scan(&group.ID)
	default:
		err = tx.QueryRowContext(ctx, "UPDATE OR IGNORE student_groups SET name=?,revision=revision+1 WHERE id=? AND revision=? RETURNING id", group.Name, group.ID, group.Revision).Scan(&group.ID)
	}
	if err == sql.ErrNoRows {
		w.WriteHeader(409)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	if action == "save-group" {
		if _, err = tx.ExecContext(ctx, "DELETE FROM group_members WHERE group_id=?", group.ID); err != nil {
			w.WriteHeader(503)
			return
		}
		// Resolve each login to exactly one registered student, rejecting ambiguous or missing names.
		members, _ := json.Marshal(group.Members)
		result, err := tx.ExecContext(ctx, `INSERT INTO group_members(group_id,student_id)
 SELECT ?,MIN(s.reboot_id) FROM students s JOIN json_each(?) j ON j.value=s.login
 GROUP BY s.login HAVING COUNT(*)=1`, group.ID, string(members))
		if err != nil {
			w.WriteHeader(503)
			return
		}
		n, err := result.RowsAffected()
		if err != nil || int(n) != len(group.Members) {
			w.WriteHeader(400)
			return
		}
	}
	if tx.Commit() != nil {
		w.WriteHeader(503)
		return
	}
	w.WriteHeader(204)
}
