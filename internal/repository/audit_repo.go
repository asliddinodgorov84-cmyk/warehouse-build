package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type AuditRepo struct{ pool *pgxpool.Pool }

func NewAuditRepo(pool *pgxpool.Pool) *AuditRepo { return &AuditRepo{pool: pool} }

func (r *AuditRepo) List(ctx context.Context, table string, recordID *int64, search string, limit int) ([]models.AuditEntry, error) {
	if limit <= 0 || limit > 200 {
		limit = 50
	}
	rows, err := r.pool.Query(ctx, `
		SELECT a.id, a.table_name, a.record_id, a.action,
		       COALESCE(a.changed_fields, '{}'),
		       COALESCE(a.reason, ''),
		       COALESCE(u.full_name, ''),
		       a.created_at,
		       a.old_data,
		       a.new_data
		FROM audit_log a
		LEFT JOIN app_users u ON u.id = a.user_id
		WHERE ($1 = '' OR a.table_name = $1)
		  AND ($2::bigint IS NULL OR a.record_id = $2)
		  AND (
		    $3 = ''
		    OR COALESCE(a.reason, '') ILIKE '%' || $3 || '%'
		    OR COALESCE(u.full_name, '') ILIKE '%' || $3 || '%'
		    OR a.action ILIKE '%' || $3 || '%'
		    OR a.table_name ILIKE '%' || $3 || '%'
		  )
		ORDER BY a.created_at DESC
		LIMIT $4`, table, recordID, search, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var entries []models.AuditEntry
	for rows.Next() {
		var e models.AuditEntry
		if err := rows.Scan(
			&e.ID, &e.TableName, &e.RecordID, &e.Action,
			&e.ChangedFields, &e.Reason, &e.UserName, &e.CreatedAt,
			&e.OldData, &e.NewData,
		); err != nil {
			return nil, err
		}
		entries = append(entries, e)
	}
	return entries, rows.Err()
}
