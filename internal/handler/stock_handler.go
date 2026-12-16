package handler

import (
	"net/http"
)

func (h *Handler) getAllStock(w http.ResponseWriter, r *http.Request) {
	stocks, err := h.stockSvc.GetAll(r.Context())
	if err != nil {
		h.handleError(w, err, "")
		return
	}

	h.respondJSON(w, http.StatusOK, stocks)
}

func (h *Handler) getStockByProduct(w http.ResponseWriter, r *http.Request) {
	id, err := h.parseID(r, "product_id")
	if err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid product_id", "BAD_REQUEST", nil)
		return
	}

	stock, err := h.stockSvc.GetByProduct(r.Context(), id)
	if err != nil {
		h.handleError(w, err, "product not found")
		return
	}
	if stock == nil {
		h.respondError(w, http.StatusNotFound, "stock not found", "NOT_FOUND", nil)
		return
	}

	h.respondJSON(w, http.StatusOK, stock)
}