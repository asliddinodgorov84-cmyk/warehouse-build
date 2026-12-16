package repository

import (
	"context"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type DeviceRepo struct{ pool *pgxpool.Pool }

func NewDeviceRepo(pool *pgxpool.Pool) *DeviceRepo { return &DeviceRepo{pool: pool} }

func (r *DeviceRepo) Upsert(ctx context.Context, userID int64, d *models.Device) error {
	const query = `
		INSERT INTO device_tokens (user_id, token, platform, phone)
		VALUES ($1, $2, $3, NULLIF($4, ''))
		ON CONFLICT (token) DO UPDATE
		SET user_id = EXCLUDED.user_id,
		    platform = EXCLUDED.platform,
		    phone = EXCLUDED.phone,
		    last_seen_at = now()
		RETURNING id`
	return r.pool.QueryRow(ctx, query, userID, d.Token, d.Platform, d.Phone).Scan(&d.ID)
}

func (r *DeviceRepo) ListTokens(ctx context.Context) ([]string, error) {
	rows, err := r.pool.Query(ctx, `SELECT token FROM device_tokens ORDER BY last_seen_at DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var tokens []string
	for rows.Next() {
		var token string
		if err := rows.Scan(&token); err != nil {
			return nil, err
		}
		tokens = append(tokens, token)
	}
	return tokens, rows.Err()
}

// ListPhonesByRole returns distinct phone numbers registered for users of a role.
// Admin is the operator who must get a separate debt reminder.
func (r *DeviceRepo) ListPhonesByRole(ctx context.Context, role string) ([]string, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT DISTINCT dt.phone
		FROM device_tokens dt
		JOIN app_users u ON u.id = dt.user_id
		WHERE u.role = $1 AND u.is_active AND NULLIF(dt.phone, '') IS NOT NULL
		ORDER BY dt.phone`, role)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var phones []string
	for rows.Next() {
		var phone string
		if err := rows.Scan(&phone); err != nil {
			return nil, err
		}
		phones = append(phones, phone)
	}
	return phones, rows.Err()
}
