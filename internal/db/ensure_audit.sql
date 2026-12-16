ALTER TABLE audit_log ADD COLUMN IF NOT EXISTS reason TEXT;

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
