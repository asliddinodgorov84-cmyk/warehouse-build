package handler

import (
	"net/http"
	"strconv"

	"warehouse/internal/models"
)

func (h *Handler) listAudit(w http.ResponseWriter, r *http.Request) {
	limit := 80
	if raw := r.URL.Query().Get("limit"); raw != "" {
		if v, err := strconv.Atoi(raw); err == nil {
			limit = v
		}
	}
	entries, err := h.auditSvc.List(
		r.Context(),
		r.URL.Query().Get("table"),
		r.URL.Query().Get("record_id"),
		r.URL.Query().Get("search"),
		limit,
	)
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	if entries == nil {
		entries = []models.AuditEntry{}
	}
	h.respondJSON(w, http.StatusOK, entries)
}
