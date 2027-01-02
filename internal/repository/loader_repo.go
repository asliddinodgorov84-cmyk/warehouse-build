package repository

import (
	"context"
	"database/sql"
	"fmt"

	"github.com/jackc/pgx/v5/pgxpool"
	"warehouse/internal/models"
)

type LoaderRepo struct{ pool *pgxpool.Pool }

func NewLoaderRepo(pool *pgxpool.Pool) *LoaderRepo { return &LoaderRepo{pool: pool} }

func (r *LoaderRepo) Create(ctx context.Context, l *models.Loader) error {
	query := `INSERT INTO loaders (full_name, phone, hire_date, is_active) VALUES ($1,$2,$3,$4) RETURNING id, created_at, updated_at`
	return r.pool.QueryRow(ctx, query, l.FullName, l.Phone, l.HireDate, l.IsActive).Scan(&l.ID, &l.CreatedAt, &l.UpdatedAt)
}

func (r *LoaderRepo) GetByID(ctx context.Context, id int64) (*models.Loader, error) {
	l := &models.Loader{}
	query := `SELECT id, full_name, COALESCE(phone, ''), hire_date, is_active, created_at, updated_at FROM loaders WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(&l.ID, &l.FullName, &l.Phone, &l.HireDate, &l.IsActive, &l.CreatedAt, &l.UpdatedAt)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return l, err
}

func (r *LoaderRepo) List(ctx context.Context, activeOnly bool) ([]*models.Loader, error) {
	query := `SELECT id, full_name, COALESCE(phone, ''), hire_date, is_active, created_at, updated_at FROM loaders`
	if activeOnly {
		query += " WHERE is_active"
	}
	query += " ORDER BY full_name"
	rows, err := r.pool.Query(ctx, query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var loaders []*models.Loader
	for rows.Next() {
		l := &models.Loader{}
		if err := rows.Scan(&l.ID, &l.FullName, &l.Phone, &l.HireDate, &l.IsActive, &l.CreatedAt, &l.UpdatedAt); err != nil {
			return nil, err
		}
		loaders = append(loaders, l)
	}
	return loaders, rows.Err()
}

func (r *LoaderRepo) Update(ctx context.Context, l *models.Loader) error {
	_, err := r.pool.Exec(ctx, `UPDATE loaders SET full_name=$1, phone=$2, hire_date=$3, is_active=$4, updated_at=now() WHERE id=$5`,
		l.FullName, l.Phone, l.HireDate, l.IsActive, l.ID)
	return err
}

func (r *LoaderRepo) Delete(ctx context.Context, id int64) error {
	_, err := r.pool.Exec(ctx, "DELETE FROM loaders WHERE id=$1", id)
	return err
}

// LoaderWorkRepo handles loader work records
type LoaderWorkRepo struct{ pool *pgxpool.Pool }

func NewLoaderWorkRepo(pool *pgxpool.Pool) *LoaderWorkRepo { return &LoaderWorkRepo{pool: pool} }

func (r *LoaderWorkRepo) Create(ctx context.Context, w *models.LoaderWork) error {
	query := `
		INSERT INTO loader_work (loader_id, work_date, shift_start, shift_end, product_id, tons_moved,
			work_type, location_from, location_to, rate_per_ton, rate_per_hour, notes, created_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)
		RETURNING id, hours_worked, pcs_moved, earnings, created_at, updated_at`
	return r.pool.QueryRow(ctx, query,
		w.LoaderID, w.WorkDate, w.ShiftStart, w.ShiftEnd, w.ProductID, w.TonsMoved,
		w.WorkType, w.LocationFrom, w.LocationTo, w.RatePerTon, w.RatePerHour, w.Notes, w.CreatedBy,
	).Scan(&w.ID, &w.HoursWorked, &w.PcsMoved, &w.Earnings, &w.CreatedAt, &w.UpdatedAt)
}

func (r *LoaderWorkRepo) GetByID(ctx context.Context, id int64) (*models.LoaderWork, error) {
	w := &models.LoaderWork{}
	query := `SELECT id, loader_id, work_date,
		to_char(shift_start, 'HH24:MI:SS'), to_char(shift_end, 'HH24:MI:SS'), hours_worked, product_id,
		tons_moved, pcs_moved, work_type, COALESCE(location_from, ''), COALESCE(location_to, ''), rate_per_ton, rate_per_hour,
		earnings, COALESCE(notes, ''), created_by, created_at, updated_at FROM loader_work WHERE id = $1`
	err := r.pool.QueryRow(ctx, query, id).Scan(
		&w.ID, &w.LoaderID, &w.WorkDate, &w.ShiftStart, &w.ShiftEnd, &w.HoursWorked,
		&w.ProductID, &w.TonsMoved, &w.PcsMoved, &w.WorkType, &w.LocationFrom, &w.LocationTo,
		&w.RatePerTon, &w.RatePerHour, &w.Earnings, &w.Notes, &w.CreatedBy, &w.CreatedAt, &w.UpdatedAt,
	)
	if err == sql.ErrNoRows {
		return nil, nil
	}
	return w, err
}

func (r *LoaderWorkRepo) List(ctx context.Context, page, pageSize int, loaderID *int64, fromDate, toDate *string) ([]*models.LoaderWork, int64, error) {
	offset := (page - 1) * pageSize
	where := "WHERE 1=1"
	args := []interface{}{}
	argIdx := 1

	if loaderID != nil {
		where += fmt.Sprintf(" AND loader_id = $%d", argIdx)
		args = append(args, *loaderID)
		argIdx++
	}
	if fromDate != nil {
		where += fmt.Sprintf(" AND work_date >= $%d", argIdx)
		args = append(args, *fromDate)
		argIdx++
	}
	if toDate != nil {
		where += fmt.Sprintf(" AND work_date <= $%d", argIdx)
		args = append(args, *toDate)
		argIdx++
	}

	countQuery := "SELECT COUNT(*) FROM loader_work " + where
	var total int64
	if err := r.pool.QueryRow(ctx, countQuery, args...).Scan(&total); err != nil {
		return nil, 0, err
	}

	query := fmt.Sprintf(`
		SELECT id, loader_id, work_date,
			to_char(shift_start, 'HH24:MI:SS'), to_char(shift_end, 'HH24:MI:SS'), hours_worked, product_id,
			tons_moved, pcs_moved, work_type, COALESCE(location_from, ''), COALESCE(location_to, ''),
			rate_per_ton, rate_per_hour, earnings, COALESCE(notes, ''), created_by, created_at, updated_at
		FROM loader_work %s
		ORDER BY work_date DESC, id DESC LIMIT $%d OFFSET $%d`, where, argIdx, argIdx+1)
	args = append(args, pageSize, offset)

	rows, err := r.pool.Query(ctx, query, args...)
	if err != nil {
		return nil, 0, err
	}
	defer rows.Close()

	var works []*models.LoaderWork
	for rows.Next() {
		w := &models.LoaderWork{}
		if err := rows.Scan(
			&w.ID, &w.LoaderID, &w.WorkDate, &w.ShiftStart, &w.ShiftEnd, &w.HoursWorked,
			&w.ProductID, &w.TonsMoved, &w.PcsMoved, &w.WorkType, &w.LocationFrom, &w.LocationTo,
			&w.RatePerTon, &w.RatePerHour, &w.Earnings, &w.Notes, &w.CreatedBy, &w.CreatedAt, &w.UpdatedAt,
		); err != nil {
			return nil, 0, err
		}
		works = append(works, w)
	}
	return works, total, rows.Err()
}

func (r *LoaderWorkRepo) GetProductivity(ctx context.Context, fromDate, toDate string) ([]*models.LoaderProductivity, error) {
	query := `
		SELECT l.id, l.full_name, DATE_TRUNC('month', lw.work_date) as month,
			COUNT(*) as shifts_count,
			SUM(lw.hours_worked) as total_hours,
			SUM(lw.tons_moved) as total_tons,
			SUM(lw.pcs_moved) as total_pcs,
			SUM(lw.earnings) as total_earnings,
			COALESCE(ROUND(AVG(lw.tons_moved / NULLIF(lw.hours_worked, 0)), 2), 0) as avg_tons_per_hour
		FROM loaders l
		JOIN loader_work lw ON lw.loader_id = l.id
		WHERE l.is_active AND lw.work_date >= $1 AND lw.work_date <= $2
		GROUP BY l.id, l.full_name, DATE_TRUNC('month', lw.work_date)
		ORDER BY month DESC, l.full_name`
	rows, err := r.pool.Query(ctx, query, fromDate, toDate)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var productivity []*models.LoaderProductivity
	for rows.Next() {
		p := &models.LoaderProductivity{}
		if err := rows.Scan(
			&p.LoaderID, &p.FullName, &p.Month, &p.ShiftsCount,
			&p.TotalHours, &p.TotalTons, &p.TotalPcs, &p.TotalEarnings, &p.AvgTonsPerHour,
		); err != nil {
			return nil, err
		}
		productivity = append(productivity, p)
	}
	return productivity, rows.Err()
}

func (r *LoaderWorkRepo) SumEarnings(ctx context.Context, loaderID int64, fromDate, toDate string) (float64, error) {
	where := "WHERE loader_id = $1"
	args := []interface{}{loaderID}
	n := 2
	if fromDate != "" {
		where += fmt.Sprintf(" AND work_date >= $%d", n)
		args = append(args, fromDate)
		n++
	}
	if toDate != "" {
		where += fmt.Sprintf(" AND work_date <= $%d", n)
		args = append(args, toDate)
	}
	var total float64
	err := r.pool.QueryRow(ctx, `SELECT COALESCE(SUM(earnings), 0) FROM loader_work `+where, args...).Scan(&total)
	return total, err
}