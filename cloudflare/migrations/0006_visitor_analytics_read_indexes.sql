-- Reduce D1 row reads for the private visitor analytics dashboard.
-- Existing single-column indexes remain in place for compatibility.
CREATE INDEX IF NOT EXISTS idx_visitor_sessions_last_seen
  ON visitor_sessions(last_seen DESC);

CREATE INDEX IF NOT EXISTS idx_visitor_sessions_first_seen
  ON visitor_sessions(first_seen DESC);

-- Cover the page-view aggregations so SQLite can avoid repeated table lookups.
CREATE INDEX IF NOT EXISTS idx_visitor_events_pageview_cover
  ON visitor_events(event_type, created_at, session_id, page_path, referrer_host, id);

-- Support the correlated EXISTS checks used by city/state/ZIP visitor reports.
CREATE INDEX IF NOT EXISTS idx_visitor_events_session_lookup
  ON visitor_events(session_id, event_type, created_at);

-- Cover the recent-activity feed's descending time scan.
CREATE INDEX IF NOT EXISTS idx_visitor_events_recent_cover
  ON visitor_events(created_at DESC, id DESC, event_type, page_path);
