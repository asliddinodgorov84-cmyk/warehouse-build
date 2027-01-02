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
	if req.QtyTon <= 0 || req.QtyTon > 100000 {
		return nil, errors.New("quantity is out of range")
	}
	if req.UnitPriceTon == nil || *req.UnitPriceTon <= 0 {
		return nil, errors.New("purchase price is required")
	}
	salePrice := 0.0
	if req.SalePriceBag != nil {
		salePrice = *req.SalePriceBag
	} else {
		salePrice, err = s.repo.ProductSalePrice(ctx, req.ProductID)
		if err != nil {
			return nil, err
		}
	}
	if salePrice <= 0 {
		return nil, errors.New("sale price is required")
	}

	docDate, err := time.Parse("2006-01-02", req.DocDate)
	if err != nil {
		return nil, errors.New("invalid doc_date format, use YYYY-MM-DD")
	}
	supplierID := req.SupplierID
	if supplierID == 0 {
		supplierID, err = s.repo.EnsureSupplier(ctx, "Без поставщика")
		if err != nil {
			return nil, err
		}
	}

	rec := &models.Receipt{
		DocNumber:    req.DocNumber,
		DocDate:      docDate,
		SupplierID:   supplierID,
		ProductID:    req.ProductID,
		QtyTon:       req.QtyTon,
		UnitPriceTon: req.UnitPriceTon,
		SalePriceBag: &salePrice,
		BatchKey:     req.BatchKey,
		Status:       "posted",
		Notes:        req.Notes,
		CreatedBy:    &userID,
	}
	if err := s.repo.Create(ctx, rec); err != nil {
		return nil, err
	}
	if err := s.repo.SaveSalePrice(ctx, req.ProductID, salePrice); err != nil {
		return rec, err
	}
	return rec, nil
}

func (s *ReceiptService) CreateBatch(ctx context.Context, reqs []*models.CreateReceiptRequest, userID int64) ([]*models.Receipt, error) {
	if len(reqs) == 0 {
		return nil, errors.New("at least one brand is required")
	}
	out := make([]*models.Receipt, 0, len(reqs))
	for _, req := range reqs {
		rec, err := s.Create(ctx, req, userID)
		if err != nil {
			return out, err
		}
		out = append(out, rec)
	}
	return out, nil
}

func (s *ReceiptService) Cancel(ctx context.Context, id int64) error {
	rec, err := s.repo.GetByID(ctx, id)
	if err != nil {
		return err
	}
	if rec == nil {
		return errors.New("receipt not found")
	}
	return s.repo.Cancel(ctx, id)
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
