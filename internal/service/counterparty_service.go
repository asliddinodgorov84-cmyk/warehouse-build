package service

import (
	"context"
	"errors"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type CounterpartyService struct {
	repo *repository.CounterpartyRepo
}

func NewCounterpartyService(repo *repository.CounterpartyRepo) *CounterpartyService {
	return &CounterpartyService{repo: repo}
}

func (s *CounterpartyService) Create(ctx context.Context, c *models.Counterparty, userID int64) (*models.Counterparty, error) {
	return c, s.repo.Create(ctx, c)
}

func (s *CounterpartyService) GetByID(ctx context.Context, id int64) (*models.Counterparty, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *CounterpartyService) List(ctx context.Context, page, pageSize int, search string, isSupplier, isBuyer *bool) ([]*models.Counterparty, int64, error) {
	return s.repo.List(ctx, page, pageSize, search, isSupplier, isBuyer)
}

func (s *CounterpartyService) Update(ctx context.Context, c *models.Counterparty, userID int64) (*models.Counterparty, error) {
	existing, err := s.repo.GetByID(ctx, c.ID)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, errors.New("counterparty not found")
	}
	return c, s.repo.Update(ctx, c)
}

func (s *CounterpartyService) Delete(ctx context.Context, id int64) error {
	return s.repo.Delete(ctx, id)
}

func (s *CounterpartyService) GetSuppliers(ctx context.Context) ([]*models.Counterparty, error) {
	return s.repo.GetSuppliers(ctx)
}

func (s *CounterpartyService) GetBuyers(ctx context.Context) ([]*models.Counterparty, error) {
	return s.repo.GetBuyers(ctx)
}