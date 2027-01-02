-- Audit trail and a stock lock that refuses a sale past the remaining tons.
-- Runs on every start. CREATE IF NOT EXISTS and CREATE OR REPLACE only.

CREATE TABLE IF NOT EXISTS audit_logs (
    id          BIGSERIAL PRIMARY KEY,
    user_role   TEXT        NOT NULL,
    action      TEXT        NOT NULL,
    entity      TEXT        NOT NULL,
    entity_id   BIGINT,
    old_value   JSONB,
    new_value   JSONB,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_entity ON audit_logs (entity, entity_id);

-- The insert itself takes the product lock. A second sale that would drive
-- stock below zero is rejected inside the same transaction.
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

    -- On an edit the old sale quantity is still subtracted from stock.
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
