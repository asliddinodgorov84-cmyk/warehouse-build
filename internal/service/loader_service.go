package service

import (
	"context"
	"errors"
	"time"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type LoaderService struct {
	loaderRepo  *repository.LoaderRepo
	workRepo    *repository.LoaderWorkRepo
	productRepo *repository.ProductRepo
}

func NewLoaderService(loaderRepo *repository.LoaderRepo, workRepo *repository.LoaderWorkRepo,
	productRepo *repository.ProductRepo) *LoaderService {
	return &LoaderService{loaderRepo: loaderRepo, workRepo: workRepo, productRepo: productRepo}
}

func (s *LoaderService) CreateLoader(ctx context.Context, l *models.Loader, userID int64) (*models.Loader, error) {
	if l.HireDate.IsZero() {
		l.HireDate = time.Now()
	}
	l.IsActive = true
	return l, s.loaderRepo.Create(ctx, l)
}

func (s *LoaderService) GetLoader(ctx context.Context, id int64) (*models.Loader, error) {
	return s.loaderRepo.GetByID(ctx, id)
}

func (s *LoaderService) ListLoaders(ctx context.Context, activeOnly bool) ([]*models.Loader, error) {
	return s.loaderRepo.List(ctx, activeOnly)
}

func (s *LoaderService) UpdateLoader(ctx context.Context, id int64, l *models.Loader, userID int64) (*models.Loader, error) {
	existing, err := s.loaderRepo.GetByID(ctx, id)
	if err != nil {
		return nil, err
	}
	if existing == nil {
		return nil, errors.New("loader not found")
	}
	l.ID = id
	return l, s.loaderRepo.Update(ctx, l)
}

func (s *LoaderService) DeleteLoader(ctx context.Context, id int64) error {
	return s.loaderRepo.Delete(ctx, id)
}

func (s *LoaderService) CreateWork(ctx context.Context, req *models.CreateLoaderWorkRequest, userID int64) (*models.LoaderWork, error) {
	// Verify loader exists
	loader, err := s.loaderRepo.GetByID(ctx, req.LoaderID)
	if err != nil {
		return nil, err
	}
	if loader == nil {
		return nil, errors.New("loader not found")
	}
	if !loader.IsActive {
		return nil, errors.New("loader is not active")
	}

	workDate, err := time.Parse("2006-01-02", req.WorkDate)
	if err != nil {
		return nil, errors.New("invalid work_date format, use YYYY-MM-DD")
	}

	// Validate shift times
	_, err = time.Parse("15:04", req.ShiftStart)
	if err != nil {
		return nil, errors.New("invalid shift_start format, use HH:MM")
	}
	_, err = time.Parse("15:04", req.ShiftEnd)
	if err != nil {
		return nil, errors.New("invalid shift_end format, use HH:MM")
	}

	// Verify product if provided
	if req.ProductID != nil {
		product, err := s.productRepo.GetByID(ctx, *req.ProductID)
		if err != nil {
			return nil, err
		}
		if product == nil {
			return nil, errors.New("product not found")
		}
	}

	work := &models.LoaderWork{
		LoaderID:     req.LoaderID,
		WorkDate:     workDate,
		ShiftStart:   req.ShiftStart,
		ShiftEnd:     req.ShiftEnd,
		ProductID:    req.ProductID,
		TonsMoved:    req.TonsMoved,
		WorkType:     req.WorkType,
		LocationFrom: req.LocationFrom,
		LocationTo:   req.LocationTo,
		RatePerTon:   req.RatePerTon,
		RatePerHour:  req.RatePerHour,
		Notes:        req.Notes,
		CreatedBy:    &userID,
	}
	return work, s.workRepo.Create(ctx, work)
}

func (s *LoaderService) GetWork(ctx context.Context, id int64) (*models.LoaderWork, error) {
	return s.workRepo.GetByID(ctx, id)
}

func (s *LoaderService) ListWork(ctx context.Context, page, pageSize int, loaderID *int64, fromDate, toDate *string) ([]*models.LoaderWork, int64, error) {
	return s.workRepo.List(ctx, page, pageSize, loaderID, fromDate, toDate)
}

func (s *LoaderService) GetProductivity(ctx context.Context, fromDate, toDate string) ([]*models.LoaderProductivity, error) {
	// Default to current month if not specified
	if fromDate == "" {
		now := time.Now()
		fromDate = time.Date(now.Year(), now.Month(), 1, 0, 0, 0, 0, now.Location()).Format("2006-01-02")
	}
	if toDate == "" {
		now := time.Now()
		toDate = time.Date(now.Year(), now.Month()+1, 0, 23, 59, 59, 0, now.Location()).Format("2006-01-02")
	}
	return s.workRepo.GetProductivity(ctx, fromDate, toDate)
}

func (s *LoaderService) GetLoaderEarnings(ctx context.Context, loaderID int64, fromDate, toDate string) (float64, error) {
	return s.workRepo.SumEarnings(ctx, loaderID, fromDate, toDate)
}