package server

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"net/http"
	"slices"
	"strconv"
	"strings"
)

type mapRequest struct {
	ID       int64
	Revision int
	Project  string
	Winner   *string
	Previous string
}

// Each lab keeps one curriculum snapshot independent of the viewer's progress.
func (api reboot) labMap(w http.ResponseWriter, r *http.Request, db *sql.DB, s session, action string) {
	if action != "lab-map" && !s.Admin {
		w.WriteHeader(403)
		return
	}
	var req mapRequest
	if json.NewDecoder(http.MaxBytesReader(w, r.Body, 4096)).Decode(&req) != nil || req.ID <= 0 {
		w.WriteHeader(400)
		return
	}
	ctx := r.Context()
	var revision int
	var raw, first string
	err := db.QueryRowContext(ctx, `SELECT revision,COALESCE(branches,''),
 COALESCE((SELECT login FROM lab_members JOIN students ON reboot_id=student_id WHERE lab_id=l.id ORDER BY student_id LIMIT 1),'')
 FROM labs l LEFT JOIN lab_maps ON lab_id=l.id WHERE l.id=? AND
 (? OR EXISTS(SELECT 1 FROM lab_members WHERE lab_id=l.id AND student_id=?))`, req.ID, s.Admin, s.ID).Scan(&revision, &raw, &first)
	if err == sql.ErrNoRows {
		w.WriteHeader(404)
		return
	}
	if err != nil {
		w.WriteHeader(503)
		return
	}
	if revision != req.Revision {
		w.WriteHeader(409)
		return
	}
	if raw == "" {
		if action != "lab-map" || first == "" {
			w.WriteHeader(409)
			return
		}
		s.Cache.mu.Lock()
		s.Login = s.Cache.user.Login
		p := s.Cache.panels["curriculum"]
		s.Cache.mu.Unlock()
		if p == nil || s.Login == "" {
			w.WriteHeader(503)
			return
		}
		var result panelResponse
		if s.Admin && first != s.Login {
			member := s
			member.Login = first
			result = api.curriculum(ctx, member)
		}
		if result.status != 200 {
			result = p.read(func() panelResponse { return api.curriculum(ctx, s) })
		}
		if result.status != 200 {
			w.WriteHeader(result.status)
			return
		}
		if _, err = db.ExecContext(ctx, `INSERT OR IGNORE INTO lab_maps(lab_id,branches)
  SELECT id,? FROM labs WHERE id=? AND revision=?`, string(result.body), req.ID, revision); err != nil {
			w.WriteHeader(503)
			return
		}
		if db.QueryRowContext(ctx, "SELECT branches FROM lab_maps WHERE lab_id=?", req.ID).Scan(&raw) != nil {
			w.WriteHeader(409)
			return
		}
	}
	var branches []branch
	if json.Unmarshal([]byte(raw), &branches) != nil {
		w.WriteHeader(503)
		return
	}
	if action == "lab-map" {
		rows, err := db.QueryContext(ctx, `SELECT project,login FROM lab_winners JOIN students ON reboot_id=student_id WHERE lab_id=?`, req.ID)
		if err != nil {
			w.WriteHeader(503)
			return
		}
		defer rows.Close()
		winners := map[string]string{}
		for rows.Next() {
			var project, login string
			if rows.Scan(&project, &login) != nil {
				w.WriteHeader(503)
				return
			}
			winners[project] = login
		}
		if rows.Err() != nil {
			w.WriteHeader(503)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]any{"branches": branches, "winners": winners})
		return
	}
	if !slices.ContainsFunc(branches, func(b branch) bool { return slices.Contains(b.Names, req.Project) }) {
		w.WriteHeader(400)
		return
	}
	if action == "lab-winner" && req.Winner == nil {
		w.WriteHeader(400)
		return
	}
	var id int
	if action == "lab-candidates" || *req.Winner != "" {
		candidates, status := api.labCandidates(ctx, db, s, req)
		if status != 200 {
			w.WriteHeader(status)
			return
		}
		if action == "lab-candidates" {
			names := []string{}
			for name := range candidates {
				names = append(names, name)
			}
			slices.Sort(names)
			w.Header().Set("Content-Type", "application/json")
			json.NewEncoder(w).Encode(names)
			return
		}
		id = candidates[*req.Winner]
		if id == 0 {
			w.WriteHeader(422)
			return
		}
	}
	w.WriteHeader(saveWinner(ctx, db, req, id))
}

func saveWinner(ctx context.Context, db *sql.DB, req mapRequest, id int) int {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return 503
	}
	defer tx.Rollback()
	var previous string
	err = tx.QueryRowContext(ctx, `SELECT COALESCE(s.login,'') FROM labs l
 LEFT JOIN lab_winners w ON w.lab_id=l.id AND w.project=?
 LEFT JOIN students s ON s.reboot_id=w.student_id WHERE l.id=? AND l.revision=?`, req.Project, req.ID, req.Revision).Scan(&previous)
	if err == sql.ErrNoRows {
		return 409
	}
	if err != nil {
		return 503
	}
	if previous != req.Previous {
		return 409
	}
	if id == 0 {
		_, err = tx.ExecContext(ctx, "DELETE FROM lab_winners WHERE lab_id=? AND project=?", req.ID, req.Project)
	} else {
		_, err = tx.ExecContext(ctx, `INSERT INTO lab_winners(lab_id,project,student_id) VALUES(?,?,?)
  ON CONFLICT(lab_id,project) DO UPDATE SET student_id=excluded.student_id`, req.ID, req.Project, id)
	}
	if err != nil || tx.Commit() != nil {
		return 503
	}
	return 204
}

// Only request the selected project's completion records for this roster.
const candidatesQuery = `query LabCompletions($members:[String!]!, $name:String!) {
 progress(where:{userLogin:{_in:$members},path:{_like:"/bahrain/bh-module/%"},
 object:{type:{_eq:"project"},name:{_eq:$name}},isDone:{_eq:true}}) {
 userLogin grade path
 }
}`

// Positive project XP is also completion evidence on the personal map.
// Use numeric roster IDs as in xpQuery, since the ID scalar varies by deployment.
const candidateXPQuery = `query LabAwards($name:String!) {
 transaction(where:{userId:{_in:[%s]},type:{_eq:"xp"},amount:{_gt:0},
 object:{type:{_eq:"project"},name:{_eq:$name}}}) { userId }
}`

func (api reboot) labCandidates(ctx context.Context, db *sql.DB, s session, req mapRequest) (map[string]int, int) {
	rows, err := db.QueryContext(ctx, `SELECT login,student_id FROM lab_members JOIN students ON reboot_id=student_id WHERE lab_id=?`, req.ID)
	if err != nil {
		return nil, 503
	}
	defer rows.Close()
	ids := map[string]int{}
	roster := map[int]string{}
	numbers := []string{}
	names := []string{}
	for rows.Next() {
		var name string
		var id int
		if rows.Scan(&name, &id) != nil {
			return nil, 503
		}
		ids[name] = id
		roster[id] = name
		numbers = append(numbers, strconv.Itoa(id))
		names = append(names, name)
	}
	if rows.Err() != nil {
		return nil, 503
	}
	eligible := map[string]int{}
	if len(names) == 0 {
		return eligible, 200
	}
	var data struct {
		Progress []struct {
			UserLogin, Path string
			Grade           *float64
		}
	}
	err = api.graphqlRequest(ctx, s.Token, candidatesQuery, map[string]any{"members": names, "name": req.Project}, &data)
	if err == invalidToken {
		return nil, 401
	}
	progressOK := err == nil && data.Progress != nil
	for _, row := range data.Progress {
		if progressOK && ids[row.UserLogin] > 0 && (row.Grade == nil || *row.Grade >= 1) && strings.ToLower(row.Path) == "/bahrain/bh-module/"+req.Project {
			eligible[row.UserLogin] = ids[row.UserLogin]
		}
	}
	if len(eligible) < len(names) {
		var xp struct{ Transaction []struct{ UserID int } }
		err = api.graphqlRequest(ctx, s.Token, fmt.Sprintf(candidateXPQuery, strings.Join(numbers, ",")), map[string]any{"name": req.Project}, &xp)
		if err == invalidToken {
			return nil, 401
		}
		if err == nil && xp.Transaction != nil {
			for _, award := range xp.Transaction {
				if name, ok := roster[award.UserID]; ok {
					eligible[name] = award.UserID
				}
			}
		} else if !progressOK {
			return nil, 502
		}
	}
	return eligible, 200
}
