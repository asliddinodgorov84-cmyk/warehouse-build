package service

import (
	"context"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type DeviceService struct {
	repo *repository.DeviceRepo
}

func NewDeviceService(repo *repository.DeviceRepo) *DeviceService {
	return &DeviceService{repo: repo}
}

func (s *DeviceService) Register(ctx context.Context, req *models.RegisterDeviceRequest, userID int64) (*models.Device, error) {
	device := &models.Device{
		Token:    req.Token,
		Platform: req.Platform,
		Phone:    req.Phone,
	}
	return device, s.repo.Upsert(ctx, userID, device)
}

func (s *DeviceService) Tokens(ctx context.Context) ([]string, error) {
	return s.repo.ListTokens(ctx)
}
