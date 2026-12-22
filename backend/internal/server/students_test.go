package server

import (
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"lab.local/backend/internal/database"
)

func TestStudentAccess(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	api := reboot{&http.Client{Transport: imageTransport(func(r *http.Request) (*http.Response, error) {
		if r.URL.Path == "/api/auth/signin" {
			login, _, _ := r.BasicAuth()
			role, id := "user", 2
			if login == "staff" {
				role, id = "admin", 1
			}
			if login == "second" {
				id = 3
			}
			b, _ := json.Marshal(map[string]any{"exp": time.Now().Unix() + 300, "https://hasura.io/jwt/claims": map[string]any{"x-hasura-default-role": role, "x-hasura-user-id": id}})
			enc := base64.RawURLEncoding.EncodeToString
			return upstream(200, enc([]byte(`{"alg":"RS256"}`))+"."+enc(b)+"."+enc([]byte("test")))
		}
		var q struct {
			Query     string
			Variables map[string]any
		}
		json.NewDecoder(r.Body).Decode(&q)
		if strings.Contains(q.Query, "GetCurrentUser") && q.Variables["id"] == float64(2) {
			return upstream(200, `{"data":{"user":[{"id":2,"login":"learner"}]}}`)
		}
		if strings.Contains(q.Query, "StudentLevel") {
			if !strings.Contains(q.Query, "userId: {_eq: 2}") {
				t.Fatal("wrong profile target")
			}
			return upstream(200, `{"data":{"transaction":[{"amount":42}]}}`)
		}
		if q.Query == studentCardQuery {
			if q.Variables["login"] != "learner" {
				t.Fatal("unexpected card lookup")
			}
			return upstream(200, `{"data":{"user":[{"id":2,"login":"learner","firstName":"Test","attrs":{"gender":"female","private":"hidden"}}],"myModuleEvents":[{"eventId":2}],"allModuleCohortEvents":[{"eventId":1},{"eventId":2}]}}`)
		}
		if q.Query == searchStudents {
			if q.Variables["pattern"] != "%learner@%" {
				t.Fatal("wrong search")
			}
			return upstream(200, `{"data":{"user":[{"id":2,"login":"learner","firstName":"Test"}]}}`)
		}
		if q.Query == selectedStudents {
			var users []profile
			for _, id := range q.Variables["ids"].([]any) {
				n := int(id.(float64))
				if name := map[int]string{2: "learner", 3: "second"}[n]; name != "" {
					users = append(users, profile{ID: n, Login: name})
				}
			}
			body, _ := json.Marshal(map[string]any{"data": map[string]any{"user": users}})
			return upstream(200, string(body))
		}
		return upstream(200, `{"data":{"user":[]}}`)
	})}}
	db, err := database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() {
		if db != nil {
			db.Close()
		}
	}()
	mux := http.NewServeMux()
	registerSessionRoutes(mux, db, api)
	call := func(action, key string, c *http.Cookie, want int) *http.Cookie {
		body, _ := json.Marshal(map[string]any{"identifier": key, "panel": "level", "password": "test", "isAdmin": true})
		if action == "add-student" && strings.HasPrefix(key, "[") {
			body = []byte(`{"selected":` + key + `}`)
		}
		req := httptest.NewRequest("POST", "https://example.org/api/auth/"+action, strings.NewReader(string(body)))
		req.Header.Set("X-Lab-Request", "1")
		if c != nil {
			req.AddCookie(c)
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, req)
		if w.Code != want {
			t.Fatalf("%s expected %d got %d", action, want, w.Code)
		}
		if action == "search-students" && want == 200 && !strings.Contains(w.Body.String(), `"login":"learner"`) {
			t.Fatal("no suggestions")
		}
		if action == "student-profile" && want == 200 && !strings.Contains(w.Body.String(), "42") {
			t.Fatal("missing student level")
		}
		if action == "student-card" && want == 200 && strings.TrimSpace(w.Body.String()) != `{"cohort":2,"firstName":"Test","gender":"female","lastName":""}` {
			t.Fatal("unexpected card fields")
		}
		if action == "login" && want == 200 {
			if strings.Contains(w.Body.String(), `"isAdmin":true`) != (key == "staff") {
				t.Fatal("wrong admin flag")
			}
			return w.Result().Cookies()[0]
		}
		if action == "students" && want == 200 && strings.TrimSpace(w.Body.String()) != `["learner","second"]` {
			t.Fatal("unexpected student list")
		}
		for _, cookie := range w.Result().Cookies() {
			if cookie.Value != "" {
				t.Fatal("unexpected session")
			}
		}
		return nil
	}
	call("students", "", nil, 401)
	call("login", "learner", nil, 403)
	admin := call("login", "staff", nil, 200)
	const first = `[{"id":2,"login":"learner"}]`
	const second = `[{"id":3,"login":"second"}]`
	call("search-students", "learner@", nil, 401)
	call("search-students", "l", admin, 400)
	call("search-students", "learner@", admin, 200)
	call("add-student", "learner", admin, 400)
	call("add-student", `[{"id":2,"login":"changed"}]`, admin, 404)
	call("login", "learner", nil, 403)
	call("add-student", first, admin, 201)
	call("add-student", first, admin, 409)
	student := call("login", "learner", nil, 200)
	call("student-profile", "learner", student, 403)
	call("student-profile", "second", admin, 404)
	call("student-profile", "learner", admin, 200)
	call("student-card", "learner", student, 403)
	call("student-card", "second", admin, 404)
	call("student-card", "learner", admin, 200)
	call("students", "", student, 403)
	call("search-students", "learner@", student, 403)
	call("add-student", second, student, 403)
	call("add-student", `[{"id":3,"login":"second"},{"id":2,"login":"learner"}]`, admin, 409)
	call("login", "second", nil, 403)
	call("add-student", second, admin, 201)
	call("students", "", admin, 200)
	db.Close()
	db, err = database.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	mux = http.NewServeMux()
	registerSessionRoutes(mux, db, api)
	call("login", "second", nil, 200)
	call("login", "learner", nil, 200)
}
