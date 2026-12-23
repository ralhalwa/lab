package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strconv"
	"strings"
	"unicode/utf8"
)

type submission struct {
	ID       int64    `json:"id"`
	Task     int64    `json:"task"`
	Title    string   `json:"title"`
	Login    string   `json:"login"`
	Created  string   `json:"created"`
	Body     string   `json:"body"`
	Filename string   `json:"filename"`
	Media    string   `json:"media"`
	Size     int      `json:"size"`
	Reviewed string   `json:"reviewed"`
	Grade    *float64 `json:"grade"`
	Feedback string   `json:"feedback"`
}

// A student's work is private even within a shared lab.
const workScope = ` FROM submissions a JOIN lab_posts p ON p.id=a.task_id
 JOIN students u ON u.reboot_id=a.student_id
 WHERE p.lab_id=? AND p.kind='task' AND (? OR (a.student_id=? AND EXISTS
 (SELECT 1 FROM lab_members m WHERE m.lab_id=p.lab_id AND m.student_id=a.student_id)))`

func taskWork(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, lab int64, action string) {
	ctx := r.Context()
	id, _ := strconv.ParseInt(r.URL.Query().Get("post"), 10, 64)
	if !s.Admin && (action == "review-count" || action == "review-submission") {
		w.WriteHeader(403)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	switch action {
	case "review-count":
		var count int
		if db.QueryRowContext(ctx, "SELECT COUNT(*)"+workScope+" AND a.reviewed IS NULL", lab, s.Admin, s.ID).Scan(&count) != nil {
			w.WriteHeader(503)
			return
		}
		json.NewEncoder(w).Encode(count)
	case "submissions":
		if !s.Admin && id <= 0 {
			w.WriteHeader(403)
			return
		}
		rows, err := db.QueryContext(ctx, `SELECT a.id,p.id,p.title,u.login,a.created,a.body,a.filename,a.media,
   coalesce(length(a.content),0),coalesce(a.reviewed,''),a.grade,a.feedback`+workScope+
			" AND (?=0 OR p.id=?) ORDER BY a.reviewed IS NULL DESC,a.id DESC", lab, s.Admin, s.ID, id, id)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		defer rows.Close()
		items := []submission{}
		for rows.Next() {
			var a submission
			if rows.Scan(&a.ID, &a.Task, &a.Title, &a.Login, &a.Created, &a.Body, &a.Filename, &a.Media, &a.Size, &a.Reviewed, &a.Grade, &a.Feedback) != nil {
				w.WriteHeader(503)
				return
			}
			items = append(items, a)
		}
		if rows.Err() != nil {
			w.WriteHeader(503)
			return
		}
		json.NewEncoder(w).Encode(items)
	case "submission-file":
		var name, media string
		var data []byte
		err := db.QueryRowContext(ctx, "SELECT a.filename,a.media,a.content"+workScope+" AND a.id=? AND a.content IS NOT NULL", lab, s.Admin, s.ID, id).Scan(&name, &media, &data)
		if err == sql.ErrNoRows {
			w.WriteHeader(404)
			return
		}
		if err != nil {
			w.WriteHeader(503)
			return
		}
		sendAttachment(w, name, media, data)
	case "submit-task":
		if s.Admin {
			w.WriteHeader(403)
			return
		}
		name, media, data, ok := readUpload(w, r)
		if !ok {
			return
		}
		body := strings.TrimSpace(r.PostForm.Get("body"))
		if (body == "" && len(data) == 0) || utf8.RuneCountInString(body) > 5000 {
			w.WriteHeader(400)
			return
		}
		var saved int64
		err := db.QueryRowContext(ctx, `INSERT INTO submissions(task_id,student_id,body,filename,media,content)
    SELECT p.id,m.student_id,?,?,?,? FROM lab_posts p JOIN lab_members m ON p.lab_id=m.lab_id
    WHERE p.id=? AND p.lab_id=? AND m.student_id=? AND p.kind='task'
    ON CONFLICT(task_id,student_id) DO NOTHING RETURNING id`, body, name, media, data, id, lab, s.ID).Scan(&saved)
		workResult(w, err)
	case "review-submission":
		var input struct {
			Grade    *float64
			Feedback string
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&input) != nil ||
			(input.Grade != nil && (*input.Grade < 0 || *input.Grade > 100)) || utf8.RuneCountInString(input.Feedback) > 2000 {
			w.WriteHeader(400)
			return
		}
		var saved int64
		err := db.QueryRowContext(ctx, `UPDATE submissions SET reviewed=strftime('%Y-%m-%dT%H:%M:%SZ','now'),grade=?,feedback=?
    WHERE id=? AND reviewed IS NULL AND task_id IN (SELECT id FROM lab_posts WHERE lab_id=? AND kind='task') RETURNING id`,
			input.Grade, strings.TrimSpace(input.Feedback), id, lab).Scan(&saved)
		workResult(w, err)
	}
}

func workResult(w http.ResponseWriter, err error) {
	switch err {
	case sql.ErrNoRows:
		w.WriteHeader(409)
	case nil:
		w.WriteHeader(204)
	default:
		w.WriteHeader(503)
	}
}
