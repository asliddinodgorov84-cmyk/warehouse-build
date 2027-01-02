package handler

import (
	"net/http"

	"warehouse/internal/models"
)

func (h *Handler) createReceipt(w http.ResponseWriter, r *http.Request) {
	var req models.CreateReceiptRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	userID := h.getUserID(r)
	receipt, err := h.receiptSvc.Create(r.Context(), &req, userID)
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	h.audit(r, "price", "receipt", receipt.ID, nil, map[string]any{"unit_price_ton": receipt.UnitPriceTon})
	h.respondSuccess(w, http.StatusCreated, "receipt created", receipt)
}

func (h *Handler) getReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	receipt, err := h.receiptSvc.GetByID(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "receipt not found")
		return
	}
	if receipt == nil {
		h.respondError(w, http.StatusNotFound, "receipt not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, receipt)
}

func (h *Handler) listReceipts(w http.ResponseWriter, r *http.Request) {
	page, pageSize := h.parseQuery(r)
	search := r.URL.Query().Get("search")

	receipts, total, err := h.receiptSvc.List(r.Context(), page, pageSize, search)
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, models.PaginatedResponse{
		Data:       receipts,
		Page:       page,
		PageSize:   pageSize,
		Total:      total,
		TotalPages: (int(total) + pageSize - 1) / pageSize,
	})
}

func (h *Handler) updateReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	var req models.CreateReceiptRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	before, _ := h.receiptSvc.GetByID(r.Context(), id)
	userID := h.getUserID(r)
	receipt, err := h.receiptSvc.Update(r.Context(), id, &req, userID)
	if err != nil {
		h.handleError(w, err, "receipt not found")
		return
	}
	var oldPrice any
	if before != nil {
		oldPrice = before.UnitPriceTon
	}
	h.audit(r, "price", "receipt", receipt.ID, map[string]any{"unit_price_ton": oldPrice}, map[string]any{"unit_price_ton": receipt.UnitPriceTon})
	h.respondSuccess(w, http.StatusOK, "receipt updated", receipt)
}

func (h *Handler) deleteReceipt(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid id", "BAD_REQUEST", nil)
		return
	}

	if err := h.receiptSvc.Delete(r.Context(), id); err != nil {
		h.handleError(w, err, "receipt not found")
		return
	}

	h.respondSuccess(w, http.StatusOK, "receipt deleted", nil)
}
