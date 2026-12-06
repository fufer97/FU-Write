PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS schema_migrations (
    version INTEGER PRIMARY KEY,
    applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS id_sequences (
    prefix TEXT NOT NULL,
    date_part TEXT NOT NULL,
    last_seq INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (prefix, date_part)
);

CREATE TABLE IF NOT EXISTS topics (
    topic_id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    is_inbox INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL,
    sort_order INTEGER NOT NULL DEFAULT 0,
    archived_at TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS tags (
    tag_id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS capsules (
    capsule_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    raw_content TEXT NOT NULL,
    char_count INTEGER NOT NULL,
    source_type TEXT NOT NULL,
    origin_capsule_id TEXT,
    pos_x REAL NOT NULL DEFAULT 80,
    pos_y REAL NOT NULL DEFAULT 80,
    is_folded_origin INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 1,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS capsule_tags (
    capsule_id TEXT NOT NULL,
    tag_id TEXT NOT NULL,
    PRIMARY KEY (capsule_id, tag_id),
    FOREIGN KEY (capsule_id) REFERENCES capsules(capsule_id) ON DELETE CASCADE,
    FOREIGN KEY (tag_id) REFERENCES tags(tag_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS links (
    link_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    source_capsule_id TEXT NOT NULL,
    target_capsule_id TEXT NOT NULL,
    relation_label TEXT NOT NULL,
    is_custom_word INTEGER NOT NULL DEFAULT 0,
    origin_type TEXT NOT NULL,
    confirm_status TEXT NOT NULL,
    ai_batch_id TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS gap_marks (
    gap_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    anchor_type TEXT NOT NULL,
    anchor_capsule_ids_json TEXT NOT NULL,
    gap_summary TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'OPEN',
    ai_batch_id TEXT,
    created_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS interview_sessions (
    interview_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    gap_id TEXT,
    target_capsule_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'ACTIVE',
    round_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS interview_turns (
    turn_id TEXT PRIMARY KEY,
    interview_id TEXT NOT NULL,
    round_no INTEGER NOT NULL,
    question_text TEXT NOT NULL,
    answer_text TEXT,
    generated_capsule_id TEXT,
    turn_status TEXT NOT NULL DEFAULT 'ASKING',
    created_at TEXT NOT NULL,
    FOREIGN KEY (interview_id) REFERENCES interview_sessions(interview_id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS layout_undo_snaps (
    snap_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    before_positions_json TEXT NOT NULL,
    added_link_ids_json TEXT NOT NULL,
    replaced_link_ids_json TEXT NOT NULL DEFAULT '[]',
    added_gap_ids_json TEXT NOT NULL DEFAULT '[]',
    is_reverted INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS article_docs (
    doc_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL UNIQUE,
    doc_status TEXT NOT NULL DEFAULT 'EMPTY',
    active_style TEXT NOT NULL DEFAULT 'LIGHT_SMOOTH',
    view_mode TEXT NOT NULL DEFAULT 'PREVIEW',
    highlight_enabled INTEGER NOT NULL DEFAULT 1,
    graph_fingerprint TEXT NOT NULL DEFAULT '',
    spans_json TEXT NOT NULL DEFAULT '[]',
    plain_markdown TEXT NOT NULL DEFAULT '',
    user_origin_ratio REAL NOT NULL DEFAULT 0,
    is_user_refined INTEGER NOT NULL DEFAULT 0,
    version INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS style_cache_entries (
    cache_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    graph_fingerprint TEXT NOT NULL,
    style_tier TEXT NOT NULL,
    pipeline_version TEXT NOT NULL DEFAULT 'v4',
    model_name TEXT NOT NULL DEFAULT '',
    spans_json TEXT NOT NULL,
    plain_markdown TEXT NOT NULL,
    user_origin_ratio REAL NOT NULL DEFAULT 0,
    is_user_refined INTEGER NOT NULL DEFAULT 0,
    hit_count INTEGER NOT NULL DEFAULT 0,
    cached_at TEXT NOT NULL,
    UNIQUE (topic_id, graph_fingerprint, style_tier),
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS article_versions (
    version_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    trigger_reason TEXT NOT NULL,
    style_tier TEXT NOT NULL,
    graph_fingerprint TEXT NOT NULL,
    spans_json TEXT NOT NULL,
    plain_markdown TEXT NOT NULL,
    summary_excerpt TEXT NOT NULL,
    user_origin_ratio REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS refine_ops (
    op_id TEXT PRIMARY KEY,
    topic_id TEXT NOT NULL,
    span_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    custom_instruction TEXT,
    used_api INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (topic_id) REFERENCES topics(topic_id)
);

CREATE TABLE IF NOT EXISTS llm_profiles (
    profile_id TEXT PRIMARY KEY,
    preset_key TEXT,
    provider_name TEXT NOT NULL,
    base_url TEXT NOT NULL,
    model_name TEXT NOT NULL,
    keychain_ref TEXT NOT NULL UNIQUE,
    api_key_masked TEXT NOT NULL DEFAULT '',
    conn_status TEXT NOT NULL DEFAULT 'UNCONFIGURED',
    is_active INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    last_tested_at TEXT,
    last_latency_ms INTEGER,
    version INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS rel_words (
    word_id TEXT PRIMARY KEY,
    label TEXT NOT NULL UNIQUE,
    sort_order INTEGER NOT NULL,
    is_builtin INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS app_prefs (
    pref_id TEXT PRIMARY KEY,
    theme_mode TEXT NOT NULL DEFAULT 'light',
    sound_enabled INTEGER NOT NULL DEFAULT 1,
    trash_retention_days INTEGER NOT NULL DEFAULT 30,
    api_timeout_sec INTEGER NOT NULL DEFAULT 30,
    auto_fit_canvas INTEGER NOT NULL DEFAULT 1,
    auto_expand_article INTEGER NOT NULL DEFAULT 0,
    onboarding_completed INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS trash_items (
    trash_id TEXT PRIMARY KEY,
    entity_type TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    summary TEXT NOT NULL,
    origin_topic_id TEXT,
    prev_status TEXT NOT NULL DEFAULT 'ACTIVE',
    deleted_at TEXT NOT NULL,
    expire_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_audit_logs (
    log_id TEXT PRIMARY KEY,
    module_code TEXT NOT NULL,
    action TEXT NOT NULL,
    entity_id TEXT,
    status_code INTEGER,
    latency_ms INTEGER,
    summary TEXT NOT NULL,
    created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_capsules_topic ON capsules(topic_id, status);
CREATE INDEX IF NOT EXISTS idx_links_topic ON links(topic_id, confirm_status);
CREATE INDEX IF NOT EXISTS idx_versions_topic ON article_versions(topic_id, created_at);
CREATE INDEX IF NOT EXISTS idx_audit_created ON local_audit_logs(created_at);
