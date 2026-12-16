package handler

import (
	"net/http"

	"warehouse/internal/models"
)

func (h *Handler) registerDevice(w http.ResponseWriter, r *http.Request) {
	var req models.RegisterDeviceRequest
	if err := h.bindJSON(r, &req); err != nil {
		h.respondError(w, http.StatusBadRequest, "invalid request body", "BAD_REQUEST", nil)
		return
	}
	if err := h.validateStruct(&req); err != nil {
		h.respondError(w, http.StatusBadRequest, err.Error(), "VALIDATION_ERROR", nil)
		return
	}

	device, err := h.deviceSvc.Register(r.Context(), &req, h.getUserID(r))
	if err != nil {
		h.handleError(w, err, "")
		return
	}
	h.respondSuccess(w, http.StatusCreated, "device registered", device)
}
