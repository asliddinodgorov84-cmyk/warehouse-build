package handler

import (
	"net/http"

	"warehouse/internal/models"
)

func (h *Handler) createLoader(w http.ResponseWriter, r *http.Request) {
	var req models.Loader
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	loader, err := h.loaderSvc.CreateLoader(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondSuccess(w, http.StatusCreated, "loader created", loader)
}

func (h *Handler) getLoader(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	loader, err := h.loaderSvc.GetLoader(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "loader not found")
		return
	}
	if loader == nil {
		h.respondError(w, http.StatusNotFound, "loader not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, loader)
}

func (h *Handler) listLoaders(w http.ResponseWriter, r *http.Request) {
	activeOnly := true
	if a := r.URL.Query().Get("active_only"); a == "false" {
		activeOnly = false
	}

	loaders, err := h.loaderSvc.ListLoaders(r.Context(), activeOnly)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, loaders)
}

func (h *Handler) updateLoader(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.Loader
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	loader, err := h.loaderSvc.UpdateLoader(r.Context(), id, &req, userID)
	if err != nil {
		h.handleError(w, err, "loader not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "loader updated", loader)
}

func (h *Handler) deleteLoader(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.loaderSvc.DeleteLoader(r.Context(), id); err != nil {
		h.handleError(w, err, "loader not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "loader deleted", nil)
}

func (h *Handler) createWork(w http.ResponseWriter, r *http.Request) {
	loaderID, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid loader id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateLoaderWorkRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}
	req.LoaderID = loaderID

	userID := h.getUserID(r)
	work, err := h.loaderSvc.CreateWork(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondSuccess(w, http.StatusCreated, "work record created", work)
}

func (h *Handler) listWork(w http.ResponseWriter, r *http.Request) {
	loaderID, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid loader id", "BAD_REQUEST", nil)
		return
	}

	page, pageSize := h.parseQuery(r)
	fromDate := r.URL.Query().Get("from_date")
	toDate := r.URL.Query().Get("to_date")

	var fromPtr, toPtr *string
	if fromDate != "" {
		fromPtr = &fromDate
	}
	if toDate != "" {
		toPtr = &toDate
	}

	works, total, err := h.loaderSvc.ListWork(r.Context(), page, pageSize, &loaderID, fromPtr, toPtr)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       works,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) getProductivity(w http.ResponseWriter, r *http.Request) {
	fromDate := r.URL.Query().Get("from_date")
	toDate := r.URL.Query().Get("to_date")

	productivity, err := h.loaderSvc.GetProductivity(r.Context(), fromDate, toDate)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, productivity)
}

func (h *Handler) getLoaderEarnings(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	fromDate := r.URL.Query().Get("from_date")
	toDate := r.URL.Query().Get("to_date")

	earnings, err := h.loaderSvc.GetLoaderEarnings(r.Context(), id, fromDate, toDate)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, map[string]float64{"earnings": earnings})
}