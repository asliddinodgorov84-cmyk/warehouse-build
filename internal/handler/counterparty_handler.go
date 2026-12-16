package handler

import (
	"net/http"

	"warehouse/internal/models"
)

func (h *Handler) createCounterparty(w http.ResponseWriter, r *http.Request) {
	var req models.Counterparty
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	counterparty, err := h.counterpartySvc.Create(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondSuccess(w, http.StatusCreated, "counterparty created", counterparty)
}

func (h *Handler) getCounterparty(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	counterparty, err := h.counterpartySvc.GetByID(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "counterparty not found")
		return
	}
	if counterparty == nil {
		h.respondError(w, http.StatusNotFound, "counterparty not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, counterparty)
}

func (h *Handler) listCounterparties(w http.ResponseWriter, r *http.Request) {
	page, pageSize := h.parseQuery(r)
	search := r.URL.Query().Get("search")

	var isSupplier, isBuyer *bool
	if s := r.URL.Query().Get("is_supplier"); s != "" {
		v := s == "true"
		isSupplier = &v
	}
	if b := r.URL.Query().Get("is_buyer"); b != "" {
		v := b == "true"
		isBuyer = &v
	}

	counterparties, total, err := h.counterpartySvc.List(r.Context(), page, pageSize, search, isSupplier, isBuyer)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       counterparties,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) getSuppliers(w http.ResponseWriter, r *http.Request) {
	suppliers, err := h.counterpartySvc.GetSuppliers(r.Context())
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, suppliers)
}

func (h *Handler) getBuyers(w http.ResponseWriter, r *http.Request) {
	buyers, err := h.counterpartySvc.GetBuyers(r.Context())
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, buyers)
}

func (h *Handler) updateCounterparty(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.Counterparty
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}
	req.ID = id

	userID := h.getUserID(r)
	counterparty, err := h.counterpartySvc.Update(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "counterparty not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "counterparty updated", counterparty)
}

func (h *Handler) deleteCounterparty(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.counterpartySvc.Delete(r.Context(), id); err != nil {
		h.handleError(w, err, "counterparty not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "counterparty deleted", nil)
}