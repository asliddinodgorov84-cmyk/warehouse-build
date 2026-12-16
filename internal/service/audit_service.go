package service

import (
	"context"
	"strconv"

	"warehouse/internal/models"
	"warehouse/internal/repository"
)

type AuditService struct {
	repo *repository.AuditRepo
}

func NewAuditService(repo *repository.AuditRepo) *AuditService {
	return &AuditService{repo: repo}
}

func (s *AuditService) List(ctx context.Context, table, record, search string, limit int) ([]models.AuditEntry, error) {
	var recordID *int64
	if record != "" {
		id, err := strconv.ParseInt(record, 10, 64)
		if err != nil {
			return nil, err
		}
		recordID = &id
	}
	return s.repo.List(ctx, table, recordID, search, limit)
}
