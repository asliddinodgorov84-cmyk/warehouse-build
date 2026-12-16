package service

import (
	"context"
	"errors"
	"time"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type DebtService struct {
	repo         *repository.DebtRepo
	paymentRepo  *repository.DebtPaymentRepo
	counterpartyRepo *repository.CounterpartyRepo
}

func NewDebtService(repo *repository.DebtRepo, paymentRepo *repository.DebtPaymentRepo,
	counterpartyRepo *repository.CounterpartyRepo) *DebtService {
	return &DebtService{repo: repo, paymentRepo: paymentRepo, counterpartyRepo: counterpartyRepo}
}

func (s *DebtService) Create(ctx context.Context, req *models.CreateDebtRequest, userID int64) (*models.Debt, error) {
	// Verify buyer exists
	buyer, err := s.counterpartyRepo.GetByID(ctx, req.BuyerID)
	if err != nil {
		return nil, err
	}
	if buyer == nil {
		return nil, errors.New("buyer not found")
	}

	dueAt, err := time.Parse(time.RFC3339, req.DueAt)
	if err != nil {
		return nil, errors.New("invalid due_at format, use RFC3339")
	}

	debt := &models.Debt{
		BuyerID:     req.BuyerID,
		SaleID:      req.SaleID,
		AmountTon:   req.AmountTon,
		AmountMoney: req.AmountMoney,
		DueAt:       dueAt,
		Status:      "open",
		Notes:       req.Notes,
		CreatedBy:   &userID,
	}
	return debt, s.repo.Create(ctx, debt)
}

func (s *DebtService) GetByID(ctx context.Context, id int64) (*models.Debt, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *DebtService) List(ctx context.Context, page, pageSize int, status, search string) ([]*models.Debt, int64, error) {
	return s.repo.List(ctx, page, pageSize, status, search)
}

func (s *DebtService) Update(ctx context.Context, id int64, req *models.CreateDebtRequest, userID int64) (*models.Debt, error) {
	debt, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if debt == nil {
		return nil, errors.New("debt not found")
	}

	dueAt, err := time.Parse(time.RFC3339, req.DueAt)
	if err != nil {
		return nil, errors.New("invalid due_at format")
	}

	debt.BuyerID = req.BuyerID
	debt.SaleID = req.SaleID
	debt.AmountTon = req.AmountTon
	debt.AmountMoney = req.AmountMoney
	debt.DueAt = dueAt
	debt.Notes = req.Notes
	return debt, s.repo.Update(ctx, debt)
}

func (s *DebtService) Delete(ctx context.Context, id int64) error {
	return s.repo.Delete(ctx, id)
}

func (s *DebtService) MakePayment(ctx context.Context, req *models.CreateDebtPaymentRequest, userID int64) (*models.DebtPayment, error) {
	// Verify debt exists
	debt, err := s.repo.GetByID(ctx, req.DebtID)
	if err != nil {
		return nil, err
	}
	if debt == nil {
		return nil, errors.New("debt not found")
	}
	if debt.Status == "closed" || debt.Status == "written_off" {
		return nil, errors.New("debt is already closed or written off")
	}

	// Check total paid so far
	paidTon, paidMoney, err := s.paymentRepo.GetTotalPaid(ctx, req.DebtID)
	if err != nil {
		return nil, err
	}

	newPaidTon := paidTon + req.AmountTon
	newPaidMoney := paidMoney + req.AmountMoney

	if newPaidTon > debt.AmountTon+0.001 || newPaidMoney > debt.AmountMoney+0.01 {
		return nil, errors.New("payment exceeds debt amount")
	}

	payment := &models.DebtPayment{
		DebtID:        req.DebtID,
		PaymentDate:   time.Now(),
		AmountTon:     req.AmountTon,
		AmountMoney:   req.AmountMoney,
		PaymentMethod: req.PaymentMethod,
		Notes:         req.Notes,
		CreatedBy:     &userID,
	}

	if err := s.paymentRepo.Create(ctx, payment); err != nil {
		return nil, err
	}

	// Update debt status
	newStatus := "partial"
	var returnedAt *time.Time
	if newPaidTon >= debt.AmountTon-0.001 && newPaidMoney >= debt.AmountMoney-0.01 {
		newStatus = "closed"
		now := time.Now()
		returnedAt = &now
	}
	if err := s.repo.UpdateStatus(ctx, req.DebtID, newStatus, returnedAt); err != nil {
		return nil, err
	}

	return payment, nil
}

func (s *DebtService) GetPayments(ctx context.Context, debtID int64) ([]*models.DebtPayment, error) {
	return s.paymentRepo.ListByDebt(ctx, debtID)
}

func (s *DebtService) GetOverdue(ctx context.Context, limit int) ([]*models.DebtOverdue, error) {
	return s.repo.GetOverdue(ctx, limit)
}

func (s *DebtService) GetDueSoon(ctx context.Context, within time.Duration, limit int) ([]*models.DebtOverdue, error) {
	return s.repo.GetDueSoon(ctx, within, limit)
}

func (s *DebtService) GetByBuyer(ctx context.Context, buyerID int64) ([]*models.Debt, error) {
	return s.repo.GetByBuyer(ctx, buyerID)
}

func (s *DebtService) WriteOff(ctx context.Context, id int64, userID int64) error {
	debt, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if debt == nil {
		return errors.New("debt not found")
	}
	debt.Status = "written_off"
	return s.repo.Update(ctx, debt)
}