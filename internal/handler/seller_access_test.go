package handler

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestSellerCannotReadCostsDebtsOrReports(t *testing.T) {
	blocked := []struct {
		method string
		path   string
	}{
		{http.MethodGet, "/api/v1/ledger/costs"},
		{http.MethodGet, "/api/v1/ledger/receipts"},
		{http.MethodGet, "/api/v1/ledger/debts"},
		{http.MethodGet, "/api/v1/ledger/summary"},
		{http.MethodGet, "/api/v1/debts"},
		{http.MethodPost, "/api/v1/receipts/1/cancel"},
		{http.MethodPost, "/api/v1/sales/1/cancel"},
		{http.MethodGet, "/api/v1/sales/boss-view"},
		{http.MethodPut, "/api/v1/ledger/debts/1/due"},
		{http.MethodGet, "/api/v1/staff"},
		{http.MethodGet, "/api/v1/ledger/audit-logs"},
		{http.MethodGet, "/api/v1/ledger/brands"},
		{http.MethodPost, "/api/v1/ledger/brands"},
		{http.MethodPut, "/api/v1/ledger/brands/1"},
		{http.MethodDelete, "/api/v1/ledger/brands/1"},
	}
	for _, item := range blocked {
		req := httptest.NewRequest(item.method, item.path, nil)
		if sellerMay(req) {
			t.Fatalf("seller must not reach %s %s", item.method, item.path)
		}
	}
	allowed := httptest.NewRequest(http.MethodGet, "/api/v1/stock", nil)
	if !sellerMay(allowed) {
		t.Fatal("seller must still read stock")
	}
	logout := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	if !sellerMay(logout) {
		t.Fatal("seller must be able to log out")
	}
	receipt := httptest.NewRequest(http.MethodPost, "/api/v1/receipts/batch", nil)
	if !sellerMay(receipt) {
		t.Fatal("seller must be able to save a receipt")
	}
}
