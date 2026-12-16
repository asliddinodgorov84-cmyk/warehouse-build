package service

import (
	"context"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type StockService struct {
	repo *repository.StockRepo
}

func NewStockService(repo *repository.StockRepo) *StockService {
	return &StockService{repo: repo}
}

func (s *StockService) GetAll(ctx context.Context) ([]*models.Stock, error) {
	return s.repo.GetAll(ctx)
}

func (s *StockService) GetByProduct(ctx context.Context, productID int64) (*models.Stock, error) {
	return s.repo.GetByProduct(ctx, productID)
}

func (s *StockService) GetLowStock(ctx context.Context) ([]*models.Stock, error) {
	return s.repo.GetLowStock(ctx)
}

func (s *StockService) CheckAvailability(ctx context.Context, productID int64, qtyTon float64) (bool, float64, error) {
	return s.repo.CheckAvailability(ctx, productID, qtyTon)
}