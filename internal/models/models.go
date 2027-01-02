package models

import (
	"encoding/json"
	"time"
)

type Unit struct {
	ID   int16  `json:"id"`
	Code string `json:"code"`
	Name string `json:"name"`
}

type AuditEntry struct {
	ID            int64           `json:"id"`
	TableName     string          `json:"table_name"`
	RecordID      int64           `json:"record_id"`
	Action        string          `json:"action"`
	ChangedFields []string        `json:"changed_fields"`
	Reason        string          `json:"reason"`
	UserName      string          `json:"user_name"`
	CreatedAt     time.Time       `json:"created_at"`
	OldData       json.RawMessage `json:"old_data,omitempty"`
	NewData       json.RawMessage `json:"new_data,omitempty"`
}

// Product represents a product with dual unit support
type Product struct {
	ID                  int64     `json:"id"`
	SKU                 string    `json:"sku"`
	Name                string    `json:"name"`
	NameRu              string    `json:"name_ru,omitempty"`
	NameUz              string    `json:"name_uz,omitempty"`
	NameTg              string    `json:"name_tg,omitempty"`
	SalePriceBag        *float64  `json:"sale_price_bag,omitempty"`
	Description         string    `json:"description,omitempty"`
	BaseUnitID          int16     `json:"base_unit_id"`
	SecondaryUnitID     *int16    `json:"secondary_unit_id,omitempty"`
	ConversionFactor    float64   `json:"conversion_factor"`
	ConversionPrecision int16     `json:"conversion_precision"`
	WeightPerUnitKg     *float64  `json:"weight_per_unit_kg,omitempty"`
	MinStockTon         float64   `json:"min_stock_ton"`
	IsActive            bool      `json:"is_active"`
	CreatedAt           time.Time `json:"created_at"`
	UpdatedAt           time.Time `json:"updated_at"`
}

// Receipt represents an incoming goods receipt
type Receipt struct {
	ID           int64     `json:"id"`
	DocNumber    string    `json:"doc_number"`
	DocDate      time.Time `json:"doc_date"`
	SupplierID   int64     `json:"supplier_id"`
	ProductID    int64     `json:"product_id"`
	QtyTon       float64   `json:"qty_ton"`
	QtyPcs       float64   `json:"qty_pcs"`
	UnitPriceTon *float64  `json:"unit_price_ton,omitempty"`
	SalePriceBag *float64  `json:"sale_price_bag,omitempty"`
	BatchKey     string    `json:"batch_key,omitempty"`
	TotalAmount  float64   `json:"total_amount"`
	Status       string    `json:"status"`
	Notes        string    `json:"notes,omitempty"`
	CreatedBy    *int64    `json:"created_by,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// Sale represents a sales transaction
type Sale struct {
	ID           int64     `json:"id"`
	DocNumber    string    `json:"doc_number"`
	DocDate      time.Time `json:"doc_date"`
	BuyerID      int64     `json:"buyer_id"`
	ProductID    int64     `json:"product_id"`
	QtyTon       float64   `json:"qty_ton"`
	QtyPcs       float64   `json:"qty_pcs"`
	UnitPriceTon float64   `json:"unit_price_ton"`
	TotalAmount  float64   `json:"total_amount"`
	DebtID       *int64    `json:"debt_id,omitempty"`
	WarehouseID  *int64    `json:"warehouse_id,omitempty"`
	Status       string    `json:"status"`
	Notes        string    `json:"notes,omitempty"`
	LoaderID     *int64    `json:"loader_id,omitempty"`
	LoaderName   string    `json:"loader_name,omitempty"`
	LoaderBags   float64   `json:"loader_bags"`
	LoaderPay    float64   `json:"loader_pay"`
	BelowCost    bool      `json:"below_cost,omitempty"`
	CreatedBy    *int64    `json:"created_by,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// Debt represents a buyer's debt with due date/time
type Debt struct {
	ID          int64      `json:"id"`
	BuyerID     int64      `json:"buyer_id"`
	SaleID      *int64     `json:"sale_id,omitempty"`
	AmountTon   float64    `json:"amount_ton"`
	AmountPcs   float64    `json:"amount_pcs"`
	AmountMoney float64    `json:"amount_money"`
	DueAt       time.Time  `json:"due_at"` // deadline with time precision
	ReturnedAt  *time.Time `json:"returned_at,omitempty"`
	Status      string     `json:"status"` // open, partial, closed, overdue, written_off
	Notes       string     `json:"notes,omitempty"`
	CreatedBy   *int64     `json:"created_by,omitempty"`
	CreatedAt   time.Time  `json:"created_at"`
	UpdatedAt   time.Time  `json:"updated_at"`
}

// DebtPayment represents a payment towards a debt
type DebtPayment struct {
	ID            int64     `json:"id"`
	DebtID        int64     `json:"debt_id"`
	PaymentDate   time.Time `json:"payment_date"`
	AmountTon     float64   `json:"amount_ton"`
	AmountMoney   float64   `json:"amount_money"`
	PaymentMethod string    `json:"payment_method"`
	Notes         string    `json:"notes,omitempty"`
	CreatedBy     *int64    `json:"created_by,omitempty"`
	CreatedAt     time.Time `json:"created_at"`
}

// Loader represents a warehouse loader
type Loader struct {
	ID        int64     `json:"id"`
	FullName  string    `json:"full_name"`
	Phone     string    `json:"phone,omitempty"`
	HireDate  time.Time `json:"hire_date"`
	IsActive  bool      `json:"is_active"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

// LoaderWork represents a loader's shift/work record
type LoaderWork struct {
	ID           int64     `json:"id"`
	LoaderID     int64     `json:"loader_id"`
	WorkDate     time.Time `json:"work_date"`
	ShiftStart   string    `json:"shift_start"` // HH:MM:SS
	ShiftEnd     string    `json:"shift_end"`   // HH:MM:SS
	HoursWorked  float64   `json:"hours_worked"`
	ProductID    *int64    `json:"product_id,omitempty"`
	TonsMoved    float64   `json:"tons_moved"`
	PcsMoved     float64   `json:"pcs_moved"`
	WorkType     string    `json:"work_type"`
	LocationFrom string    `json:"location_from,omitempty"`
	LocationTo   string    `json:"location_to,omitempty"`
	RatePerTon   *float64  `json:"rate_per_ton,omitempty"`
	RatePerHour  *float64  `json:"rate_per_hour,omitempty"`
	Earnings     float64   `json:"earnings"`
	Notes        string    `json:"notes,omitempty"`
	CreatedBy    *int64    `json:"created_by,omitempty"`
	CreatedAt    time.Time `json:"created_at"`
	UpdatedAt    time.Time `json:"updated_at"`
}

// Counterparty represents a supplier or buyer
type Counterparty struct {
	ID         int64     `json:"id"`
	Name       string    `json:"name"`
	INN        string    `json:"inn,omitempty"`
	Phone      string    `json:"phone,omitempty"`
	Email      string    `json:"email,omitempty"`
	Address    string    `json:"address,omitempty"`
	IsSupplier bool      `json:"is_supplier"`
	IsBuyer    bool      `json:"is_buyer"`
	CreatedAt  time.Time `json:"created_at"`
	UpdatedAt  time.Time `json:"updated_at"`
}

// Stock represents current stock level for a product
type Stock struct {
	ProductID        int64    `json:"product_id"`
	SKU              string   `json:"sku"`
	Name             string   `json:"name"`
	BaseUnit         string   `json:"base_unit"`
	ConversionFactor float64  `json:"conversion_factor"`
	TotalReceiptTon  float64  `json:"total_receipt_ton"`
	TotalSalesTon    float64  `json:"total_sales_ton"`
	StockTon         float64  `json:"stock_ton"`
	StockPcs         float64  `json:"stock_pcs"`
	MinStockTon      float64  `json:"min_stock_ton"`
	StockStatus      string   `json:"stock_status"` // OK, LOW
	NameRu           string   `json:"name_ru,omitempty"`
	NameUz           string   `json:"name_uz,omitempty"`
	NameTg           string   `json:"name_tg,omitempty"`
	SalePriceBag     *float64 `json:"sale_price_bag,omitempty"`
}

// LoaderProductivity represents loader KPI for a period
type LoaderProductivity struct {
	LoaderID       int64     `json:"loader_id"`
	FullName       string    `json:"full_name"`
	Month          time.Time `json:"month"`
	ShiftsCount    int       `json:"shifts_count"`
	TotalHours     float64   `json:"total_hours"`
	TotalTons      float64   `json:"total_tons"`
	TotalPcs       float64   `json:"total_pcs"`
	TotalEarnings  float64   `json:"total_earnings"`
	AvgTonsPerHour float64   `json:"avg_tons_per_hour"`
}

// DebtOverdue represents an overdue debt with buyer info
type DebtOverdue struct {
	ID            int64     `json:"id"`
	BuyerName     string    `json:"buyer_name"`
	BuyerPhone    string    `json:"buyer_phone"`
	AmountTon     float64   `json:"amount_ton"`
	AmountMoney   float64   `json:"amount_money"`
	DueAt         time.Time `json:"due_at"`
	DaysOverdue   int       `json:"days_overdue"`
	SaleDocNumber string    `json:"sale_doc_number"`
	SaleDate      time.Time `json:"sale_date"`
}

// PushNotification represents a push notification payload
type PushNotification struct {
	Title  string            `json:"title"`
	Body   string            `json:"body"`
	Data   map[string]string `json:"data,omitempty"`
	Token  string            `json:"token,omitempty"`   // device token
	ChatID string            `json:"chat_id,omitempty"` // for telegram
}

// Request/Response DTOs

type CreateProductRequest struct {
	SKU                 string   `json:"sku" validate:"required,max=50"`
	Name                string   `json:"name" validate:"required,max=255"`
	Description         string   `json:"description,omitempty"`
	BaseUnitID          int16    `json:"base_unit_id" validate:"required"`
	SecondaryUnitID     *int16   `json:"secondary_unit_id,omitempty"`
	ConversionFactor    float64  `json:"conversion_factor" validate:"required,gt=0"`
	ConversionPrecision int16    `json:"conversion_precision,omitempty"`
	WeightPerUnitKg     *float64 `json:"weight_per_unit_kg,omitempty"`
	MinStockTon         float64  `json:"min_stock_ton,omitempty"`
}

type CreateReceiptRequest struct {
	DocNumber    string   `json:"doc_number" validate:"required,max=50"`
	DocDate      string   `json:"doc_date" validate:"required"` // YYYY-MM-DD
	SupplierID   int64    `json:"supplier_id"`
	ProductID    int64    `json:"product_id" validate:"required"`
	QtyTon       float64  `json:"qty_ton" validate:"required,gt=0"`
	UnitPriceTon *float64 `json:"unit_price_ton,omitempty"`
	SalePriceBag *float64 `json:"sale_price_bag,omitempty"`
	BatchKey     string   `json:"batch_key,omitempty"`
	Notes        string   `json:"notes,omitempty"`
}

type CreateSaleRequest struct {
	DocNumber    string  `json:"doc_number" validate:"required,max=50"`
	DocDate      string  `json:"doc_date" validate:"required"`
	BuyerID      int64    `json:"buyer_id"`
	ProductID    int64    `json:"product_id" validate:"required"`
	QtyTon       float64  `json:"qty_ton" validate:"required,gt=0"`
	UnitPriceTon float64  `json:"unit_price_ton" validate:"required,gt=0"`
	Notes        string   `json:"notes,omitempty"`
	CreateDebt   bool     `json:"create_debt,omitempty"`
	DebtDueAt    string   `json:"debt_due_at,omitempty"` // RFC3339 with timezone
	WarehouseID  *int64   `json:"warehouse_id,omitempty"`
	LoaderName   string   `json:"loader_name,omitempty"`
	LoaderBags   *float64 `json:"loader_bags,omitempty"`
}

type DebtNotice struct {
	ID        int64     `json:"id"`
	BuyerName string    `json:"buyer_name"`
	Phone     string    `json:"phone"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
}

type CreateDebtRequest struct {
	BuyerID     int64   `json:"buyer_id" validate:"required"`
	SaleID      *int64  `json:"sale_id,omitempty"`
	AmountTon   float64 `json:"amount_ton" validate:"required,gt=0"`
	AmountMoney float64 `json:"amount_money" validate:"required,gt=0"`
	DueAt       string  `json:"due_at" validate:"required"` // RFC3339
	Notes       string  `json:"notes,omitempty"`
}

type CreateDebtPaymentRequest struct {
	DebtID        int64   `json:"debt_id" validate:"required"`
	AmountTon     float64 `json:"amount_ton" validate:"required,gt=0"`
	AmountMoney   float64 `json:"amount_money" validate:"required,gt=0"`
	PaymentMethod string  `json:"payment_method" validate:"required,oneof=cash card transfer offset"`
	Notes         string  `json:"notes,omitempty"`
}

type CreateLoaderWorkRequest struct {
	LoaderID     int64    `json:"loader_id" validate:"required"`
	WorkDate     string   `json:"work_date" validate:"required"`   // YYYY-MM-DD
	ShiftStart   string   `json:"shift_start" validate:"required"` // HH:MM
	ShiftEnd     string   `json:"shift_end" validate:"required"`   // HH:MM
	ProductID    *int64   `json:"product_id,omitempty"`
	TonsMoved    float64  `json:"tons_moved" validate:"required,gte=0"`
	WorkType     string   `json:"work_type" validate:"required,oneof=loading unloading moving packing"`
	LocationFrom string   `json:"location_from,omitempty"`
	LocationTo   string   `json:"location_to,omitempty"`
	RatePerTon   *float64 `json:"rate_per_ton,omitempty"`
	RatePerHour  *float64 `json:"rate_per_hour,omitempty"`
	Notes        string   `json:"notes,omitempty"`
}

type ListQuery struct {
	Page     int    `form:"page,default=1" validate:"min=1"`
	PageSize int    `form:"page_size,default=20" validate:"min=1,max=100"`
	SortBy   string `form:"sort_by"`
	SortDir  string `form:"sort_dir,default=desc" validate:"oneof=asc desc"`
	Search   string `form:"search"`
}

type PaginatedResponse struct {
	Data       interface{} `json:"data"`
	Page       int         `json:"page"`
	PageSize   int         `json:"page_size"`
	Total      int64       `json:"total"`
	TotalPages int         `json:"total_pages"`
}

type ErrorResponse struct {
	Error   string            `json:"error"`
	Code    string            `json:"code,omitempty"`
	Details map[string]string `json:"details,omitempty"`
}

type SuccessResponse struct {
	Message string      `json:"message"`
	Data    interface{} `json:"data,omitempty"`
}

// Auth DTOs
type LoginRequest struct {
	Username string `json:"username" validate:"required"`
	Password string `json:"password" validate:"required"`
}

type UserInfo struct {
	ID       int64  `json:"id"`
	Username string `json:"username"`
	FullName string `json:"full_name"`
	Role     string `json:"role"`
}

type LoginResponse struct {
	Token string   `json:"token"`
	User  UserInfo `json:"user"`
}

type BossSale struct {
	ID            int64     `json:"id"`
	QtyTon        float64   `json:"qty_ton"`
	ProductName   string    `json:"product_name"`
	WarehouseName string    `json:"warehouse_name"`
	AdminName     string    `json:"admin_name"`
	AdminLabel    string    `json:"admin_label"`
	AdminActive   bool      `json:"admin_active"`
	Status        string    `json:"status"`
	DocDate       time.Time `json:"doc_date"`
}

type BossAdmin struct {
	Label    string `json:"label"`
	FullName string `json:"full_name"`
	IsActive bool   `json:"is_active"`
}

type BossSaleView struct {
	Sales   []BossSale  `json:"sales"`
	Admins  []BossAdmin `json:"admins"`
	Notices []string    `json:"notices"`
}

type RegisterDeviceRequest struct {
	Token    string `json:"token" validate:"required,min=8"`
	Platform string `json:"platform" validate:"required,oneof=android ios"`
	Phone    string `json:"phone,omitempty"`
}

type Device struct {
	ID       int64  `json:"id"`
	Token    string `json:"token"`
	Platform string `json:"platform"`
	Phone    string `json:"phone,omitempty"`
}
