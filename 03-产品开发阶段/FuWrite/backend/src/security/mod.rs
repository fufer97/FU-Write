use crate::error::{AppError, AppResult};
use regex::Regex;
use ring::aead::{Aad, LessSafeKey, Nonce, UnboundKey, AES_256_GCM, NONCE_LEN};
use ring::rand::{SecureRandom, SystemRandom};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Mutex, OnceLock};

pub const KEYCHAIN_SERVICE: &str = "com.inspirationwriter.app";
pub const KEYCHAIN_DEFAULT_ACCOUNT: &str = "iw.byok.default";
const VAULT_AAD: &[u8] = b"fuwrite.local.vault.v1";

pub trait SecretStore: Send + Sync {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()>;
    fn get_secret(&self, account: &str) -> AppResult<Option<String>>;
    fn delete_secret(&self, account: &str) -> AppResult<()>;
}

/// Mask API key for safe display and SQLite metadata storage (never store plaintext in DB).
pub fn mask_api_key(raw: &str) -> String {
    let trimmed = raw.trim();
    if trimmed.is_empty() {
        return String::new();
    }
    let chars: Vec<char> = trimmed.chars().collect();
    if chars.len() <= 7 {
        return "••••••••".to_string();
    }
    let head: String = chars.iter().take(3).collect();
    let tail: String = chars.iter().skip(chars.len() - 4).collect();
    format!("{}••••{}", head, tail)
}

/// Validate BYOK base URL: strictly parses scheme + host via URL parser so only `https://`
/// or exact local hosts `http://localhost` / `http://127.0.0.1` are allowed (ERR-ST-001).
pub fn validate_base_url(url: &str) -> AppResult<String> {
    let trimmed = url.trim().trim_end_matches('/').to_string();
    if trimmed.is_empty() {
        return Err(AppError::new("ERR-ST-002", "请填写模型接口地址"));
    }
    let parsed = reqwest::Url::parse(&trimmed).map_err(|_| {
        AppError::new(
            "ERR-ST-001",
            "接口地址格式无效，仅支持 https:// 或本机 http://localhost / http://127.0.0.1",
        )
    })?;
    let host = parsed.host_str().unwrap_or_default().to_ascii_lowercase();
    let ok = match parsed.scheme() {
        "https" => !host.is_empty(),
        "http" => host == "localhost" || host == "127.0.0.1",
        _ => false,
    };
    if !ok {
        return Err(AppError::new(
            "ERR-ST-001",
            "接口地址仅支持 https:// 或本机 http://localhost / http://127.0.0.1",
        ));
    }
    Ok(trimmed)
}

/// Strip sensitive key patterns and Authorization headers from any log string (PSC-008).
pub fn redact_sensitive(input: &str) -> String {
    static RE_BEARER: OnceLock<Regex> = OnceLock::new();
    static RE_SK: OnceLock<Regex> = OnceLock::new();

    let re_bearer = RE_BEARER.get_or_init(|| {
        Regex::new(r"(?i)(authorization\s*[:=]\s*)?bearer\s+[a-zA-Z0-9_\-\.]+").unwrap()
    });
    let re_sk = RE_SK.get_or_init(|| {
        Regex::new(r"\b(sk|rk|pk|key)-[a-zA-Z0-9_\-]{6,}\b").unwrap()
    });

    let step1 = re_bearer.replace_all(input, "[REDACTED_AUTH]");
    let step2 = re_sk.replace_all(&step1, "[REDACTED_KEY]");
    // Truncate excessively long log summaries to prevent accidental content dumping
    let chars: Vec<char> = step2.chars().collect();
    if chars.len() > 240 {
        let mut s: String = chars.into_iter().take(240).collect();
        s.push('…');
        s
    } else {
        step2.into_owned()
    }
}

/// Local AES-256-GCM encrypted secret vault stored in the app's private data directory with 0600 permissions.
/// Eliminates macOS Keychain ad-hoc signature CDHash prompt loops while keeping zero plaintext in SQLite or logs.
pub struct LocalVaultSecretStore {
    data_dir: PathBuf,
    lock: Mutex<()>,
}

impl LocalVaultSecretStore {
    pub fn new(data_dir: PathBuf) -> Self {
        Self {
            data_dir,
            lock: Mutex::new(()),
        }
    }

    fn key_path(&self) -> PathBuf {
        self.data_dir.join(".vault.key")
    }

    fn enc_path(&self) -> PathBuf {
        self.data_dir.join(".vault.enc")
    }

    fn write_owner_only(path: &PathBuf, bytes: &[u8]) -> AppResult<()> {
        use std::io::Write;
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| {
                AppError::new("ERR-ST-007", format!("无法创建密钥目录 ({})", e))
            })?;
        }
        let tmp = path.with_extension("tmp");
        let mut opts = fs::OpenOptions::new();
        opts.write(true).create(true).truncate(true);
        #[cfg(unix)]
        {
            use std::os::unix::fs::OpenOptionsExt;
            opts.mode(0o600);
        }
        let mut file = opts.open(&tmp).map_err(|e| {
            AppError::new("ERR-ST-007", format!("创建本地加密保险箱临时文件失败 ({})", e))
        })?;
        file.write_all(bytes).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            AppError::new("ERR-ST-007", format!("写入本地加密保险箱失败 ({})", e))
        })?;
        let _ = file.sync_all();
        drop(file);
        fs::rename(&tmp, path).map_err(|e| {
            let _ = fs::remove_file(&tmp);
            AppError::new("ERR-ST-007", format!("落盘本地加密保险箱失败 ({})", e))
        })?;
        Ok(())
    }

    fn load_or_create_key(&self) -> AppResult<[u8; 32]> {
        let kp = self.key_path();
        if kp.exists() {
            let bytes = fs::read(&kp).map_err(|e| {
                AppError::new("ERR-ST-007", format!("读取本地保险箱主密钥失败 ({})", e))
            })?;
            if bytes.len() == 32 {
                let mut key = [0u8; 32];
                key.copy_from_slice(&bytes);
                return Ok(key);
            }
        }
        let rng = SystemRandom::new();
        let mut key = [0u8; 32];
        rng.fill(&mut key)
            .map_err(|_| AppError::new("ERR-ST-007", "生成本地保险箱主密钥失败"))?;
        Self::write_owner_only(&kp, &key)?;
        Ok(key)
    }

    fn read_map(&self) -> AppResult<HashMap<String, String>> {
        let ep = self.enc_path();
        if !ep.exists() {
            return Ok(HashMap::new());
        }
        let raw = fs::read(&ep).map_err(|e| {
            AppError::new("ERR-ST-007", format!("读取本地加密保险箱失败 ({})", e))
        })?;
        if raw.len() <= NONCE_LEN {
            return Err(AppError::new(
                "ERR-ST-007",
                "本地保险箱文件已损坏或被截断，拒绝覆盖以免丢失其他密钥",
            ));
        }
        let key_bytes = self.load_or_create_key()?;
        let unbound = UnboundKey::new(&AES_256_GCM, &key_bytes)
            .map_err(|_| AppError::new("ERR-ST-007", "初始化本地解密器失败"))?;
        let key = LessSafeKey::new(unbound);

        let nonce = Nonce::try_assume_unique_for_key(&raw[..NONCE_LEN])
            .map_err(|_| AppError::new("ERR-ST-007", "本地保险箱随机数无效"))?;
        let mut buf = raw[NONCE_LEN..].to_vec();
        let plain = key
            .open_in_place(nonce, Aad::from(VAULT_AAD), &mut buf)
            .map_err(|_| AppError::new("ERR-ST-007", "本地保险箱校验失败，请检查数据目录或重新配置密钥"))?;
        let map: HashMap<String, String> = serde_json::from_slice(plain)
            .map_err(|_| AppError::new("ERR-ST-007", "本地保险箱内容格式损坏，拒绝静默覆盖"))?;
        Ok(map)
    }

    fn write_map(&self, map: &HashMap<String, String>) -> AppResult<()> {
        let key_bytes = self.load_or_create_key()?;
        let unbound = UnboundKey::new(&AES_256_GCM, &key_bytes)
            .map_err(|_| AppError::new("ERR-ST-007", "初始化本地加密器失败"))?;
        let key = LessSafeKey::new(unbound);

        let rng = SystemRandom::new();
        let mut nonce_bytes = [0u8; NONCE_LEN];
        rng.fill(&mut nonce_bytes)
            .map_err(|_| AppError::new("ERR-ST-007", "生成加密随机数失败"))?;
        let nonce = Nonce::assume_unique_for_key(nonce_bytes);

        let mut in_out = serde_json::to_vec(map)?;
        key.seal_in_place_append_tag(nonce, Aad::from(VAULT_AAD), &mut in_out)
            .map_err(|_| AppError::new("ERR-ST-007", "加密 API Key 失败"))?;

        let mut payload = Vec::with_capacity(NONCE_LEN + in_out.len());
        payload.extend_from_slice(&nonce_bytes);
        payload.extend_from_slice(&in_out);
        Self::write_owner_only(&self.enc_path(), &payload)
    }
}

impl SecretStore for LocalVaultSecretStore {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()> {
        let _guard = self.lock.lock().unwrap();
        let mut map = self.read_map()?;
        map.insert(account.to_string(), secret.to_string());
        self.write_map(&map)
    }

    fn get_secret(&self, account: &str) -> AppResult<Option<String>> {
        let _guard = self.lock.lock().unwrap();
        let map = self.read_map()?;
        Ok(map.get(account).cloned())
    }

    fn delete_secret(&self, account: &str) -> AppResult<()> {
        let _guard = self.lock.lock().unwrap();
        if !self.enc_path().exists() {
            return Ok(());
        }
        let mut map = self.read_map()?;
        map.remove(account);
        self.write_map(&map)
    }
}

/// In-memory SecretStore for isolated unit/integration tests and denial simulation.
#[derive(Default)]
pub struct MemorySecretStore {
    map: Mutex<HashMap<String, String>>,
    deny_all: Mutex<bool>,
}

impl MemorySecretStore {
    pub fn new() -> Self {
        Self::default()
    }

    pub fn set_deny(&self, deny: bool) {
        *self.deny_all.lock().unwrap() = deny;
    }

    pub fn snapshot(&self) -> HashMap<String, String> {
        self.map.lock().unwrap().clone()
    }
}

impl SecretStore for MemorySecretStore {
    fn set_secret(&self, account: &str, secret: &str) -> AppResult<()> {
        if *self.deny_all.lock().unwrap() {
            return Err(AppError::new(
                "ERR-ST-007",
                "macOS 钥匙串拒绝授权，严禁降级写入明文",
            ));
        }
        self.map
            .lock()
            .unwrap()
            .insert(account.to_string(), secret.to_string());
        Ok(())
    }

    fn get_secret(&self, account: &str) -> AppResult<Option<String>> {
        if *self.deny_all.lock().unwrap() {
            return Err(AppError::new(
                "ERR-ST-007",
                "macOS 钥匙串拒绝读取授权",
            ));
        }
        Ok(self.map.lock().unwrap().get(account).cloned())
    }

    fn delete_secret(&self, account: &str) -> AppResult<()> {
        if *self.deny_all.lock().unwrap() {
            return Err(AppError::new(
                "ERR-ST-007",
                "macOS 钥匙串拒绝删除授权",
            ));
        }
        self.map.lock().unwrap().remove(account);
        Ok(())
    }
}
