package server

import (
	"bytes"
	"encoding/json"
	"fmt"
	"mime/multipart"
	"net/http/httptest"
	"strings"
	"testing"

	"lab.local/backend/internal/database"
)

func TestTaskReview(t *testing.T) {
	db, err := database.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	exec := func(q string) {
		t.Helper()
		if _, err := db.Exec(q); err != nil {
			t.Fatal(err)
		}
	}
	exec(`INSERT INTO students(reboot_id,login,added_by) VALUES(2,'alice',1),(3,'bob',1);
 INSERT INTO labs(name,theme) VALUES('One','orbit'),('Two','nova');
 INSERT INTO lab_members VALUES(1,2),(1,3);
 INSERT INTO lab_posts(lab_id,kind,author,title,body,due,filename,media) VALUES
 (1,'task','admin','Test','','','',''),(1,'resource','admin','Reference','','','','')`)
	call := func(user, lab, id int, action, body, file string, status int) string {
		t.Helper()
		var buf bytes.Buffer
		contentType := "application/json"
		if action == "submit-task" {
			form := multipart.NewWriter(&buf)
			form.WriteField("body", body)
			if file != "" {
				part, err := form.CreateFormFile("file", "work.txt")
				if err != nil {
					t.Fatal(err)
				}
				part.Write([]byte(file))
			}
			form.Close()
			contentType = form.FormDataContentType()
		} else {
			buf.WriteString(body)
		}
		r := httptest.NewRequest("POST", fmt.Sprintf("/?lab=%d&post=%d", lab, id), &buf)
		r.Header.Set("Content-Type", contentType)
		w := httptest.NewRecorder()
		labPosts(w, r, db, session{Admin: user == 1, ID: user}, action)
		if w.Code != status {
			t.Fatalf("%s got %d want %d", action, w.Code, status)
		}
		return strings.TrimSpace(w.Body.String())
	}
	count := func(want string) {
		t.Helper()
		if got := call(1, 1, 0, "review-count", "", "", 200); got != want {
			t.Fatalf("pending %s want %s", got, want)
		}
	}
	call(2, 1, 1, "submit-task", "  ", "", 400)
	call(2, 1, 2, "submit-task", "resource", "", 409)
	call(2, 2, 1, "submit-task", "wrong lab", "", 409)
	call(2, 1, 1, "submit-task", "", "file contents", 204)
	call(2, 1, 1, "submit-task", "duplicate", "", 409)
	call(3, 1, 1, "submit-task", "answer", "", 204)
	count("2")
	call(3, 1, 1, "submission-file", "", "", 404)
	call(1, 2, 1, "submission-file", "", "", 404)
	if call(1, 1, 1, "submission-file", "", "", 200) != "file contents" {
		t.Fatal("missing attachment")
	}
	call(2, 1, 0, "review-count", "", "", 403)
	call(2, 1, 1, "review-submission", "{}", "", 403)
	call(1, 2, 1, "review-submission", "{}", "", 409)
	call(1, 1, 1, "review-submission", `{"grade":101}`, "", 400)
	call(1, 1, 1, "review-submission", `{"grade":0,"feedback":"notes"}`, "", 204)
	call(1, 1, 1, "review-submission", "{}", "", 409)
	count("1")
	var pending []submission
	if err := json.Unmarshal([]byte(call(1, 1, 0, "submissions", "", "", 200)), &pending); err != nil || len(pending) != 2 || pending[0].Login != "bob" {
		t.Fatal(err, pending)
	}
	call(1, 1, int(pending[0].ID), "review-submission", "{}", "", 204)
	count("0")
	a := call(2, 1, 1, "submissions", "", "", 200)
	b := call(3, 1, 1, "submissions", "", "", 200)
	if !strings.Contains(a, `"grade":0`) || !strings.Contains(a, "notes") || strings.Contains(a, "answer") || !strings.Contains(b, `"grade":null`) || strings.Contains(b, "notes") || strings.Contains(b, `"reviewed":""`) {
		t.Fatal(a, b)
	}
	exec("DELETE FROM lab_members WHERE student_id=2")
	call(2, 1, 1, "submission-file", "", "", 404)
	if call(2, 1, 1, "submissions", "", "", 200) != "[]" {
		t.Fatal("former member still has access")
	}
	call(1, 1, 1, "delete-post", "", "", 204)
	if call(1, 1, 0, "submissions", "", "", 200) != "[]" {
		t.Fatal("task work left behind")
	}
}
