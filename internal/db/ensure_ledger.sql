-- Write-offs, inventory counts and low-stock alerts.
-- Runs on every start: only CREATE ... IF NOT EXISTS / CREATE OR REPLACE, nothing is dropped or rewritten.

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
         WHERE conname = 'chk_stock_source'
           AND pg_get_constraintdef(oid) LIKE '%writeoff%'
    ) THEN
        ALTER TABLE stock_movements DROP CONSTRAINT IF EXISTS chk_stock_source;
        ALTER TABLE stock_movements ADD CONSTRAINT chk_stock_source
            CHECK (source_type IN ('receipt', 'sale', 'writeoff', 'inventory'));
    END IF;
END;
$$;

CREATE TABLE IF NOT EXISTS write_offs (
    id          BIGSERIAL PRIMARY KEY,
    doc_date    DATE          NOT NULL DEFAULT CURRENT_DATE,
    product_id  BIGINT        NOT NULL REFERENCES products(id),
    qty_ton     NUMERIC(12,3) NOT NULL,
    qty_pcs     NUMERIC(18,6) NOT NULL DEFAULT 0,
    reason      TEXT          NOT NULL,
    created_by  BIGINT        REFERENCES app_users(id),
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_writeoff_qty CHECK (qty_ton > 0),
    CONSTRAINT chk_writeoff_reason CHECK (length(trim(reason)) >= 3)
);
CREATE INDEX IF NOT EXISTS idx_write_offs_date ON write_offs (doc_date);

CREATE TABLE IF NOT EXISTS inventory_counts (
    id          BIGSERIAL PRIMARY KEY,
    count_date  DATE          NOT NULL DEFAULT CURRENT_DATE,
    product_id  BIGINT        NOT NULL REFERENCES products(id),
    book_ton    NUMERIC(12,3) NOT NULL,
    actual_ton  NUMERIC(12,3) NOT NULL,
    diff_ton    NUMERIC(12,3) GENERATED ALWAYS AS (actual_ton - book_ton) STORED,
    applied     BOOLEAN       NOT NULL DEFAULT FALSE,
    notes       TEXT,
    created_by  BIGINT        REFERENCES app_users(id),
    created_at  TIMESTAMPTZ   NOT NULL DEFAULT now(),
    CONSTRAINT chk_inventory_actual CHECK (actual_ton >= 0)
);
CREATE INDEX IF NOT EXISTS idx_inventory_counts_date ON inventory_counts (count_date);

CREATE TABLE IF NOT EXISTS stock_alerts (
    id           BIGSERIAL PRIMARY KEY,
    product_id   BIGINT        NOT NULL REFERENCES products(id),
    stock_ton    NUMERIC(12,3) NOT NULL,
    min_ton      NUMERIC(12,3) NOT NULL,
    created_at   TIMESTAMPTZ   NOT NULL DEFAULT now(),
    seen_at      TIMESTAMPTZ,
    resolved_at  TIMESTAMPTZ,
    notified_at  TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_stock_alert_open ON stock_alerts (product_id) WHERE resolved_at IS NULL;

-- Bags (qty_pcs) follow the product's bags-per-ton, like receipts and sales.
CREATE OR REPLACE FUNCTION fill_writeoff_qty()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    SELECT conversion_factor, conversion_precision INTO v_factor, v_prec
      FROM products WHERE id = NEW.product_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'product % not found', NEW.product_id;
    END IF;
    NEW.qty_pcs := round(NEW.qty_ton * v_factor, v_prec);
    RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION sync_ledger_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_type   TEXT;
    v_ton    NUMERIC;
    v_date   DATE;
    v_factor NUMERIC;
    v_prec   INT;
BEGIN
    v_type := CASE TG_TABLE_NAME WHEN 'write_offs' THEN 'writeoff' ELSE 'inventory' END;

    IF TG_OP = 'DELETE' THEN
        DELETE FROM stock_movements WHERE source_type = v_type AND source_id = OLD.id;
        RETURN OLD;
    END IF;

    IF v_type = 'writeoff' THEN
        v_ton := -NEW.qty_ton;
        v_date := NEW.doc_date;
    ELSE
        v_ton := CASE WHEN NEW.applied THEN NEW.diff_ton ELSE 0 END;
        v_date := NEW.count_date;
    END IF;

    IF v_ton = 0 THEN
        DELETE FROM stock_movements WHERE source_type = v_type AND source_id = NEW.id;
        RETURN NEW;
    END IF;

    SELECT conversion_factor, conversion_precision INTO v_factor, v_prec
      FROM products WHERE id = NEW.product_id;

    INSERT INTO stock_movements (product_id, qty_ton, qty_pcs, source_type, source_id, occurred_on)
    VALUES (NEW.product_id, v_ton, round(v_ton * v_factor, v_prec), v_type, NEW.id, v_date)
    ON CONFLICT (source_type, source_id) DO UPDATE
        SET product_id  = EXCLUDED.product_id,
            qty_ton     = EXCLUDED.qty_ton,
            qty_pcs     = EXCLUDED.qty_pcs,
            occurred_on = EXCLUDED.occurred_on,
            posted_at   = now();
    RETURN NEW;
END;
$$;

-- One open alert per product while its stock is under the minimum; closes when stock recovers.
CREATE OR REPLACE FUNCTION refresh_stock_alert(p_product_id BIGINT)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_stock  NUMERIC;
    v_min    NUMERIC;
    v_active BOOLEAN;
BEGIN
    SELECT min_stock_ton, is_active INTO v_min, v_active FROM products WHERE id = p_product_id;
    IF NOT FOUND THEN
        RETURN;
    END IF;
    SELECT COALESCE(SUM(qty_ton), 0) INTO v_stock FROM stock_movements WHERE product_id = p_product_id;

    IF v_active AND v_min > 0 AND v_stock < v_min THEN
        INSERT INTO stock_alerts (product_id, stock_ton, min_ton)
        VALUES (p_product_id, v_stock, v_min)
        ON CONFLICT (product_id) WHERE resolved_at IS NULL
        DO UPDATE SET stock_ton = EXCLUDED.stock_ton, min_ton = EXCLUDED.min_ton;
    ELSE
        UPDATE stock_alerts SET resolved_at = now()
         WHERE product_id = p_product_id AND resolved_at IS NULL;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION stock_alert_on_movement()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    IF TG_OP IN ('UPDATE', 'DELETE') THEN
        PERFORM refresh_stock_alert(OLD.product_id);
    END IF;
    IF TG_OP IN ('INSERT', 'UPDATE') THEN
        PERFORM refresh_stock_alert(NEW.product_id);
    END IF;
    RETURN NULL;
END;
$$;

CREATE OR REPLACE FUNCTION stock_alert_on_product()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
    PERFORM refresh_stock_alert(NEW.id);
    RETURN NULL;
END;
$$;

CREATE OR REPLACE TRIGGER trg_write_offs_qty BEFORE INSERT OR UPDATE OF product_id, qty_ton ON write_offs
    FOR EACH ROW EXECUTE FUNCTION fill_writeoff_qty();
CREATE OR REPLACE TRIGGER trg_write_offs_stock AFTER INSERT OR UPDATE OR DELETE ON write_offs
    FOR EACH ROW EXECUTE FUNCTION sync_ledger_movement();
CREATE OR REPLACE TRIGGER trg_inventory_stock AFTER INSERT OR UPDATE OR DELETE ON inventory_counts
    FOR EACH ROW EXECUTE FUNCTION sync_ledger_movement();
CREATE OR REPLACE TRIGGER trg_stock_alert_movement AFTER INSERT OR UPDATE OR DELETE ON stock_movements
    FOR EACH ROW EXECUTE FUNCTION stock_alert_on_movement();
CREATE OR REPLACE TRIGGER trg_stock_alert_product AFTER UPDATE OF min_stock_ton, is_active ON products
    FOR EACH ROW EXECUTE FUNCTION stock_alert_on_product();

CREATE OR REPLACE TRIGGER trg_audit_write_offs AFTER INSERT OR UPDATE OR DELETE ON write_offs
    FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();
CREATE OR REPLACE TRIGGER trg_audit_inventory AFTER INSERT OR UPDATE OR DELETE ON inventory_counts
    FOR EACH ROW EXECUTE FUNCTION audit_trigger_fn();

SELECT refresh_stock_alert(id) FROM products;

-- Boss settings and once-a-day owner report push.
CREATE TABLE IF NOT EXISTS app_settings (
    key        TEXT PRIMARY KEY,
    value      TEXT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
INSERT INTO app_settings (key, value) VALUES ('daily_report_time', '20:00')
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS daily_report_sends (
    day     DATE PRIMARY KEY,
    sent_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    body    TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS owner_notices (
    id          BIGSERIAL PRIMARY KEY,
    notice_type TEXT NOT NULL,
    title       TEXT NOT NULL,
    body        TEXT NOT NULL,
    payload     JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    seen_at     TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_owner_notices_created ON owner_notices (created_at DESC);
