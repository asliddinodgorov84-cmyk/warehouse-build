package repository

import (
	"context"
	"fmt"
	"strconv"
	"strings"

	"github.com/jackc/pgx/v5/pgxpool"
	"golang.org/x/crypto/bcrypt"
	"warehouse/internal/models"
)

type Account struct {
	ID       int64
	Username string
	FullName string
	Role     string
	Hash     string
	Active   bool
}

type AccountRepo struct{ pool *pgxpool.Pool }

func NewAccountRepo(pool *pgxpool.Pool) *AccountRepo { return &AccountRepo{pool: pool} }

func (r *AccountRepo) Migrate(ctx context.Context, loginPassword string) error {
	if strings.TrimSpace(loginPassword) == "" {
		return fmt.Errorf("LOGIN_PASSWORD is required (set it in the environment)")
	}
	hash, err := bcrypt.GenerateFromPassword([]byte(loginPassword), bcrypt.DefaultCost)
	if err != nil {
		return err
	}
	statements := []string{
		`ALTER TABLE app_users ADD COLUMN IF NOT EXISTS password_hash TEXT`,
		`INSERT INTO app_users (username, full_name, role)
		 VALUES ('boss', 'Руководитель', 'manager')
		 ON CONFLICT (username) DO NOTHING`,
		`INSERT INTO app_users (username, full_name, role)
		 VALUES ('hikmat', 'Hikmat', 'worker'), ('azam', 'Azam', 'worker')
		 ON CONFLICT (username) DO NOTHING`,
		`INSERT INTO warehouses (name, created_by)
		 SELECT 'Asosiy ombor', id FROM app_users
		 WHERE role = 'manager' AND NOT EXISTS (SELECT 1 FROM warehouses)
		 ORDER BY id LIMIT 1`,
		`UPDATE sales SET warehouse_id = (SELECT id FROM warehouses ORDER BY id LIMIT 1)
		 WHERE warehouse_id IS NULL AND EXISTS (SELECT 1 FROM warehouses)`,
		`CREATE TABLE IF NOT EXISTS debt_notices (
		    id BIGSERIAL PRIMARY KEY,
		    debt_id BIGINT REFERENCES debts(id),
		    phone VARCHAR(30) NOT NULL DEFAULT '',
		    buyer_name VARCHAR(255) NOT NULL DEFAULT '',
		    title TEXT NOT NULL DEFAULT '',
		    body TEXT NOT NULL,
		    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
		 )`,
		`CREATE TABLE IF NOT EXISTS report_deliveries (
		    id BIGSERIAL PRIMARY KEY,
		    recipient_id BIGINT REFERENCES app_users(id),
		    recipient_name VARCHAR(255) NOT NULL,
		    body TEXT NOT NULL,
		    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
		 )`,
	}
	for _, statement := range statements {
		if _, err := r.pool.Exec(ctx, statement); err != nil {
			return err
		}
	}
	_, err = r.pool.Exec(ctx, `
		UPDATE app_users
		SET password_hash = $1
		WHERE username IN ('admin', 'boss') AND (password_hash IS NULL OR password_hash = '')`, string(hash))
	if err != nil {
		return err
	}
	_, err = r.pool.Exec(ctx, `
		INSERT INTO debt_notices (debt_id, phone, buyer_name, title, body)
		SELECT d.id, COALESCE(c.phone, ''), c.name, 'Qarz muddati',
		       'Qarz: ' || c.name || ', ' || trim(to_char(d.amount_ton, 'FM999990.000'))
		       || ' tonna, ' || trim(to_char(d.amount_money, 'FM999999990.00'))
		       || ', muddat ' || to_char(d.due_at AT TIME ZONE 'Asia/Tashkent', 'YYYY-MM-DD HH24:MI')
		FROM debts d
		JOIN counterparties c ON c.id = d.buyer_id
		WHERE d.status IN ('open', 'partial', 'overdue')
		  AND NOT EXISTS (SELECT 1 FROM debt_notices n WHERE n.debt_id = d.id)`)
	return err
}

func (r *AccountRepo) ByUsername(ctx context.Context, username string) (*Account, error) {
	account := &Account{}
	err := r.pool.QueryRow(ctx, `
		SELECT id, username, full_name, role, COALESCE(password_hash, ''), is_active
		FROM app_users WHERE username = $1`, strings.TrimSpace(username)).Scan(
		&account.ID, &account.Username, &account.FullName, &account.Role, &account.Hash, &account.Active,
	)
	if err != nil {
		return nil, err
	}
	return account, nil
}

func (r *AccountRepo) SaveDebtNotice(ctx context.Context, phone, title, body string, data map[string]string) error {
	var debtID *int64
	if raw := strings.TrimSpace(data["debt_id"]); raw != "" {
		if parsed, err := strconv.ParseInt(raw, 10, 64); err == nil {
			debtID = &parsed
		}
	}
	buyer := data["buyer_name"]
	_, err := r.pool.Exec(ctx, `
		INSERT INTO debt_notices (debt_id, phone, buyer_name, title, body)
		VALUES ($1, $2, $3, $4, $5)`, debtID, phone, buyer, title, body)
	return err
}

func (r *AccountRepo) ListDebtNotices(ctx context.Context) ([]models.DebtNotice, error) {
	rows, err := r.pool.Query(ctx, `
		SELECT id, COALESCE(buyer_name, ''), COALESCE(phone, ''), body, created_at
		FROM debt_notices
		ORDER BY created_at DESC, id DESC
		LIMIT 30`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []models.DebtNotice{}
	for rows.Next() {
		var notice models.DebtNotice
		if err := rows.Scan(&notice.ID, &notice.BuyerName, &notice.Phone, &notice.Body, &notice.CreatedAt); err != nil {
			return nil, err
		}
		out = append(out, notice)
	}
	return out, rows.Err()
}

func (r *AccountRepo) DeliverReport(ctx context.Context, body string) ([]string, error) {
	rows, err := r.pool.Query(ctx, `
		INSERT INTO report_deliveries (recipient_id, recipient_name, body)
		SELECT id, full_name, $1
		FROM app_users
		WHERE username IN ('boss', 'hikmat', 'azam') AND is_active
		ORDER BY CASE username WHEN 'boss' THEN 1 WHEN 'hikmat' THEN 2 ELSE 3 END
		RETURNING recipient_name`, body)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var names []string
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			return nil, err
		}
		names = append(names, name)
	}
	return names, rows.Err()
}
