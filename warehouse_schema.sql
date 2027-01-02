-- ============================================================
-- Складской учёт (PostgreSQL 16)
-- ============================================================
-- Каноническое количество — тонны. Штуки считаются как
--   qty_pcs = round(qty_ton * pcs_per_ton, precision)
-- и замораживаются в документе (pcs_per_ton — снимок коэффициента
-- на момент записи). Смена коэффициента у товара не переписывает
-- старые приходы, продажи, долги и выработку.
--
-- Долг хранит срок возврата в due_at (дата и время, timestamptz)
-- и фактический возврат в returned_at.
--
-- Аудит пишет строку на INSERT/UPDATE/DELETE. Кто менял:
--   1) SET LOCAL app.current_user_id в той же транзакции;
--   2) иначе created_by новой строки.
-- Дополнительно читаются app.session_id, app.client_ip, app.user_agent.
-- ============================================================

-- ──────────────────────────────────────────────────────────
-- 1. Справочники
-- ──────────────────────────────────────────────────────────

CREATE TABLE units (
    id          SMALLSERIAL PRIMARY KEY,
    code        VARCHAR(10)  NOT NULL UNIQUE, -- ton, pcs, kg, m3
    name        VARCHAR(50)  NOT NULL,
    is_base     BOOLEAN      NOT NULL DEFAULT FALSE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

INSERT INTO units (code, name, is_base) VALUES
    ('ton', 'Тонна',     TRUE),
    ('pcs', 'Штука',     FALSE),
    ('kg',  'Килограмм', FALSE),
    ('m3',  'Куб. метр', FALSE);

CREATE TABLE counterparties (
    id           BIGSERIAL PRIMARY KEY,
    name         VARCHAR(255) NOT NULL,
    inn          VARCHAR(20),
    phone        VARCHAR(30),
    email        VARCHAR(100),
    address      TEXT,
    is_supplier  BOOLEAN      NOT NULL DEFAULT TRUE,
    is_buyer     BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_counterparties_name ON counterparties (name);
CREATE INDEX idx_counterparties_inn  ON counterparties (inn);

CREATE TABLE loaders (
    id          BIGSERIAL PRIMARY KEY,
    full_name   VARCHAR(255) NOT NULL,
    phone       VARCHAR(30),
    hire_date   DATE         NOT NULL DEFAULT CURRENT_DATE,
    is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE INDEX idx_loaders_active ON loaders (is_active) WHERE is_active;

CREATE TABLE app_users (
    id           BIGSERIAL PRIMARY KEY,
    username     VARCHAR(100) NOT NULL UNIQUE,
    full_name    VARCHAR(255) NOT NULL,
    role         VARCHAR(50)  NOT NULL DEFAULT 'worker',
    is_active    BOOLEAN      NOT NULL DEFAULT TRUE,
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_user_role CHECK (role IN ('admin', 'manager', 'worker', 'viewer'))
);

-- ──────────────────────────────────────────────────────────
-- 2. Товары. conversion_factor = штук в одной тонне
-- ──────────────────────────────────────────────────────────

CREATE TABLE products (
    id                   BIGSERIAL PRIMARY KEY,
    sku                  VARCHAR(50)   NOT NULL UNIQUE,
    name                 VARCHAR(255)  NOT NULL,
    description          TEXT,
    base_unit_id         SMALLINT      NOT NULL REFERENCES units(id),
    secondary_unit_id    SMALLINT      REFERENCES units(id),
    conversion_factor    NUMERIC(15,6) NOT NULL DEFAULT 1, -- шт / 1 т
    conversion_precision SMALLINT      NOT NULL DEFAULT 3, -- знаков у штук
    weight_per_unit_kg   NUMERIC(10,3),
    min_stock_ton        NUMERIC(12,3) NOT NULL DEFAULT 0,
    is_active            BOOLEAN       NOT NULL DEFAULT TRUE,
    created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_conversion_positive CHECK (conversion_factor > 0),
    CONSTRAINT chk_precision_range CHECK (conversion_precision BETWEEN 0 AND 6),
    CONSTRAINT chk_units_different CHECK (
        secondary_unit_id IS NULL OR base_unit_id <> secondary_unit_id
    )
);

CREATE INDEX idx_products_active ON products (is_active) WHERE is_active;

-- Пересчёт читает справочник, поэтому STABLE, не IMMUTABLE.
CREATE OR REPLACE FUNCTION ton_to_pcs(p_product_id BIGINT, p_ton NUMERIC)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    SELECT conversion_factor, conversion_precision
      INTO v_factor, v_prec
      FROM products
     WHERE id = p_product_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'product % not found', p_product_id;
    END IF;
    RETURN round(p_ton * v_factor, v_prec);
END;
$$;

CREATE OR REPLACE FUNCTION pcs_to_ton(p_product_id BIGINT, p_pcs NUMERIC)
RETURNS NUMERIC
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    SELECT conversion_factor, conversion_precision
      INTO v_factor, v_prec
      FROM products
     WHERE id = p_product_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'product % not found', p_product_id;
    END IF;
    RETURN round(p_pcs / v_factor, v_prec);
END;
$$;

-- ──────────────────────────────────────────────────────────
-- 3. Приход: одна строка = одна позиция накладной
--    qty_ton задаёт клиент, qty_pcs и сумма — база
-- ──────────────────────────────────────────────────────────

CREATE TABLE receipts (
    id             BIGSERIAL PRIMARY KEY,
    doc_number     VARCHAR(50)   NOT NULL UNIQUE,
    doc_date       DATE          NOT NULL DEFAULT CURRENT_DATE,
    supplier_id    BIGINT        NOT NULL REFERENCES counterparties(id),
    product_id     BIGINT        NOT NULL REFERENCES products(id),
    qty_ton        NUMERIC(12,3) NOT NULL,
    qty_pcs        NUMERIC(18,6) NOT NULL,
    pcs_per_ton    NUMERIC(15,6) NOT NULL, -- снимок коэффициента
    qty_precision  SMALLINT      NOT NULL,
    unit_price_ton NUMERIC(12,2),
    total_amount   NUMERIC(16,2) GENERATED ALWAYS AS (
                       round(qty_ton * COALESCE(unit_price_ton, 0), 2)
                   ) STORED,
    status         VARCHAR(20)   NOT NULL DEFAULT 'posted',
    notes          TEXT,
    created_by     BIGINT        REFERENCES app_users(id),
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_receipt_qty_positive CHECK (qty_ton > 0),
    CONSTRAINT chk_receipt_status CHECK (status IN ('draft', 'posted', 'cancelled'))
);

CREATE INDEX idx_receipts_date     ON receipts (doc_date);
CREATE INDEX idx_receipts_supplier ON receipts (supplier_id);
CREATE INDEX idx_receipts_product  ON receipts (product_id);
CREATE INDEX idx_receipts_posted   ON receipts (product_id) WHERE status = 'posted';

-- ──────────────────────────────────────────────────────────
-- 4. Продажа. debt_id заполняется после создания долга
-- ──────────────────────────────────────────────────────────

CREATE TABLE sales (
    id             BIGSERIAL PRIMARY KEY,
    doc_number     VARCHAR(50)   NOT NULL UNIQUE,
    doc_date       DATE          NOT NULL DEFAULT CURRENT_DATE,
    buyer_id       BIGINT        NOT NULL REFERENCES counterparties(id),
    product_id     BIGINT        NOT NULL REFERENCES products(id),
    qty_ton        NUMERIC(12,3) NOT NULL,
    qty_pcs        NUMERIC(18,6) NOT NULL,
    pcs_per_ton    NUMERIC(15,6) NOT NULL,
    qty_precision  SMALLINT      NOT NULL,
    unit_price_ton NUMERIC(12,2) NOT NULL,
    total_amount   NUMERIC(16,2) GENERATED ALWAYS AS (
                       round(qty_ton * unit_price_ton, 2)
                   ) STORED,
    debt_id        BIGINT,
    status         VARCHAR(20)   NOT NULL DEFAULT 'posted',
    notes          TEXT,
    created_by     BIGINT        REFERENCES app_users(id),
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_sales_qty_positive CHECK (qty_ton > 0),
    CONSTRAINT chk_sales_price_positive CHECK (unit_price_ton > 0),
    CONSTRAINT chk_sales_status CHECK (status IN ('draft', 'posted', 'cancelled', 'returned'))
);

CREATE INDEX idx_sales_date    ON sales (doc_date);
CREATE INDEX idx_sales_buyer   ON sales (buyer_id);
CREATE INDEX idx_sales_product ON sales (product_id);
CREATE INDEX idx_sales_posted  ON sales (product_id) WHERE status = 'posted';

-- ──────────────────────────────────────────────────────────
-- 5. Долг. due_at / returned_at — дата и время
-- ──────────────────────────────────────────────────────────

CREATE TABLE debts (
    id            BIGSERIAL PRIMARY KEY,
    buyer_id      BIGINT        NOT NULL REFERENCES counterparties(id),
    sale_id       BIGINT        REFERENCES sales(id),
    product_id    BIGINT        REFERENCES products(id),
    amount_ton    NUMERIC(12,3) NOT NULL,
    amount_pcs    NUMERIC(18,6) NOT NULL,
    pcs_per_ton   NUMERIC(15,6),
    qty_precision SMALLINT,
    amount_money  NUMERIC(14,2) NOT NULL,
    due_at        TIMESTAMPTZ   NOT NULL, -- срок возврата, с временем
    returned_at   TIMESTAMPTZ,            -- фактическое закрытие
    reminded_at   TIMESTAMPTZ,            -- когда пуш о наступлении срока уже ушёл
    status        VARCHAR(20)   NOT NULL DEFAULT 'open',
    notes         TEXT,
    created_by    BIGINT        REFERENCES app_users(id),
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_debt_amount_positive CHECK (amount_ton > 0),
    CONSTRAINT chk_debt_money_positive CHECK (amount_money > 0),
    CONSTRAINT chk_debt_status CHECK (
        status IN ('open', 'partial', 'closed', 'overdue', 'written_off')
    )
);

ALTER TABLE sales
    ADD CONSTRAINT fk_sales_debt FOREIGN KEY (debt_id) REFERENCES debts(id);

CREATE INDEX idx_debts_buyer  ON debts (buyer_id);
CREATE INDEX idx_debts_sale   ON debts (sale_id);
CREATE INDEX idx_debts_due    ON debts (due_at);
CREATE INDEX idx_debts_open   ON debts (due_at) WHERE status IN ('open', 'partial', 'overdue');
CREATE INDEX idx_debts_unreminded ON debts (due_at)
    WHERE reminded_at IS NULL AND status IN ('open', 'partial', 'overdue');

-- Телефоны, на которые воркер шлёт push. token — FCM/APNs.
CREATE TABLE device_tokens (
    id           BIGSERIAL PRIMARY KEY,
    user_id      BIGINT       REFERENCES app_users(id),
    token        TEXT         NOT NULL UNIQUE,
    platform     VARCHAR(20)  NOT NULL DEFAULT 'android',
    phone        VARCHAR(30),
    created_at   TIMESTAMPTZ  NOT NULL DEFAULT now(),
    last_seen_at TIMESTAMPTZ  NOT NULL DEFAULT now(),
    CONSTRAINT chk_device_platform CHECK (platform IN ('android', 'ios'))
);

CREATE INDEX idx_device_tokens_user ON device_tokens (user_id);

INSERT INTO app_users (username, full_name, role)
VALUES ('admin', 'Администратор', 'admin');

CREATE TABLE debt_payments (
    id             BIGSERIAL PRIMARY KEY,
    debt_id        BIGINT        NOT NULL REFERENCES debts(id) ON DELETE RESTRICT,
    payment_date   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    amount_ton     NUMERIC(12,3) NOT NULL,
    amount_money   NUMERIC(14,2) NOT NULL,
    payment_method VARCHAR(30)   NOT NULL DEFAULT 'cash',
    notes          TEXT,
    created_by     BIGINT        REFERENCES app_users(id),
    created_at     TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_payment_amount_positive CHECK (amount_ton > 0 AND amount_money > 0),
    CONSTRAINT chk_payment_method CHECK (payment_method IN ('cash', 'card', 'transfer', 'offset'))
);

CREATE INDEX idx_debt_payments_debt ON debt_payments (debt_id);
CREATE INDEX idx_debt_payments_date ON debt_payments (payment_date);

-- ──────────────────────────────────────────────────────────
-- 6. Выработка грузчика: одна строка = одна операция.
--    shift_start/shift_end — интервал этой операции.
--    Если конец раньше начала, смена переходит через полночь.
-- ──────────────────────────────────────────────────────────

CREATE TABLE loader_work (
    id            BIGSERIAL PRIMARY KEY,
    loader_id     BIGINT        NOT NULL REFERENCES loaders(id),
    work_date     DATE          NOT NULL DEFAULT CURRENT_DATE,
    shift_start   TIME          NOT NULL,
    shift_end     TIME          NOT NULL,
    hours_worked  NUMERIC(6,2)  GENERATED ALWAYS AS (
                      round((
                          CASE
                              WHEN shift_end >= shift_start
                              THEN EXTRACT(EPOCH FROM (shift_end - shift_start))
                              ELSE EXTRACT(EPOCH FROM (shift_end - shift_start + INTERVAL '24 hours'))
                          END
                      ) / 3600.0, 2)
                  ) STORED,
    product_id    BIGINT        REFERENCES products(id),
    tons_moved    NUMERIC(10,3) NOT NULL DEFAULT 0,
    pcs_moved     NUMERIC(18,6) NOT NULL DEFAULT 0,
    pcs_per_ton   NUMERIC(15,6),
    qty_precision SMALLINT,
    work_type     VARCHAR(30)   NOT NULL DEFAULT 'loading',
    location_from VARCHAR(100),
    location_to   VARCHAR(100),
    rate_per_ton  NUMERIC(10,2),
    rate_per_hour NUMERIC(10,2),
    earnings      NUMERIC(12,2) GENERATED ALWAYS AS (
                      round(
                          COALESCE(tons_moved, 0) * COALESCE(rate_per_ton, 0)
                          + COALESCE(rate_per_hour, 0) * (
                              CASE
                                  WHEN shift_end >= shift_start
                                  THEN EXTRACT(EPOCH FROM (shift_end - shift_start))
                                  ELSE EXTRACT(EPOCH FROM (shift_end - shift_start + INTERVAL '24 hours'))
                              END
                          ) / 3600.0
                      , 2)
                  ) STORED,
    notes         TEXT,
    created_by    BIGINT        REFERENCES app_users(id),
    created_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_tons_nonneg CHECK (tons_moved >= 0),
    CONSTRAINT chk_work_type CHECK (work_type IN ('loading', 'unloading', 'moving', 'packing'))
);

CREATE INDEX idx_loader_work_loader  ON loader_work (loader_id, work_date);
CREATE INDEX idx_loader_work_product ON loader_work (product_id);

-- ──────────────────────────────────────────────────────────
-- 7. Движение остатка. Плюс — приход, минус — продажа.
--    Строка есть только пока документ в статусе posted.
-- ──────────────────────────────────────────────────────────

CREATE TABLE stock_movements (
    id           BIGSERIAL PRIMARY KEY,
    product_id   BIGINT        NOT NULL REFERENCES products(id),
    qty_ton      NUMERIC(12,3) NOT NULL,
    qty_pcs      NUMERIC(18,6) NOT NULL,
    source_type  VARCHAR(20)   NOT NULL,
    source_id    BIGINT        NOT NULL,
    occurred_on  DATE          NOT NULL,
    posted_at    TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_stock_source CHECK (source_type IN ('receipt', 'sale')),
    CONSTRAINT uq_stock_source UNIQUE (source_type, source_id)
);

CREATE INDEX idx_stock_movements_product ON stock_movements (product_id);

-- ──────────────────────────────────────────────────────────
-- 8. Журнал аудита
-- ──────────────────────────────────────────────────────────

CREATE TABLE audit_log (
    id             BIGSERIAL PRIMARY KEY,
    table_name     VARCHAR(63) NOT NULL,
    record_id      BIGINT      NOT NULL,
    action         VARCHAR(10) NOT NULL,
    old_data       JSONB,
    new_data       JSONB,
    changed_fields TEXT[],
    reason         TEXT,
    user_id        BIGINT      REFERENCES app_users(id),
    session_id     VARCHAR(100),
    ip_address     INET,
    user_agent     TEXT,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT chk_audit_action CHECK (action IN ('INSERT', 'UPDATE', 'DELETE'))
);

CREATE INDEX idx_audit_table_record ON audit_log (table_name, record_id, created_at DESC);
CREATE INDEX idx_audit_user         ON audit_log (user_id, created_at DESC);
CREATE INDEX idx_audit_created      ON audit_log (created_at DESC);

-- ──────────────────────────────────────────────────────────
-- 9. Триггеры пересчёта, остатка, долга, аудита
-- ──────────────────────────────────────────────────────────

CREATE OR REPLACE FUNCTION touch_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

-- Снимок коэффициента и штуки для прихода/продажи.
CREATE OR REPLACE FUNCTION fill_document_qty()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    IF TG_OP = 'INSERT'
       OR NEW.product_id IS DISTINCT FROM OLD.product_id
       OR NEW.pcs_per_ton IS NULL
    THEN
        SELECT conversion_factor, conversion_precision
          INTO v_factor, v_prec
          FROM products
         WHERE id = NEW.product_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'product % not found', NEW.product_id;
        END IF;
        NEW.pcs_per_ton := v_factor;
        NEW.qty_precision := v_prec;
    END IF;

    NEW.qty_pcs := round(NEW.qty_ton * NEW.pcs_per_ton, NEW.qty_precision);
    RETURN NEW;
END;
$$;

-- Штуки долга. Если долг от продажи — снимок берётся из неё,
-- чтобы amount_pcs совпал с qty_pcs накладной.
CREATE OR REPLACE FUNCTION fill_debt_qty()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    IF NEW.sale_id IS NOT NULL AND (
        TG_OP = 'INSERT'
        OR NEW.sale_id IS DISTINCT FROM OLD.sale_id
        OR NEW.pcs_per_ton IS NULL
    ) THEN
        SELECT product_id, pcs_per_ton, qty_precision
          INTO NEW.product_id, NEW.pcs_per_ton, NEW.qty_precision
          FROM sales
         WHERE id = NEW.sale_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'sale % not found', NEW.sale_id;
        END IF;
    ELSIF NEW.product_id IS NOT NULL AND (
        TG_OP = 'INSERT'
        OR NEW.product_id IS DISTINCT FROM OLD.product_id
        OR NEW.pcs_per_ton IS NULL
    ) THEN
        SELECT conversion_factor, conversion_precision
          INTO v_factor, v_prec
          FROM products
         WHERE id = NEW.product_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'product % not found', NEW.product_id;
        END IF;
        NEW.pcs_per_ton := v_factor;
        NEW.qty_precision := v_prec;
    END IF;

    IF NEW.pcs_per_ton IS NULL THEN
        NEW.amount_pcs := 0;
        RETURN NEW;
    END IF;

    NEW.amount_pcs := round(NEW.amount_ton * NEW.pcs_per_ton, NEW.qty_precision);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION fill_loader_pcs()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    IF NEW.product_id IS NULL OR NEW.tons_moved = 0 THEN
        NEW.pcs_moved := 0;
        IF NEW.product_id IS NULL THEN
            NEW.pcs_per_ton := NULL;
            NEW.qty_precision := NULL;
        END IF;
        RETURN NEW;
    END IF;

    IF TG_OP = 'INSERT'
       OR NEW.product_id IS DISTINCT FROM OLD.product_id
       OR NEW.pcs_per_ton IS NULL
    THEN
        SELECT conversion_factor, conversion_precision
          INTO v_factor, v_prec
          FROM products
         WHERE id = NEW.product_id;
        IF NOT FOUND THEN
            RAISE EXCEPTION 'product % not found', NEW.product_id;
        END IF;
        NEW.pcs_per_ton := v_factor;
        NEW.qty_precision := v_prec;
    END IF;

    NEW.pcs_moved := round(NEW.tons_moved * NEW.pcs_per_ton, NEW.qty_precision);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION sync_stock_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_type TEXT;
    v_sign NUMERIC;
BEGIN
    IF TG_TABLE_NAME = 'receipts' THEN
        v_type := 'receipt';
        v_sign := 1;
    ELSE
        v_type := 'sale';
        v_sign := -1;
    END IF;

    IF TG_OP = 'DELETE' THEN
        DELETE FROM stock_movements
         WHERE source_type = v_type AND source_id = OLD.id;
        RETURN OLD;
    END IF;

    IF NEW.status = 'posted' THEN
        INSERT INTO stock_movements (product_id, qty_ton, qty_pcs, source_type, source_id, occurred_on)
        VALUES (
            NEW.product_id,
            v_sign * NEW.qty_ton,
            v_sign * NEW.qty_pcs,
            v_type,
            NEW.id,
            NEW.doc_date
        )
        ON CONFLICT (source_type, source_id) DO UPDATE
            SET product_id  = EXCLUDED.product_id,
                qty_ton     = EXCLUDED.qty_ton,
                qty_pcs     = EXCLUDED.qty_pcs,
                occurred_on = EXCLUDED.occurred_on,
                posted_at   = now();
    ELSE
        DELETE FROM stock_movements
         WHERE source_type = v_type AND source_id = NEW.id;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION warn_low_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_stock NUMERIC;
BEGIN
    IF NEW.status <> 'posted' THEN
        RETURN NEW;
    END IF;

    PERFORM pg_advisory_xact_lock(NEW.product_id);

    SELECT COALESCE(SUM(qty_ton), 0)
      INTO v_stock
      FROM stock_movements
     WHERE product_id = NEW.product_id;

    -- При правке проведённой продажи её старый минус ещё в остатке.
    IF TG_OP = 'UPDATE' AND OLD.status = 'posted' AND OLD.product_id = NEW.product_id THEN
        v_stock := v_stock + OLD.qty_ton;
    END IF;

    IF v_stock < NEW.qty_ton THEN
        RAISE EXCEPTION 'not enough stock: product % has % ton, sale asks % ton',
            NEW.product_id, v_stock, NEW.qty_ton;
    END IF;

    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION apply_debt_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_debt_id    BIGINT;
    v_paid_ton   NUMERIC;
    v_paid_money NUMERIC;
    v_amount_ton NUMERIC;
    v_amount_money NUMERIC;
    v_status     TEXT;
BEGIN
    v_debt_id := COALESCE(NEW.debt_id, OLD.debt_id);

    SELECT COALESCE(SUM(amount_ton), 0), COALESCE(SUM(amount_money), 0)
      INTO v_paid_ton, v_paid_money
      FROM debt_payments
     WHERE debt_id = v_debt_id;

    SELECT amount_ton, amount_money, status
      INTO v_amount_ton, v_amount_money, v_status
      FROM debts
     WHERE id = v_debt_id;

    IF v_status = 'written_off' AND v_paid_money < v_amount_money THEN
        RETURN COALESCE(NEW, OLD);
    END IF;

    UPDATE debts SET
        status = CASE
            WHEN v_paid_ton >= v_amount_ton AND v_paid_money >= v_amount_money THEN 'closed'
            WHEN v_paid_ton > 0 OR v_paid_money > 0 THEN 'partial'
            ELSE 'open'
        END,
        returned_at = CASE
            WHEN v_paid_ton >= v_amount_ton AND v_paid_money >= v_amount_money THEN now()
            ELSE NULL
        END
    WHERE id = v_debt_id;

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE OR REPLACE FUNCTION audit_trigger_fn()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_old      JSONB;
    v_new      JSONB;
    v_changed  TEXT[];
    v_user_id  BIGINT;
    v_session  TEXT;
    v_ip_text  TEXT;
    v_ip       INET;
    v_ua       TEXT;
    v_raw_user TEXT;
    v_reason   TEXT;
BEGIN
    v_raw_user := current_setting('app.current_user_id', true);
    v_reason := NULLIF(current_setting('app.change_reason', true), '');
    IF v_raw_user IS NOT NULL AND v_raw_user <> '' THEN
        v_user_id := v_raw_user::BIGINT;
    ELSIF TG_OP = 'INSERT' AND to_jsonb(NEW) ? 'created_by' THEN
        v_user_id := NULLIF(to_jsonb(NEW)->>'created_by', '')::BIGINT;
    END IF;

    v_session := NULLIF(current_setting('app.session_id', true), '');
    v_ua := NULLIF(current_setting('app.user_agent', true), '');
    v_ip_text := NULLIF(current_setting('app.client_ip', true), '');
    IF v_ip_text IS NOT NULL THEN
        v_ip := v_ip_text::INET;
    END IF;

    IF TG_OP = 'INSERT' THEN
        v_new := to_jsonb(NEW);
        v_old := NULL;
        v_changed := ARRAY(SELECT jsonb_object_keys(v_new));
    ELSIF TG_OP = 'UPDATE' THEN
        v_new := to_jsonb(NEW);
        v_old := to_jsonb(OLD);
        SELECT COALESCE(array_agg(key), ARRAY[]::TEXT[])
          INTO v_changed
          FROM jsonb_each_text(v_new) AS n(key, value)
         WHERE key <> 'updated_at'
           AND value IS DISTINCT FROM (v_old->>key);
        IF cardinality(v_changed) = 0 THEN
            RETURN NEW;
        END IF;
    ELSE
        v_new := NULL;
        v_old := to_jsonb(OLD);
        v_changed := ARRAY(SELECT jsonb_object_keys(v_old));
    END IF;

    INSERT INTO audit_log (
        table_name, record_id, action, old_data, new_data, changed_fields,
        reason, user_id, session_id, ip_address, user_agent
    ) VALUES (
        TG_TABLE_NAME,
        COALESCE(NEW.id, OLD.id),
        TG_OP,
        v_old,
        v_new,
        v_changed,
        v_reason,
        v_user_id,
        v_session,
        v_ip,
        v_ua
    );

    RETURN COALESCE(NEW, OLD);
END;
$$;

CREATE TRIGGER trg_products_touch   BEFORE UPDATE ON products      FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_parties_touch     BEFORE UPDATE ON counterparties FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_loaders_touch     BEFORE UPDATE ON loaders       FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_receipts_touch    BEFORE UPDATE ON receipts      FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_sales_touch       BEFORE UPDATE ON sales         FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_debts_touch       BEFORE UPDATE ON debts         FOR EACH ROW EXECUTE FUNCTION touch_updated_at();
CREATE TRIGGER trg_loader_work_touch BEFORE UPDATE ON loader_work   FOR EACH ROW EXECUTE FUNCTION touch_updated_at();

CREATE TRIGGER trg_receipts_qty BEFORE INSERT OR UPDATE OF product_id, qty_ton ON receipts
    FOR EACH ROW EXECUTE FUNCTION fill_document_qty();
CREATE TRIGGER trg_sales_qty BEFORE INSERT OR UPDATE OF product_id, qty_ton ON sales
    FOR EACH ROW EXECUTE FUNCTION fill_document_qty();
CREATE TRIGGER trg_debts_qty BEFORE INSERT OR UPDATE OF product_id, sale_id, amount_ton ON debts
    FOR EACH ROW EXECUTE FUNCTION fill_debt_qty();
CREATE TRIGGER trg_loader_pcs BEFORE INSERT OR UPDATE OF product_id, tons_moved ON loader_work
    FOR EACH ROW EXECUTE FUNCTION fill_loader_pcs();

CREATE TRIGGER trg_receipts_stock AFTER INSERT OR UPDATE OR DELETE ON receipts
    FOR EACH ROW EXECUTE FUNCTION sync_stock_movement();
CREATE TRIGGER trg_sales_stock AFTER INSERT OR UPDATE OR DELETE ON sales
    FOR EACH ROW EXECUTE FUNCTION sync_stock_movement();
CREATE TRIGGER trg_sales_stock_warn BEFORE INSERT OR UPDATE ON sales
    FOR EACH ROW EXECUTE FUNCTION warn_low_stock();

CREATE TRIGGER trg_debt_payment AFTER INSERT OR UPDATE OR DELETE ON debt_payments
    FOR EACH ROW EXECUTE FUNCTION apply_debt_payment();

CREATE TRIGGER trg_audit_products       AFTER INSERT OR UPDATE OR DELETE ON products       FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_counterparties AFTER INSERT OR UPDATE OR DELETE ON counterparties FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_loaders        AFTER INSERT OR UPDATE OR DELETE ON loaders        FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_receipts       AFTER INSERT OR UPDATE OR DELETE ON receipts       FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_sales          AFTER INSERT OR UPDATE OR DELETE ON sales          FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_debts          AFTER INSERT OR UPDATE OR DELETE ON debts          FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_debt_payments  AFTER INSERT OR UPDATE OR DELETE ON debt_payments  FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE TRIGGER trg_audit_loader_work    AFTER INSERT OR UPDATE OR DELETE ON loader_work    FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();

-- ──────────────────────────────────────────────────────────
-- 10. Отчёты
-- ──────────────────────────────────────────────────────────

CREATE OR REPLACE VIEW v_stock AS
SELECT
    p.id AS product_id,
    p.sku,
    p.name,
    u.code AS base_unit,
    p.conversion_factor,
    COALESCE(inn.ton, 0)  AS total_receipt_ton,
    COALESCE(outn.ton, 0) AS total_sales_ton,
    COALESCE(mov.ton, 0)  AS stock_ton,
    COALESCE(mov.pcs, 0)  AS stock_pcs,
    p.min_stock_ton,
    CASE
        WHEN COALESCE(mov.ton, 0) < p.min_stock_ton THEN 'LOW'
        ELSE 'OK'
    END AS stock_status
FROM products p
JOIN units u ON u.id = p.base_unit_id
LEFT JOIN (
    SELECT product_id, SUM(qty_ton) AS ton
      FROM stock_movements
     WHERE qty_ton > 0
     GROUP BY product_id
) inn ON inn.product_id = p.id
LEFT JOIN (
    SELECT product_id, SUM(-qty_ton) AS ton
      FROM stock_movements
     WHERE qty_ton < 0
     GROUP BY product_id
) outn ON outn.product_id = p.id
LEFT JOIN (
    SELECT product_id, SUM(qty_ton) AS ton, SUM(qty_pcs) AS pcs
      FROM stock_movements
     GROUP BY product_id
) mov ON mov.product_id = p.id
WHERE p.is_active;

CREATE OR REPLACE VIEW v_debts_open AS
SELECT
    d.id,
    c.name AS buyer_name,
    c.phone AS buyer_phone,
    d.amount_ton,
    d.amount_pcs,
    d.amount_money,
    COALESCE(pay.paid_ton, 0)   AS paid_ton,
    COALESCE(pay.paid_money, 0) AS paid_money,
    d.amount_ton - COALESCE(pay.paid_ton, 0)     AS remain_ton,
    d.amount_money - COALESCE(pay.paid_money, 0) AS remain_money,
    d.due_at,
    d.returned_at,
    d.status,
    (d.status IN ('open', 'partial', 'overdue') AND d.due_at < now()) AS is_overdue,
    EXTRACT(EPOCH FROM (now() - d.due_at))::BIGINT AS overdue_seconds,
    s.doc_number AS sale_doc,
    s.doc_date   AS sale_date
FROM debts d
JOIN counterparties c ON c.id = d.buyer_id
LEFT JOIN sales s ON s.id = d.sale_id
LEFT JOIN (
    SELECT debt_id,
           SUM(amount_ton)   AS paid_ton,
           SUM(amount_money) AS paid_money
      FROM debt_payments
     GROUP BY debt_id
) pay ON pay.debt_id = d.id;

CREATE OR REPLACE VIEW v_debts_overdue AS
SELECT *
  FROM v_debts_open
 WHERE is_overdue
 ORDER BY due_at;

CREATE OR REPLACE VIEW v_loader_productivity AS
SELECT
    l.id AS loader_id,
    l.full_name,
    date_trunc('month', lw.work_date) AS month,
    COUNT(*)                 AS shifts_count,
    SUM(lw.hours_worked)     AS total_hours,
    SUM(lw.tons_moved)       AS total_tons,
    SUM(lw.pcs_moved)        AS total_pcs,
    SUM(lw.earnings)         AS total_earnings,
    round(AVG(lw.tons_moved / NULLIF(lw.hours_worked, 0)), 2) AS avg_tons_per_hour
FROM loaders l
JOIN loader_work lw ON lw.loader_id = l.id
WHERE l.is_active
GROUP BY l.id, l.full_name, date_trunc('month', lw.work_date);

COMMENT ON TABLE products IS 'Товар. conversion_factor — сколько штук в одной тонне.';
COMMENT ON COLUMN products.conversion_factor IS 'Штук в 1 тонне. 1 т арматуры = 50 шт → 50.';
COMMENT ON COLUMN receipts.pcs_per_ton IS 'Коэффициент на момент прихода. Не следует за products.conversion_factor.';
COMMENT ON COLUMN debts.due_at IS 'Срок возврата с датой и временем (timestamptz).';
COMMENT ON COLUMN debts.returned_at IS 'Момент фактического закрытия долга.';
COMMENT ON TABLE loader_work IS 'Операция грузчика. Часы и заработок считаются из интервала и ставок.';
COMMENT ON TABLE stock_movements IS 'Проведённые приходы (+) и продажи (−). Остаток = SUM(qty_ton).';
COMMENT ON TABLE audit_log IS 'Кто и что менял. user_id из app.current_user_id или created_by.';

-- Warehouses the boss adds himself. His view only includes sales from these.
CREATE TABLE IF NOT EXISTS warehouses (
    id         BIGSERIAL PRIMARY KEY,
    name       VARCHAR(255) NOT NULL,
    created_by BIGINT       REFERENCES app_users(id),
    created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

ALTER TABLE sales ADD COLUMN IF NOT EXISTS warehouse_id BIGINT REFERENCES warehouses(id);

CREATE TABLE IF NOT EXISTS boss_sale_notices (
    id         BIGSERIAL PRIMARY KEY,
    sale_id    BIGINT      NOT NULL REFERENCES sales(id),
    body       TEXT        NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION notify_boss_of_sale()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_product TEXT;
    v_warehouse TEXT;
BEGIN
    SELECT name INTO v_product FROM products WHERE id = NEW.product_id;
    SELECT name INTO v_warehouse FROM warehouses WHERE id = NEW.warehouse_id;
    INSERT INTO boss_sale_notices (sale_id, body)
    VALUES (
        NEW.id,
        trim(to_char(NEW.qty_ton, 'FM999990.000')) || ' tonna ' || COALESCE(v_product, 'tovar')
            || ' sotildi. Ombor: ' || COALESCE(v_warehouse, 'yozilmagan') || '.'
    );
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_boss_sale_notice ON sales;
CREATE TRIGGER trg_boss_sale_notice
AFTER INSERT ON sales
FOR EACH ROW
EXECUTE FUNCTION notify_boss_of_sale();
