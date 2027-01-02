-- Brand names in three languages and an optional sale price set by the boss.
-- Existing product rows keep their stock. New columns start empty.

ALTER TABLE products ADD COLUMN IF NOT EXISTS name_ru TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS name_uz TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS name_tg TEXT;
ALTER TABLE products ADD COLUMN IF NOT EXISTS sale_price_bag NUMERIC(14,2);

UPDATE products
   SET name_ru = name
 WHERE COALESCE(name_ru, '') = '';

-- Two ordinary brands. Inserted only when that name is not already stored.
-- Stock stays zero until a receipt. The sale price stays empty until the boss sets it.
INSERT INTO products (sku, name, name_ru, name_uz, name_tg, base_unit_id, secondary_unit_id,
                      conversion_factor, conversion_precision, weight_per_unit_kg, min_stock_ton)
SELECT 'CEM-HUAXIN-500', 'Хуаксин 500', 'Хуаксин 500', 'Хуаксин 500', 'Хуаксин 500',
       (SELECT id FROM units WHERE code = 'ton'),
       (SELECT id FROM units WHERE code = 'pcs'),
       20, 0, 50, 0
WHERE EXISTS (SELECT 1 FROM units WHERE code = 'ton')
  AND NOT EXISTS (
    SELECT 1 FROM products
     WHERE name IN ('Хуаксин 500', 'Huaxin 500')
        OR name_ru IN ('Хуаксин 500', 'Huaxin 500')
  );

INSERT INTO products (sku, name, name_ru, name_uz, name_tg, base_unit_id, secondary_unit_id,
                      conversion_factor, conversion_precision, weight_per_unit_kg, min_stock_ton)
SELECT 'CEM-MOHIR-600', 'Мохир 600', 'Мохир 600', 'Моҳир 600', 'Моҳир 600',
       (SELECT id FROM units WHERE code = 'ton'),
       (SELECT id FROM units WHERE code = 'pcs'),
       20, 0, 50, 0
WHERE EXISTS (SELECT 1 FROM units WHERE code = 'ton')
  AND NOT EXISTS (
    SELECT 1 FROM products
     WHERE name IN ('Мохир 600', 'Моҳир 600', 'Mohir 600')
        OR name_ru IN ('Мохир 600', 'Моҳир 600', 'Mohir 600')
  );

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
    END AS stock_status,
    p.name_ru,
    p.name_uz,
    p.name_tg,
    p.sale_price_bag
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
