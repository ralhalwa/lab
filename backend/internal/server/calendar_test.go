package server

import (
	"net/http/httptest"
	"strings"
	"testing"

	"lab.local/backend/internal/database"
)

func TestLabCalendar(t *testing.T) {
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
	exec(`INSERT INTO students(reboot_id,login,added_by) VALUES(2,'a',1),(3,'b',1),(4,'c',1);
 INSERT INTO labs(name,theme) VALUES('First','orbit'),('Second','nova');
 INSERT INTO lab_members VALUES(1,2),(1,3),(2,4)`)
	call := func(id int, action, body string, status int) string {
		t.Helper()
		w := httptest.NewRecorder()
		labEvents(w, httptest.NewRequest("POST", "/", strings.NewReader(body)), db, session{ID: id, Admin: id == 1}, action)
		if w.Code != status {
			t.Fatalf("%s: expected %d got %d", action, status, w.Code)
		}
		return strings.TrimSpace(w.Body.String())
	}
	const create = `{"labId":1,"title":"Audit","at":1800000000000,"endAt":1800003600000}`
	const edit = `{"id":1,"labId":1,"title":"Demo","at":1800000000000,"revision":1}`
	call(4, "save-lab-event", create, 409)
	call(2, "save-lab-event", create, 200)
	for _, id := range []int{1, 2, 3, 4} {
		result := call(id, "lab-events", "", 200)
		if strings.Contains(result, "Audit") != (id != 4) || strings.Contains(result, `"canEdit":true`) != (id <= 2) {
			t.Fatal(result)
		}
	}
	call(3, "save-lab-event", edit, 409)
	call(3, "delete-lab-event", edit, 409)
	call(2, "save-lab-event", edit, 200)
	call(2, "save-lab-event", edit, 409)
	if !strings.Contains(call(3, "lab-events", "", 200), "Demo") {
		t.Fatal("update missing")
	}
	exec("DELETE FROM lab_members WHERE student_id=3")
	if call(3, "lab-events", "", 200) != "[]" {
		t.Fatal("removed member still sees meeting")
	}
	call(1, "delete-lab-event", `{"id":1,"labId":1,"revision":2}`, 200)
	if call(2, "lab-events", "", 200) != "[]" {
		t.Fatal("meeting not deleted")
	}
	call(1, "save-lab-event", create, 200)
	exec("DELETE FROM labs WHERE id=1")
	if call(1, "lab-events", "", 200) != "[]" {
		t.Fatal("lab deletion left meetings behind")
	}
}
