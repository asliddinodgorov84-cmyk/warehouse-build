package handler

import (
	"net/http"
	"strconv"
	"time"

	"warehouse/internal/models"
)

func (h *Handler) createDebt(w http.ResponseWriter, r *http.Request) {
	var req models.CreateDebtRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	debt, err := h.debtSvc.Create(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondSuccess(w, http.StatusCreated, "debt created", debt)
}

func (h *Handler) getDebt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	debt, err := h.debtSvc.GetByID(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "debt not found")
		return
	}
	if debt == nil {
		h.respondError(w, http.StatusNotFound, "debt not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, debt)
}

func (h *Handler) listDebts(w http.ResponseWriter, r *http.Request) {
	page, pageSize := h.parseQuery(r)
	status := r.URL.Query().Get("status")

	debts, total, err := h.debtSvc.List(r.Context(), page, pageSize, status, r.URL.Query().Get("search"))
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       debts,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) getOverdueDebts(w http.ResponseWriter, r *http.Request) {
	limit := 100
	if l := r.URL.Query().Get("limit"); l != "" {
		if v, err := strconv.Atoi(l); err == nil && v > 0 && v <= 500 {
			limit = v
		}
	}

	debts, err := h.debtSvc.GetOverdue(r.Context(), limit)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, debts)
}

func (h *Handler) getDueSoonDebts(w http.ResponseWriter, r *http.Request) {
	limit := 100
	if l := r.URL.Query().Get("limit"); l != "" {
		if v, err := strconv.Atoi(l); err == nil && v > 0 && v <= 500 {
			limit = v
		}
	}

	withinHours := 24
	if h := r.URL.Query().Get("within_hours"); h != "" {
		if v, err := strconv.Atoi(h); err == nil && v > 0 && v <= 168 {
			withinHours = v
		}
	}

	debts, err := h.debtSvc.GetDueSoon(r.Context(), time.Duration(withinHours)*time.Hour, limit)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, debts)
}

func (h *Handler) getDebtsByBuyer(w http.ResponseWriter, r *http.Request) {
	buyerID, err := h.parseID(r, "buyer_id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid buyer_id", "BAD_REQUEST", nil)
		return
	}

	debts, err := h.debtSvc.GetByBuyer(r.Context(), buyerID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, debts)
}

func (h *Handler) updateDebt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateDebtRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	debt, err := h.debtSvc.Update(r.Context(), id, &req, userID)
	if err != nil {
		h.handleError(w, err, "debt not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "debt updated", debt)
}

func (h *Handler) deleteDebt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.debtSvc.Delete(r.Context(), id); err != nil {
		h.handleError(w, err, "debt not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "debt deleted", nil)
}

func (h *Handler) makePayment(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateDebtPaymentRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}
	req.DebtID = id

	userID := h.getUserID(r)
	payment, err := h.debtSvc.MakePayment(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "debt not found")
		return
	}

	h.respondSuccess(w, http.StatusCreated, "payment recorded", payment)
}

func (h *Handler) getPayments(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	payments, err := h.debtSvc.GetPayments(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "debt not found")
		return
	}

	h.respondJSON(w, http.StatusOK, payments)
}

func (h *Handler) writeOffDebt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	userID := h.getUserID(r)
	if err := h.debtSvc.WriteOff(r.Context(), id, userID); err != nil {
		h.handleError(w, err, "debt not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "debt written off", nil)
}