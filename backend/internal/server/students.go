package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
	"time"
)

const searchStudents = `query SearchStudents($pattern:String!){
 user(where:{_or:[{login:{_ilike:$pattern}},{email:{_ilike:$pattern}}]},order_by:{login:asc},limit:10){
   id login firstName lastName
 }
}`

const selectedStudents = `query SelectedStudents($ids:[Int!]!){
 user(where:{id:{_in:$ids}}){id login}
}`

func searchPattern(key string) string {
	return "%" + strings.NewReplacer(`\`, `\\`, "%", `\%`, "_", `\_`).Replace(key) + "%"
}

func (api reboot) manageStudents(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, action string, school *avatarService) {
	ctx := r.Context()
	if action != "students" {
		var input struct {
			Identifier string
			Panel      string
			Selected   []struct {
				ID    int
				Login string
			}
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&input) != nil {
			w.WriteHeader(400)
			return
		}
		if action == "student-profile" || action == "student-card" {
			id, status := studentViewID(ctx, db, s, input.Identifier)
			if status != 200 {
				w.WriteHeader(status)
				return
			}
			// Use a request-local token only for the two read-only views.
			if !s.Admin {
				token, code := school.getRebootAdminToken(ctx)
				if code != 200 {
					w.WriteHeader(code)
					return
				}
				s.Token = token
			}
			if action == "student-card" {
				api.studentCard(w, r, id, s.Token, input.Identifier)
			} else {
				api.studentProfile(w, r, id, s, input.Identifier, input.Panel)
			}
			return
		}
		query := searchStudents
		vars := map[string]any{}
		if action == "search-students" {
			key := strings.TrimPrefix(strings.TrimSpace(input.Identifier), "@")
			if len([]rune(key)) < 2 || len(key) > 320 || strings.ContainsAny(key, " \t\n\r") {
				w.WriteHeader(400)
				return
			}
			vars["pattern"] = searchPattern(key)
		} else {
			if len(input.Selected) == 0 || len(input.Selected) > 25 {
				w.WriteHeader(400)
				return
			}
			ids := make([]int, 0, len(input.Selected))
			for _, item := range input.Selected {
				if item.ID <= 0 || item.Login == "" {
					w.WriteHeader(400)
					return
				}
				ids = append(ids, item.ID)
			}
			query = selectedStudents
			vars["ids"] = ids
		}
		var data struct{ User []profile }
		err := api.graphqlRequest(ctx, s.Token, query, vars, &data)
		if err == invalidToken {
			w.WriteHeader(401)
			return
		}
		if err != nil || data.User == nil {
			w.WriteHeader(502)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		if action == "search-students" {
			json.NewEncoder(w).Encode(data.User)
			return
		}
		verified := map[int]string{}
		for _, u := range data.User {
			verified[u.ID] = u.Login
		}
		if len(verified) != len(input.Selected) {
			w.WriteHeader(404)
			return
		}
		for _, item := range input.Selected {
			if verified[item.ID] != item.Login {
				w.WriteHeader(404)
				return
			}
			delete(verified, item.ID)
		}
		tx, err := db.BeginTx(ctx, nil)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		defer tx.Rollback()
		added := []string{}
		for _, item := range input.Selected {
			result, err := tx.ExecContext(ctx, "INSERT INTO students(reboot_id,login,added_by) VALUES(?,?,?) ON CONFLICT(reboot_id) DO NOTHING", item.ID, item.Login, s.ID)
			if err != nil {
				w.WriteHeader(503)
				return
			}
			n, err := result.RowsAffected()
			if err != nil {
				w.WriteHeader(503)
				return
			}
			if n == 0 {
				w.WriteHeader(409)
				return
			}
			added = append(added, item.Login)
		}
		if tx.Commit() != nil {
			w.WriteHeader(503)
			return
		}
		w.WriteHeader(201)
		json.NewEncoder(w).Encode(added)
		return
	}
	rows, err := db.QueryContext(ctx, "SELECT login FROM students ORDER BY login COLLATE NOCASE")
	if err != nil {
		w.WriteHeader(503)
		return
	}
	defer rows.Close()
	names := []string{}
	for rows.Next() {
		var name string
		if rows.Scan(&name) != nil {
			w.WriteHeader(503)
			return
		}
		names = append(names, name)
	}
	if rows.Err() != nil {
		w.WriteHeader(503)
		return
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(names)
}

const studentCardQuery = `query StudentCard($login:String!){
 user(where:{login:{_eq:$login}},limit:1){id login firstName lastName attrs}
` + cohortFields + `}`

// Check current membership before every read, even when a panel is cached.
func studentViewID(ctx context.Context, db *sql.DB, viewer session, login string) (int, int) {
	var id int
	err := db.QueryRowContext(ctx, `SELECT s.reboot_id FROM students s WHERE s.login=? AND
 (? OR (s.reboot_id<>? AND EXISTS (
 SELECT 1 FROM lab_members mine JOIN lab_members peer ON mine.lab_id=peer.lab_id
 WHERE mine.student_id=? AND peer.student_id=s.reboot_id)))`, login, viewer.Admin, viewer.ID, viewer.ID).Scan(&id)
	if err == sql.ErrNoRows {
		if viewer.Admin {
			return 0, 404
		}
		return 0, 403
	}
	if err != nil {
		return 0, 503
	}
	return id, 200
}

func (api reboot) studentCard(w http.ResponseWriter, r *http.Request, id int, token, login string) {
	var data struct {
		User []struct {
			ID                         int
			Login, FirstName, LastName string
			Attrs                      map[string]any
		}
		MyModuleEvents, AllModuleCohortEvents []moduleEvent
	}
	err := api.graphqlRequest(r.Context(), token, studentCardQuery, map[string]any{"login": login}, &data)
	if err == invalidToken {
		w.WriteHeader(401)
		return
	}
	if err != nil {
		w.WriteHeader(502)
		return
	}
	if len(data.User) != 1 || data.User[0].ID != id || data.User[0].Login != login {
		w.WriteHeader(404)
		return
	}
	u := data.User[0]
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]any{
		"firstName": u.FirstName, "lastName": u.LastName, "gender": gender(u.Attrs),
		"cohort": cohort(data.MyModuleEvents, data.AllModuleCohortEvents),
	})
}

// Keep just the last viewed student per viewer session, separate from their own panels.
type studentView struct {
	id     int
	login  string
	cache  profileCache
	recent recentDetails
}

func (api reboot) studentProfile(w http.ResponseWriter, r *http.Request, id int, s session, login, part string) {
	switch part {
	case "joined", "details", "curriculum", "level", "xp":
	default:
		w.WriteHeader(400)
		return
	}
	s.Cache.mu.Lock()
	view := s.Cache.student
	if view == nil || view.id != id || view.login != login {
		view = &studentView{id: id, login: login}
		s.Cache.student = view
	}
	s.Cache.mu.Unlock()

	target := session{ID: id, Token: s.Token, Expires: s.Expires, Cache: &view.cache, Recent: &view.recent}
	user, _, err := view.cache.sync(time.Now(), false, func() (profile, error) {
		return api.currentUser(r.Context(), target)
	})
	if err == invalidToken {
		w.WriteHeader(401)
		return
	}
	if err != nil || user.Login == "" {
		w.WriteHeader(502)
		return
	}
	if user.ID != id || user.Login != login {
		w.WriteHeader(404)
		return
	}
	if status := api.servePanel(r.Context(), w, target, part); status != 200 {
		w.WriteHeader(status)
	}
}

func studentAccess(ctx context.Context, db *sql.DB, id int) int {
	var allowed bool
	if db == nil || db.QueryRowContext(ctx, "SELECT EXISTS(SELECT 1 FROM students WHERE reboot_id = ?)", id).Scan(&allowed) != nil {
		return 503
	}
	if !allowed {
		return 403
	}
	return 200
}

func deleteStudent(ctx context.Context, db *sql.DB, login string) (int, int) {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 0, 503
	}
	defer tx.Rollback()
	// The directory uses logins, but the database only guarantees unique IDs.
	var id, count int
	if err := tx.QueryRowContext(ctx, "SELECT COALESCE(MIN(reboot_id),0), COUNT(*) FROM students WHERE login=?", login).Scan(&id, &count); err != nil {
		return 0, 503
	}
	if count == 0 {
		return 0, 404
	}
	if count != 1 {
		return 0, 409
	}
	// Invalidate stale roster editors before the foreign key cascades.
	if _, err := tx.ExecContext(ctx, `UPDATE labs SET revision=revision+1 WHERE id IN
		(SELECT lab_id FROM lab_members WHERE student_id=?)`, id); err != nil {
		return 0, 503
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM students WHERE reboot_id=?", id); err != nil {
		return 0, 503
	}
	if err := tx.Commit(); err != nil {
		return 0, 503
	}
	return id, http.StatusNoContent
}
