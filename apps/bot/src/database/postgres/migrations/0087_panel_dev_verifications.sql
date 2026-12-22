-- Page /dev/verifications : les réussites au CAPTCHA, tous serveurs confondus, avec les signaux derrière leur score.
-- Lecture seule, réservée aux développeurs ; seules des empreintes (IP, appareil) existent en base. Les totaux portent sur
-- toute la table, les lignes sont les 200 plus récentes. La conservation (un an) ne change pas.
CREATE INDEX IF NOT EXISTS verification_record_recent_idx ON verification_record (verified_at DESC);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION panel_dev_verifications() RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = public, pg_temp AS $$
BEGIN
  PERFORM panel_assert_developer();

  RETURN jsonb_build_object(
    'totals', (
      SELECT jsonb_build_object(
        'records', count(*),
        'members', count(DISTINCT user_id),
        'devices', count(DISTINCT fingerprint_hash),
        'flagged', count(*) FILTER (WHERE risk_score >= 40)
      )
      FROM verification_record
    ),
    'records', coalesce(
      (
        SELECT jsonb_agg(to_jsonb(r) ORDER BY r.verified_at DESC, r.id)
        FROM (SELECT * FROM verification_record ORDER BY verified_at DESC, id LIMIT 200) r
      ),
      '[]'::jsonb
    )
  );
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION panel_dev_verifications() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT EXECUTE ON FUNCTION panel_dev_verifications() TO authenticated;
  END IF;
END
$$;
