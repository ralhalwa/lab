package server

import (
	"context"
	"encoding/json"
	"strings"
)

const curriculumQuery = `query Curriculum($login: String!) {
 event_user(where:{userLogin:{_eq:$login},event:{path:{_eq:"/bahrain/bh-module"}}},
   order_by:{eventId:desc},limit:1) {
   event { object { id arcs:attrs(path:"graph.innerCircle") } }
 }
}`

const requirementsQuery = `query Requirements($module:Int!) {
 object_child(where:{parentId:{_eq:$module}}) {
   key mandatory:attrs(path:"mandatory")
 }
}`

type curriculumArc struct {
	Name     struct{ Text string }
	InnerArc struct{ Contents []json.RawMessage }
}
type curriculumModule struct {
	ID   int
	Arcs []curriculumArc
}
type branch struct {
	Title string   `json:"title"`
	Names []string `json:"names"`
}

// An object in an arc names a parent project and lists its side tasks as values.
func mainBranches(arcs []curriculumArc, mandatory map[string]bool) []branch {
	var branches []branch
	for _, arc := range arcs {
		b := branch{Title: arc.Name.Text}
		seen := map[string]bool{}
		for _, raw := range arc.InnerArc.Contents {
			var key string
			if json.Unmarshal(raw, &key) != nil {
				var entry map[string]json.RawMessage
				if json.Unmarshal(raw, &entry) != nil || len(entry) != 1 {
					continue
				}
				for k := range entry {
					key = k
				}
			}
			if mandatory[key] && !seen[key] {
				b.Names = append(b.Names, strings.ToLower(key))
				seen[key] = true
			}
		}
		if b.Title != "" && len(b.Names) > 0 {
			branches = append(branches, b)
		}
	}
	return branches
}

func (api reboot) curriculum(ctx context.Context, s session) panelResponse {
	var enrollment struct {
		Events []struct {
			Event struct{ Object curriculumModule }
		} `json:"event_user"`
	}
	err := api.graphqlRequest(ctx, s.Token, curriculumQuery, map[string]any{"login": s.Login}, &enrollment)
	if err == invalidToken {
		return panelResponse{status: 401}
	}
	if err != nil || len(enrollment.Events) == 0 {
		return panelResponse{status: 502}
	}
	module := enrollment.Events[0].Event.Object
	if module.ID <= 0 || len(module.Arcs) == 0 {
		return panelResponse{status: 502}
	}
	var data struct {
		Children []struct {
			Key       string
			Mandatory bool
		} `json:"object_child"`
	}
	err = api.graphqlRequest(ctx, s.Token, requirementsQuery, map[string]any{"module": module.ID}, &data)
	if err == invalidToken {
		return panelResponse{status: 401}
	}
	if err != nil {
		return panelResponse{status: 502}
	}
	required := map[string]bool{}
	for _, child := range data.Children {
		required[child.Key] = child.Mandatory
	}
	branches := mainBranches(module.Arcs, required)
	if len(branches) == 0 {
		return panelResponse{status: 502}
	}
	return jsonPanel(branches)
}
