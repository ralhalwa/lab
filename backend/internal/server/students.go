package server

import (
	"database/sql"
	"encoding/json"
	"net/http"
	"strings"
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

func (api reboot) manageStudents(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, action string) {
	ctx := r.Context()
	if action != "students" {
		var input struct {
			Identifier string
			Selected   []struct {
				ID    int
				Login string
			}
		}
		if json.NewDecoder(http.MaxBytesReader(w, r.Body, 16384)).Decode(&input) != nil {
			w.WriteHeader(400)
			return
		}
		if action == "student-card" {
			api.studentCard(w, r, db, s, input.Identifier)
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

func (api reboot) studentCard(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, login string) {
	var id int
	err := db.QueryRowContext(r.Context(), "SELECT reboot_id FROM students WHERE login = ?", login).Scan(&id)
	if err == sql.ErrNoRows {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	var data struct {
		User []struct {
			ID                         int
			Login, FirstName, LastName string
			Attrs                      map[string]any
		}
		MyModuleEvents, AllModuleCohortEvents []moduleEvent
	}
	err = api.graphqlRequest(r.Context(), s.Token, studentCardQuery, map[string]any{"login": login}, &data)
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
