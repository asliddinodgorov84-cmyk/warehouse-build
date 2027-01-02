package service

import (
	"context"
	"errors"
	"time"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type ReceiptService struct {
	repo        *repository.ReceiptRepo
	productRepo *repository.ProductRepo
}

func NewReceiptService(repo *repository.ReceiptRepo, productRepo *repository.ProductRepo) *ReceiptService {
	return &ReceiptService{repo: repo, productRepo: productRepo}
}

func (s *ReceiptService) Create(ctx context.Context, req *models.CreateReceiptRequest, userID int64) (*models.Receipt, error) {
	// Verify product exists
	product, err := s.productRepo.GetByID(ctx, req.ProductID)
	if err != nil {
		return nil, err
	}
	if product == nil {
		return nil, errors.New("product not found")
	}
	if !product.IsActive {
		return nil, errors.New("brand is hidden")
	}

	docDate, err := time.Parse("2006-01-02", req.DocDate)
	if err != nil {
		return nil, errors.New("invalid doc_date format, use YYYY-MM-DD")
	}

	rec := &models.Receipt{
		DocNumber:    req.DocNumber,
		DocDate:      docDate,
		SupplierID:   req.SupplierID,
		ProductID:    req.ProductID,
		QtyTon:       req.QtyTon,
		UnitPriceTon: req.UnitPriceTon,
		Status:       "posted",
		Notes:        req.Notes,
		CreatedBy:    &userID,
	}
	return rec, s.repo.Create(ctx, rec)
}

func (s *ReceiptService) GetByID(ctx context.Context, id int64) (*models.Receipt, error) {
	return s.repo.GetByID(ctx, id)
}

func (s *ReceiptService) List(ctx context.Context, page, pageSize int, search string) ([]*models.Receipt, int64, error) {
	return s.repo.List(ctx, page, pageSize, search)
}

func (s *ReceiptService) Update(ctx context.Context, id int64, req *models.CreateReceiptRequest, userID int64) (*models.Receipt, error) {
	rec, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if rec == nil {
		return nil, errors.New("receipt not found")
	}

	docDate, err := time.Parse("2006-01-02", req.DocDate)
	if err != nil {
		return nil, errors.New("invalid doc_date format")
	}

	rec.DocNumber = req.DocNumber
	rec.DocDate = docDate
	rec.SupplierID = req.SupplierID
	rec.ProductID = req.ProductID
	rec.QtyTon = req.QtyTon
	rec.UnitPriceTon = req.UnitPriceTon
	rec.Notes = req.Notes
	return rec, s.repo.Update(ctx, rec)
}

func (s *ReceiptService) Delete(ctx context.Context, id int64) error {
	return s.repo.Delete(ctx, id)
}
