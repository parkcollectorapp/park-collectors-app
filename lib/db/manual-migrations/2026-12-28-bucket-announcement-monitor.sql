CREATE TABLE IF NOT EXISTS bucket_announcement_log (
  id serial PRIMARY KEY,
  source text NOT NULL,
  article_url text NOT NULL,
  article_title text NOT NULL,
  bucket_name text,
  normalized_name text,
  retail_price_cents integer,
  listing_price_cents integer,
  bucket_id text REFERENCES buckets(id) ON DELETE SET NULL,
  listing_id integer REFERENCES listings(id) ON DELETE SET NULL,
  status text NOT NULL CHECK (status IN (
    'seen', 'published', 'skipped_not_new', 'skipped_rerelease',
    'skipped_duplicate', 'price_pending', 'error'
  )),
  detail text NOT NULL DEFAULT '',
  detected_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS bucket_announcement_log_article_url_uq
  ON bucket_announcement_log(article_url);
CREATE INDEX IF NOT EXISTS bucket_announcement_log_name_idx
  ON bucket_announcement_log(normalized_name);
CREATE INDEX IF NOT EXISTS bucket_announcement_log_detected_idx
  ON bucket_announcement_log(detected_at);

CREATE TABLE IF NOT EXISTS bucket_announcement_runs (
  id text PRIMARY KEY,
  started_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  summary jsonb
);
CREATE INDEX IF NOT EXISTS bucket_announcement_runs_started_idx
  ON bucket_announcement_runs(started_at);
