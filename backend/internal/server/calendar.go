package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"unicode/utf8"
)

type meeting struct {
	ID       int64  `json:"id"`
	LabID    int64  `json:"labId"`
	Revision int    `json:"revision"`
	Title    string `json:"title"`
	At       int64  `json:"at"`
	EndAt    int64  `json:"endAt"`
	Location string `json:"location"`
	Note     string `json:"note"`
	CanEdit  bool   `json:"canEdit"`
}

// Evaluate current membership in the same statement as each read or write.
const visibleLab = "(? OR lab_id IN (SELECT lab_id FROM lab_members WHERE student_id=?))"

func labEvents(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, action string) {
	ctx := r.Context()
	w.Header().Set("Content-Type", "application/json")
	if action == "lab-events" {
		rows, err := db.QueryContext(ctx, `SELECT id,lab_id,revision,title,starts,ends,location,note,(? OR organizer=?)
   FROM lab_events WHERE `+visibleLab+" ORDER BY starts,id", s.Admin, s.ID, s.Admin, s.ID)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		defer rows.Close()
		events := []meeting{}
		for rows.Next() {
			var m meeting
			if rows.Scan(&m.ID, &m.LabID, &m.Revision, &m.Title, &m.At, &m.EndAt, &m.Location, &m.Note, &m.CanEdit) != nil {
				w.WriteHeader(503)
				return
			}
			events = append(events, m)
		}
		if rows.Err() != nil {
			w.WriteHeader(503)
			return
		}
		json.NewEncoder(w).Encode(events)
		return
	}
	var m meeting
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 8192)).Decode(&m) != nil || m.LabID <= 0 || m.ID < 0 ||
		(m.ID > 0 && m.Revision <= 0) || (action == "delete-lab-event" && m.ID == 0) {
		w.WriteHeader(400)
		return
	}
	const editable = " WHERE id=? AND lab_id=? AND revision=? AND (? OR organizer=?) AND " + visibleLab
	args := []any{m.ID, m.LabID, m.Revision, s.Admin, s.ID, s.Admin, s.ID}
	var err error
	if action == "delete-lab-event" {
		err = db.QueryRowContext(ctx, "DELETE FROM lab_events"+editable+" RETURNING id", args...).Scan(&m.ID)
	} else {
		m.Title = strings.TrimSpace(m.Title)
		if m.Title == "" || utf8.RuneCountInString(m.Title) > 40 || utf8.RuneCountInString(m.Location) > 60 || utf8.RuneCountInString(m.Note) > 140 ||
			m.At <= 0 || m.At > 253402300799999 || (m.EndAt != 0 && (m.EndAt <= m.At || m.EndAt-m.At > 25*60*60*1000)) {
			w.WriteHeader(400)
			return
		}
		if m.ID == 0 {
			err = db.QueryRowContext(ctx, `INSERT INTO lab_events(lab_id,organizer,title,starts,ends,location,note)
   SELECT id,?,?,?,?,?,? FROM labs WHERE id=? AND (? OR EXISTS(SELECT 1 FROM lab_members WHERE lab_id=labs.id AND student_id=?))
   RETURNING id,revision`, s.ID, m.Title, m.At, m.EndAt, m.Location, m.Note, m.LabID, s.Admin, s.ID).Scan(&m.ID, &m.Revision)
		} else {
			fields := []any{m.Title, m.At, m.EndAt, m.Location, m.Note}
			err = db.QueryRowContext(ctx, "UPDATE lab_events SET title=?,starts=?,ends=?,location=?,note=?,revision=revision+1"+editable+" RETURNING revision", append(fields, args...)...).Scan(&m.Revision)
		}
	}
	if err == sql.ErrNoRows {
		w.WriteHeader(409)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	m.CanEdit = true
	json.NewEncoder(w).Encode(m)
}
