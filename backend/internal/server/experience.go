package server

import (
	"context"
	"fmt"
)

// Only the integer ID from the session or verified roster is interpolated.
// A GraphQL integer literal can be coerced to the schema's ID scalar.
const levelQuery = `query StudentLevel {
 transaction(where: {userId: {_eq: %d}, type: {_eq: "level"},
   object: {type: {_eq: "project"}}}, order_by: {amount: desc}, limit: 1) { amount }
}`

const xpQuery = `query StudentXP {
 transaction(where: {userId: {_eq: %d}, type: {_eq: "xp"},
   _or: [
     {object: {type: {_eq: "project"}}}
     {object: {type: {_eq: "piscine"}}}
     {object: {type: {_eq: "exercise"}}, path: {_ilike: "%%/checkpoint/%%"}}
   ]
 }, order_by: {createdAt: asc}) { amount createdAt object { name } }
}`

type award struct {
	Amount    float64
	CreatedAt string
	Object    struct{ Name string }
}

type milestone struct {
	CreatedAt string  `json:"createdAt"`
	Name      string  `json:"name"`
	Earned    float64 `json:"earned"`
	Total     float64 `json:"total"`
}

func milestones(awards []award) []milestone {
	if awards == nil {
		return nil
	}
	// Match the existing student tracker, including simultaneous awards.
	for i, row := range awards {
		if row.Object.Name == "go-reloaded" {
			for i > 0 && awards[i-1].CreatedAt == row.CreatedAt {
				i--
			}
			awards = awards[i:]
			break
		}
	}
	points := make([]milestone, 0, len(awards))
	var total float64
	for _, row := range awards {
		total += row.Amount
		points = append(points, milestone{Name: row.Object.Name, Earned: row.Amount, Total: total, CreatedAt: row.CreatedAt})
	}
	return points
}

func (api reboot) experience(ctx context.Context, s session, action string) panelResponse {
	if s.ID <= 0 {
		return panelResponse{status: 403}
	}
	query := xpQuery
	if action == "level" {
		query = levelQuery
	}
	var data struct{ Transaction []award }
	err := api.graphqlRequest(ctx, s.Token, fmt.Sprintf(query, s.ID), map[string]any{}, &data)
	if err == invalidToken {
		return panelResponse{status: 401}
	}
	if err != nil || data.Transaction == nil {
		return panelResponse{status: 502}
	}
	if action == "level" {
		var level *float64
		if len(data.Transaction) > 0 {
			level = &data.Transaction[0].Amount
		}
		return jsonPanel(map[string]any{"level": level})
	}
	return jsonPanel(map[string]any{"history": milestones(data.Transaction)})
}
