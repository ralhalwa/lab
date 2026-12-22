package server

import (
	"context"
	"slices"
	"strings"
	"sync"
	"time"
)

const identityQuery = `
query GetUserForTaskflow($login: String!) {
 user(where: { login: { _eq: $login } }, limit: 1) {
   email firstName lastName login
 }
` + cohortFields + `}`

const moduleMembership = `where: {
     userLogin: { _eq: $login }
     event: { path: { _eq: "/bahrain/bh-module" } }
   }`

const cohortFields = ` myModuleEvents: event_user(
   ` + moduleMembership + `
   order_by: [{ eventId: asc }]
 ) { eventId }
 allModuleCohortEvents: event_user(
   where: { event: { path: { _eq: "/bahrain/bh-module" } } }
   distinct_on: eventId
   order_by: [{ eventId: asc }]
 ) { eventId }
`

const detailsQuery = `
query ProfileDetails($login: String!) {
 user(where: {login: {_eq: $login}}, limit: 1) { auditRatio attrs }
 group_user(
   where: { userLogin: {_eq: $login} accepted: {_eq: true} }
   order_by: {group: {updatedAt: desc}}
 ) {
   group {
     id status path updatedAt
     object { name type }
     progresses(
       where: {userLogin: {_eq: $login}}
       order_by: {updatedAt: desc}
       limit: 1
     ) { grade isDone }
   }
 }
 progress(
   where: {
     userLogin: {_eq: $login}
     path: {_like: "/bahrain/bh-module/%"}
   }
   order_by: {updatedAt: desc}
 ) { id path updatedAt grade isDone object { name type } }
}`

const avatarQuery = `
query avatar_by_login($login: String!) {
 user(where: { login: { _eq: $login } }, limit: 1) { id login attrs }
}`

type moduleEvent struct{ EventID int }

func cohort(mine, all []moduleEvent) int {
	if len(mine) == 0 || len(all) == 0 {
		return 0
	}
	ids := make([]int, 0, len(all))
	for _, e := range all {
		if e.EventID <= 0 {
			return 0
		}
		ids = append(ids, e.EventID)
	}
	slices.Sort(ids)
	ids = slices.Compact(ids)
	own := make(map[int]bool)
	latest := 0
	for _, e := range mine {
		if _, ok := slices.BinarySearch(ids, e.EventID); !ok {
			return 0
		}
		own[e.EventID] = true
		latest = max(latest, e.EventID)
	}
	// Row permissions can silently restrict the global list to this user.
	// With no independent event visible, a global rank cannot be confirmed.
	if len(own) == len(ids) {
		return 0
	}
	return slices.Index(ids, latest) + 1
}

type result struct {
	Grade  *float64
	IsDone bool
}
type project struct {
	ID           int
	UpdatedAt    time.Time
	Path, Status string
	Object       struct{ Name, Type string }
	Progresses   []result
	result
}
type projectSummary struct {
	Name   string `json:"name"`
	Status string `json:"status"`
}
type details struct {
	User []struct {
		AuditRatio *float64
		Attrs      map[string]any
	}
	Groups   []struct{ Group project } `json:"group_user"`
	Progress []project
}

func (d details) projectProgress() (*projectSummary, map[string]string) {
	states := make(map[string]string)
	latestByName := make(map[string]project)
	var latest project
	var summary *projectSummary
	consider := func(p project, group bool) {
		if p.Object.Type != "project" || p.Object.Name == "" {
			return
		}
		for _, part := range strings.Split(strings.ToLower(p.Path), "/") {
			if strings.HasPrefix(part, "piscine") || strings.HasPrefix(part, "checkpoint") || part == "exercise" || part == "exercises" {
				return
			}
		}
		status := "working"
		if group {
			if len(p.Progresses) > 0 {
				p.result = p.Progresses[0]
			}
			if p.Status != "" {
				status = strings.ToLower(p.Status)
			}
		}
		if p.IsDone || status == "finished" || status == "done" {
			status = "finished"
			if p.Grade != nil {
				status = "failed"
				if *p.Grade >= 1 {
					status = "passed"
				}
			}
		}
		name := strings.ToLower(p.Object.Name)
		newer := func(old project) bool {
			return p.UpdatedAt.After(old.UpdatedAt) || (p.UpdatedAt.Equal(old.UpdatedAt) && p.ID > old.ID)
		}
		// A later group update must not erase a previously passed attempt.
		if old, ok := latestByName[name]; !ok || status == "passed" || (states[name] != "passed" && newer(old)) {
			states[name] = status
			latestByName[name] = p
		}
		if summary == nil || newer(latest) {
			latest = p
			summary = &projectSummary{p.Object.Name, status}
		}
	}
	for _, row := range d.Groups {
		consider(row.Group, true)
	}
	for _, p := range d.Progress {
		consider(p, false)
	}
	return summary, states
}

func gender(attrs map[string]any) string {
	for _, key := range []string{"gender", "genders", "sex", "Gender"} {
		v := attrs[key]
		if list, ok := v.([]any); ok && len(list) > 0 {
			v = list[0]
		}
		text, _ := v.(string)
		switch strings.ToLower(strings.TrimSpace(text)) {
		case "female", "f", "woman":
			return "female"
		case "male", "m", "man":
			return "male"
		case "non-binary", "nonbinary", "other":
			return "other"
		}
	}
	return ""
}

// Resolve every query from the server session. The client supplies no IDs or queries.
func (api reboot) profilePart(ctx context.Context, s session, action string) panelResponse {
	query := func(q string, data any) int {
		err := api.graphqlRequest(ctx, s.Token, q, map[string]any{"login": s.Login}, data)
		if err == invalidToken {
			return 401
		}
		if err != nil {
			return 502
		}
		return 200
	}
	switch action {
	case "curriculum":
		return api.curriculum(ctx, s)
	case "level", "xp":
		return api.experience(ctx, s, action)
	case "joined":
		// Match cohort()'s highest event ID, even when an older event has a later start.
		var data struct {
			Membership []struct {
				UserID int
				Event  struct{ StartAt string }
			}
		}
		if status := query(`query CohortStart($login: String!) {
			membership: event_user(
				`+moduleMembership+`
				order_by: {eventId: desc}
				limit: 1
			) { userId event { startAt } }
		}`, &data); status != 200 {
			return panelResponse{status: status}
		}
		if len(data.Membership) != 1 || data.Membership[0].UserID != s.ID || data.Membership[0].Event.StartAt == "" {
			return panelResponse{status: 404}
		}
		return jsonPanel(map[string]string{"cohortStart": data.Membership[0].Event.StartAt})
	case "identity":
		var data struct {
			User                                  []profile
			MyModuleEvents, AllModuleCohortEvents []moduleEvent
		}
		if status := query(identityQuery, &data); status != 200 {
			return panelResponse{status: status}
		}
		var info profile
		for _, u := range data.User {
			if u.Login == s.Login {
				info = u
			}
		}
		return jsonPanel(map[string]any{"user": info, "cohort": cohort(data.MyModuleEvents, data.AllModuleCohortEvents)})
	case "details":
		out, status := api.loadDetails(ctx, s)
		if status != 200 {
			return panelResponse{status: status}
		}
		response := jsonPanel(out)
		if out.Partial {
			response.status = 206
		}
		return response

	}
	return panelResponse{status: 404}
}

// Store only display fields, scoped to the server session. Never retain raw attrs.
type displayDetails struct {
	Projects map[string]string `json:"projects"`
	Project  *projectSummary   `json:"project"`
	Complete bool              `json:"complete"`
	Ratio    *float64          `json:"auditRatio"`
	Gender   string            `json:"gender"`
	Partial  bool              `json:"partial"`
	Stale    bool              `json:"stale"`
}
type recentDetails struct {
	mu    sync.Mutex
	at    time.Time
	value displayDetails
}

func (cache *recentDetails) merge(d details, transient bool) displayDetails {
	cache.mu.Lock()
	defer cache.mu.Unlock()
	out := displayDetails{Complete: d.Groups != nil && d.Progress != nil}
	out.Partial = !out.Complete || len(d.User) == 0
	if out.Complete {
		out.Project, out.Projects = d.projectProgress()
	}
	if len(d.User) > 0 {
		out.Ratio = d.User[0].AuditRatio
		out.Gender = gender(d.User[0].Attrs)
	}
	if !out.Partial {
		cache.value, cache.at = out, time.Now()
	} else if transient && time.Since(cache.at) < syncInterval+5*time.Minute {
		if !out.Complete {
			out.Project = cache.value.Project
			out.Projects = cache.value.Projects
		}
		if len(d.User) == 0 {
			out.Ratio = cache.value.Ratio
			out.Gender = cache.value.Gender
		}
		out.Stale = true
	}
	return out
}

// The full history can time out. Retry independent selections in parallel,
// filtering non-project rows upstream while preserving both sources and ID ties.
const accountQuery = `query AccountDetails($login: String!) {
 user(where: {login: {_eq: $login}}, limit: 1) {auditRatio attrs}
}`
const groupsQuery = `query GroupProjects($login: String!) {
 group_user(where: {userLogin: {_eq: $login}, accepted: {_eq: true}, group: {object: {type: {_eq: "project"}}}}) {
  group { id status path updatedAt object {name type}
   progresses(where: {userLogin: {_eq: $login}}, order_by: {updatedAt: desc}, limit: 1) {grade isDone}
  }
 }
}`
const progressQuery = `query IndividualProjects($login: String!) {
 progress(where: {userLogin: {_eq: $login}, path: {_like: "/bahrain/bh-module/%"}, object: {type: {_eq: "project"}}}) {
  id path updatedAt grade isDone object {name type}
 }
}`

func (api reboot) loadDetails(ctx context.Context, s session) (displayDetails, int) {
	vars := map[string]any{"login": s.Login}
	var d details
	fast, cancel := context.WithTimeout(ctx, 5*time.Second)
	err := api.graphqlRequest(fast, s.Token, detailsQuery, vars, &d)
	cancel()
	if err == nil {
		return s.Recent.merge(d, false), 200
	}
	if ctx.Err() != nil {
		return displayDetails{}, 502
	}
	if err == invalidToken {
		return displayDetails{}, 401
	}
	var parts [3]details
	var errs [3]error
	var wg sync.WaitGroup
	for i, q := range []string{accountQuery, groupsQuery, progressQuery} {
		wg.Go(func() { errs[i] = api.graphqlRequest(ctx, s.Token, q, vars, &parts[i]) })
	}
	wg.Wait()
	transient := true
	for i, e := range errs {
		if e == invalidToken {
			return displayDetails{}, 401
		}
		if e != nil {
			parts[i] = details{}
			if e != unavailable {
				transient = false
			}
		}
	}
	d = details{User: parts[0].User, Groups: parts[1].Groups, Progress: parts[2].Progress}
	out := s.Recent.merge(d, transient)
	if !out.Complete && len(d.User) == 0 && !out.Stale {
		if !transient {
			return out, 403
		}
		return out, 502
	}
	return out, 200
}
