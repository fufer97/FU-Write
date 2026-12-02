pub mod article_ai;
pub mod context;
pub mod diff_guard;
pub mod humanizer_core;
pub mod interviewer_ai;
pub mod link_ai;

use crate::error::{AppError, AppResult};
use crate::security::validate_base_url;
use reqwest::Client;
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::sync::{Arc, Mutex, OnceLock};
use std::time::{Duration, Instant};

fn shared_http_client() -> &'static Client {
    static CLIENT: OnceLock<Client> = OnceLock::new();
    CLIENT.get_or_init(|| {
        Client::builder()
            .pool_max_idle_per_host(4)
            .build()
            .expect("failed to initialize shared reqwest Client")
    })
}

/// Topic-level concurrency lock with RAII Drop guard so locks ALWAYS release on return, timeout, or error.
#[derive(Clone, Default)]
pub struct TopicAiLock {
    active: Arc<Mutex<HashSet<String>>>,
}

#[derive(Debug)]
pub struct TopicLockGuard {
    topic_id: String,
    active: Arc<Mutex<HashSet<String>>>,
}

impl Drop for TopicLockGuard {
    fn drop(&mut self) {
        if let Ok(mut set) = self.active.lock() {
            set.remove(&self.topic_id);
        }
    }
}

impl TopicAiLock {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn try_acquire(&self, topic_id: &str, err_code: &str) -> AppResult<TopicLockGuard> {
        let mut set = self.active.lock().unwrap();
        if !set.insert(topic_id.to_string()) {
            return Err(AppError::new(err_code, "当前主题正在处理 AI 请求，请稍候"));
        }
        Ok(TopicLockGuard {
            topic_id: topic_id.to_string(),
            active: Arc::clone(&self.active),
        })
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ChatMessage {
    pub role: String,
    pub content: String,
}

#[derive(Debug, Clone)]
pub struct ChatCompletionRequest {
    pub base_url: String,
    pub api_key: String,
    pub model_name: String,
    pub messages: Vec<ChatMessage>,
    pub temperature: f32,
    pub max_tokens: Option<u32>,
    pub timeout_sec: u64,
    pub json_mode: bool,
}

#[derive(Debug, Clone)]
pub struct ChatCompletionOutput {
    pub content: String,
    pub status_code: u16,
    pub latency_ms: i64,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ConnectionTestResult {
    pub conn_status: String,
    pub status_code: Option<u16>,
    pub latency_ms: i64,
    pub error_code: Option<String>,
    pub message: String,
}

#[derive(Deserialize)]
struct OpenAiResponse {
    choices: Vec<OpenAiChoice>,
}

#[derive(Deserialize)]
struct OpenAiChoice {
    message: OpenAiMessage,
}

#[derive(Deserialize)]
struct OpenAiMessage {
    content: Option<String>,
}

/// Stateless OpenAI-compatible Chat Completions request with hard timeout (PSC-008 / PSC-009).
pub async fn call_chat_completions(
    req: &ChatCompletionRequest,
    fail_code: &str,
) -> AppResult<ChatCompletionOutput> {
    let base = validate_base_url(&req.base_url)?;
    if req.model_name.trim().is_empty() || req.api_key.trim().is_empty() {
        return Err(AppError::new("ERR-ST-002", "请先填写完整的模型名与 API Key"));
    }

    let endpoint = format!("{}/chat/completions", base);
    let timeout = Duration::from_secs(req.timeout_sec.clamp(1, 120));
    let client = shared_http_client();

    let build_body = |use_json_mode: bool| {
        let mut body = serde_json::json!({
            "model": req.model_name.trim(),
            "messages": req.messages,
            "temperature": req.temperature,
        });
        if let Some(mt) = req.max_tokens {
            body["max_tokens"] = serde_json::json!(mt);
        }
        if use_json_mode {
            body["response_format"] = serde_json::json!({ "type": "json_object" });
        }
        body
    };

    let started = Instant::now();
    let mut resp = client
        .post(&endpoint)
        .timeout(timeout)
        .bearer_auth(req.api_key.trim())
        .json(&build_body(req.json_mode))
        .send()
        .await
        .map_err(|e| {
            if e.is_timeout() {
                AppError::new(
                    if fail_code == "ERR-ST-005" {
                        "ERR-ST-005"
                    } else {
                        fail_code
                    },
                    format!("请求超时（超过 {} 秒）", req.timeout_sec),
                )
            } else {
                AppError::new(
                    if fail_code == "ERR-ST-005" {
                        "ERR-ST-006"
                    } else {
                        fail_code
                    },
                    "网络连接失败，请检查网络或接口地址",
                )
            }
        })?;

    // Compatibility fallback: if a third-party OpenAI proxy rejects `response_format` with HTTP 400 or 422,
    // automatically retry once without `response_format` so BYOK compatibility is never broken.
    if req.json_mode && matches!(resp.status().as_u16(), 400 | 422) {
        resp = client
            .post(&endpoint)
            .timeout(timeout)
            .bearer_auth(req.api_key.trim())
            .json(&build_body(false))
            .send()
            .await
            .map_err(|e| {
                if e.is_timeout() {
                    AppError::new(
                        if fail_code == "ERR-ST-005" {
                            "ERR-ST-005"
                        } else {
                            fail_code
                        },
                        format!("请求超时（超过 {} 秒）", req.timeout_sec),
                    )
                } else {
                    AppError::new(
                        if fail_code == "ERR-ST-005" {
                            "ERR-ST-006"
                        } else {
                            fail_code
                        },
                        "网络连接失败，请检查网络或接口地址",
                    )
                }
            })?;
    }

    let latency_ms = started.elapsed().as_millis() as i64;
    let status = resp.status().as_u16();

    if status == 401 || status == 403 {
        return Err(AppError::new(
            "ERR-ST-003",
            "API Key 鉴权失败，请检查密钥是否有效",
        ));
    }
    if status == 400 || status == 404 {
        return Err(AppError::new(
            if fail_code == "ERR-ST-005" {
                "ERR-ST-004"
            } else {
                fail_code
            },
            format!("模型名称或接口路径不可用 (HTTP {})", status),
        ));
    }
    if status >= 500 || status < 200 || status >= 300 {
        return Err(AppError::new(
            if fail_code == "ERR-ST-005" {
                "ERR-ST-006"
            } else {
                fail_code
            },
            format!("服务端响应异常 (HTTP {})", status),
        ));
    }

    let parsed: OpenAiResponse = resp
        .json()
        .await
        .map_err(|_| AppError::new(fail_code, "模型返回格式解析失败"))?;
    let content = parsed
        .choices
        .into_iter()
        .next()
        .and_then(|c| c.message.content)
        .unwrap_or_default();

    Ok(ChatCompletionOutput {
        content,
        status_code: status,
        latency_ms,
    })
}

/// Minimal 1-token connectivity probe (`max_tokens = 1`) mapping strictly to the 5-state machine (AC-F001-003).
pub async fn probe_connection(
    base_url: &str,
    model_name: &str,
    api_key: &str,
    timeout_sec: u64,
) -> ConnectionTestResult {
    let base = match validate_base_url(base_url) {
        Ok(u) => u,
        Err(e) => {
            return ConnectionTestResult {
                conn_status: "UNREACHABLE".to_string(),
                status_code: None,
                latency_ms: 0,
                error_code: Some(e.code),
                message: e.message,
            };
        }
    };
    if model_name.trim().is_empty() || api_key.trim().is_empty() {
        return ConnectionTestResult {
            conn_status: "UNCONFIGURED".to_string(),
            status_code: None,
            latency_ms: 0,
            error_code: Some("ERR-ST-002".to_string()),
            message: "请先填写模型名称与 API Key".to_string(),
        };
    }

    let req = ChatCompletionRequest {
        base_url: base,
        api_key: api_key.to_string(),
        model_name: model_name.to_string(),
        messages: vec![ChatMessage {
            role: "user".to_string(),
            content: "ping".to_string(),
        }],
        temperature: 0.0,
        max_tokens: Some(1),
        timeout_sec,
        json_mode: false,
    };

    let started = Instant::now();
    match call_chat_completions(&req, "ERR-ST-005").await {
        Ok(out) => ConnectionTestResult {
            conn_status: "CONNECTED".to_string(),
            status_code: Some(out.status_code),
            latency_ms: out.latency_ms,
            error_code: None,
            message: format!("已连通 ({}ms)", out.latency_ms),
        },
        Err(err) => {
            let latency_ms = started.elapsed().as_millis() as i64;
            let conn_status = if err.code == "ERR-ST-003" {
                "AUTH_FAILED"
            } else {
                "UNREACHABLE"
            };
            let status_code = match err.code.as_str() {
                "ERR-ST-003" => Some(401),
                "ERR-ST-004" => Some(404),
                _ => None,
            };
            ConnectionTestResult {
                conn_status: conn_status.to_string(),
                status_code,
                latency_ms,
                error_code: Some(err.code),
                message: err.message,
            }
        }
    }
}

/// Tolerantly extract top-level JSON object or array from model output (strips markdown fences and prose chatter).
pub fn extract_json_value(raw: &str) -> Option<serde_json::Value> {
    let trimmed = raw.trim();
    if let Ok(v) = serde_json::from_str::<serde_json::Value>(trimmed) {
        return Some(v);
    }

    // Try stripping ```json ... ``` fenced block
    if let Some(start) = trimmed.find("```") {
        let after = &trimmed[start + 3..];
        let body_start = after.find('\n').map(|i| i + 1).unwrap_or(0);
        let body = &after[body_start..];
        if let Some(end) = body.find("```") {
            let inner = body[..end].trim();
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(inner) {
                return Some(v);
            }
        }
    }

    // Fallback: slice from first `{` to last `}`
    if let (Some(s), Some(e)) = (trimmed.find('{'), trimmed.rfind('}')) {
        if e > s {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&trimmed[s..=e]) {
                return Some(v);
            }
        }
    }
    if let (Some(s), Some(e)) = (trimmed.find('['), trimmed.rfind(']')) {
        if e > s {
            if let Ok(v) = serde_json::from_str::<serde_json::Value>(&trimmed[s..=e]) {
                return Some(v);
            }
        }
    }
    None
}
