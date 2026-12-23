package server

import (
	"lab.local/backend/internal/database"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestStudentGroups(t *testing.T) {
	db, err := database.Open(":memory:")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err = db.Exec(`INSERT INTO students(reboot_id,login,added_by) VALUES(2,'a',1),(3,'b',1);
 INSERT INTO labs(name,theme) VALUES('First','orbit');
 INSERT INTO lab_members VALUES(1,2),(1,3)`); err != nil {
		t.Fatal(err)
	}
	call := func(admin bool, action, body string, code int) string {
		t.Helper()
		w := httptest.NewRecorder()
		manageGroups(w, httptest.NewRequest("POST", "/", strings.NewReader(body)), db, session{Admin: admin}, action)
		if w.Code != code {
			t.Fatalf("%s expected %d got %d", action, code, w.Code)
		}
		return strings.TrimSpace(w.Body.String())
	}
	const create = `{"name":"Alpha","members":["b","a"]}`
	for _, action := range []string{"groups", "save-group", "delete-group"} {
		call(false, action, create, 403)
	}
	call(true, "save-group", create, 204)
	call(true, "save-group", create, 409)
	call(true, "save-group", `{"name":"Beta","members":["a","a"]}`, 400)
	call(true, "save-group", `{"id":1,"revision":1,"name":"New","members":["unknown"]}`, 400)
	if got := call(true, "groups", "", 200); got != `[{"id":1,"name":"Alpha","revision":1,"members":["a","b"]}]` {
		t.Fatal(got)
	}
	const edit = `{"id":1,"revision":1,"name":"Beta","members":["a"]}`
	call(true, "save-group", edit, 204)
	call(true, "save-group", edit, 409)
	call(true, "delete-group", edit, 409)
	call(true, "delete-group", `{"id":1,"revision":2,"name":"Beta"}`, 204)
	if got := call(true, "groups", "", 200); got != "[]" {
		t.Fatal(got)
	}
	var n int
	if err = db.QueryRow("SELECT COUNT(*) FROM lab_members").Scan(&n); err != nil || n != 2 {
		t.Fatal("lab membership changed")
	}
}
