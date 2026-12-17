package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type CounterpartyRepo struct{ pool *pgxpool.Pool }

func NewCounterpartyRepo(pool *pgxpool.Pool) *CounterpartyRepo { return &CounterpartyRepo{pool: pool} }

func (r *CounterpartyRepo) Create(ctx context.Context, c *models.Counterparty) error {
	query := `INSERT INTO counterparties (name, inn, phone, email, address, is_supplier, is_buyer) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, created_at, updated_at`
	return r.pool.QueryRow(ctx, query, c.Name, c.INN, c.Phone, c.Email, c.Address, c.IsSupplier, c.IsBuyer).Scan(&c.ID, &c.CreatedAt, &c.UpdatedAt)
}

func (r *CounterpartyRepo) GetByID(ctx context.Context, id int64) (*models.Counterparty, error) {
	c := &models.Counterparty{}
	query := `SELECT id, name, COALESCE(inn, ''), COALESCE(phone, ''), COALESCE(email, ''), COALESCE(address, ''), is_supplier, is_buyer, created_at, updated_at FROM counterparties WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(&c.ID, &c.Name, &c.INN, &c.Phone, &c.Email, &c.Address, &c.IsSupplier, &c.IsBuyer, &c.CreatedAt, &c.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return c, err
}

func (r *CounterpartyRepo) List(ctx context.Context, page, pageSize int, search string, isSupplier, isBuyer *bool) ([]*models.Counterparty, int64, error) {
	offset := (page - 1) * pageSize
	where := "WHERE 1=1"
	args := []interface{}{}
	argIdx := 1

	if search != "" {
		where += fmt.Sprintf(" AND (name ILIKE $%d OR inn ILIKE $%d)", argIdx, argIdx)
		args = append(args, "%"+search+"%")
		argIdx++
	}
	if isSupplier != nil {
		where += fmt.Sprintf(" AND is_supplier = $%d", argIdx)
		args = append(args, *isSupplier)
		argIdx++
	}
	if isBuyer != nil {
		where += fmt.Sprintf(" AND is_buyer = $%d", argIdx)
		args = append(args, *isBuyer)
		argIdx++
	}

	countQuery := "SELECT COUNT(*) FROM counterparties " + where
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT id, name, COALESCE(inn, ''), COALESCE(phone, ''), COALESCE(email, ''), COALESCE(address, ''), is_supplier, is_buyer, created_at, updated_at
		FROM counterparties %s
		ORDER BY name LIMIT $%d OFFSET $%d`, where, argIdx, argIdx+1)
	args = append(args, pageSize, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var counterparties []*models.Counterparty
	for rows.Next() {
		c := &models.Counterparty{}
		if err := rows.Scan(&c.ID, &c.Name, &c.INN, &c.Phone, &c.Email, &c.Address, &c.IsSupplier, &c.IsBuyer, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, 0, err
		}
		counterparties = append(counterparties, c)
	}
	return counterparties, total, rows.Err()
}

func (r *CounterpartyRepo) Update(ctx context.Context, c *models.Counterparty) error {
	_, err := r.pool.Exec(ctx, `UPDATE counterparties SET name=$1, inn=$2, phone=$3, email=$4, address=$5, is_supplier=$6, is_buyer=$7, updated_at=now() WHERE id=$8`,
		c.Name, c.INN, c.Phone, c.Email, c.Address, c.IsSupplier, c.IsBuyer, c.ID)
	return err
}

func (r *CounterpartyRepo) Delete(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, "DELETE FROM counterparties WHERE id=$1", id)
	return err
}

func (r *CounterpartyRepo) GetSuppliers(ctx context.Context) ([]*models.Counterparty, error) {
	return r.listByType(ctx, true, false)
}

func (r *CounterpartyRepo) GetBuyers(ctx context.Context) ([]*models.Counterparty, error) {
	return r.listByType(ctx, false, true)
}

func (r *CounterpartyRepo) listByType(ctx context.Context, supplier, buyer bool) ([]*models.Counterparty, error) {
	query := `SELECT id, name, COALESCE(inn, ''), COALESCE(phone, ''), COALESCE(email, ''), COALESCE(address, ''), is_supplier, is_buyer, created_at, updated_at FROM counterparties WHERE is_supplier=$1 AND is_buyer=$2 ORDER BY name`
	rows, err := r.pool.Query(ctx, query, supplier, buyer)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var result []*models.Counterparty
	for rows.Next() {
		c := &models.Counterparty{}
		if err := rows.Scan(&c.ID, &c.Name, &c.INN, &c.Phone, &c.Email, &c.Address, &c.IsSupplier, &c.IsBuyer, &c.CreatedAt, &c.UpdatedAt); err != nil {
			return nil, err
		}
		result = append(result, c)
	}
	return result, rows.Err()
}