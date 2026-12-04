use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fs;
use std::io::Write;
use std::path::{Path, PathBuf};
use zeroize::Zeroizing;

pub const DB_KEY_FILE_NAME: &str = "nexstock-db-key.dpapi";
pub const AUTH_SESSION_FILE_NAME: &str = "nexstock-auth-session.dpapi";

const DB_KEY_MAGIC: &[u8; 8] = b"NXDBK1\0\0";
const AUTH_SESSION_MAGIC: &[u8; 8] = b"NXAUTH1\0";
const DPAPI_DOMAIN_ENTROPY: &[u8] = b"NexStock.Desktop.DPAPI.v1";
const SQLITE_PLAINTEXT_HEADER: &[u8; 16] = b"SQLite format 3\0";

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ProtectedAuthSession {
    pub refresh_token: String,
    pub user_id: Option<String>,
    pub email: Option<String>,
    pub updated_at: String,
}

#[derive(Debug)]
pub struct DbKeyResolution {
    pub key: Zeroizing<[u8; 32]>,
    pub created_new: bool,
    pub db_exists: bool,
    pub db_is_plaintext: bool,
}

/// Abstract secret protection backend so macOS Keychain / Linux Secret Service
/// can be added behind this trait without altering callers.
pub trait SecureSecretStore: Send + Sync {
    fn protect_secret(&self, description: &str, plaintext: &[u8]) -> Result<Vec<u8>, String>;
    fn unprotect_secret(&self, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, String>;
}

#[cfg(target_os = "windows")]
pub struct WindowsDpapiSecretStore;

#[cfg(target_os = "windows")]
impl Default for WindowsDpapiSecretStore {
    fn default() -> Self {
        Self
    }
}

#[cfg(target_os = "windows")]
impl SecureSecretStore for WindowsDpapiSecretStore {
    fn protect_secret(&self, description: &str, plaintext: &[u8]) -> Result<Vec<u8>, String> {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::Foundation::{GetLastError, LocalFree};
        use windows_sys::Win32::Security::Cryptography::{
            CryptProtectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        };

        let mut wide_desc: Vec<u16> = description.encode_utf16().collect();
        wide_desc.push(0);

        let data_in = CRYPT_INTEGER_BLOB {
            cbData: u32::try_from(plaintext.len())
                .map_err(|_| "Secret exceeds maximum Win32 DPAPI buffer size".to_string())?,
            pbData: plaintext.as_ptr() as *mut u8,
        };
        let entropy = CRYPT_INTEGER_BLOB {
            cbData: DPAPI_DOMAIN_ENTROPY.len() as u32,
            pbData: DPAPI_DOMAIN_ENTROPY.as_ptr() as *mut u8,
        };
        let mut data_out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: null_mut(),
        };

        // CurrentUser scope is the Win32 default when CRYPTPROTECT_LOCAL_MACHINE is omitted.
        let ok = unsafe {
            CryptProtectData(
                &data_in,
                wide_desc.as_ptr(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut data_out,
            )
        };
        if ok == 0 {
            let code = unsafe { GetLastError() };
            return Err(format!(
                "[NX_DPAPI_PROTECT_FAILED] Windows DPAPI CryptProtectData failed (Win32 error {code})."
            ));
        }
        if data_out.pbData.is_null() || data_out.cbData == 0 {
            return Err("[NX_DPAPI_PROTECT_FAILED] Windows DPAPI returned empty protected blob.".to_string());
        }

        let protected = unsafe {
            let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
            let vec = slice.to_vec();
            LocalFree(data_out.pbData as _);
            vec
        };
        Ok(protected)
    }

    fn unprotect_secret(&self, blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::Foundation::{GetLastError, LocalFree};
        use windows_sys::Win32::Security::Cryptography::{
            CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        };

        if blob.is_empty() {
            return Err("[NX_DPAPI_UNPROTECT_FAILED] Protected secret blob is empty.".to_string());
        }

        let data_in = CRYPT_INTEGER_BLOB {
            cbData: u32::try_from(blob.len())
                .map_err(|_| "Protected blob exceeds maximum Win32 DPAPI buffer size".to_string())?,
            pbData: blob.as_ptr() as *mut u8,
        };
        let entropy = CRYPT_INTEGER_BLOB {
            cbData: DPAPI_DOMAIN_ENTROPY.len() as u32,
            pbData: DPAPI_DOMAIN_ENTROPY.as_ptr() as *mut u8,
        };
        let mut data_out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: null_mut(),
        };

        let ok = unsafe {
            CryptUnprotectData(
                &data_in,
                null_mut(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut data_out,
            )
        };
        if ok == 0 {
            let code = unsafe { GetLastError() };
            return Err(format!(
                "[NX_SEC_KEY_INACCESSIBLE] Windows DPAPI CryptUnprotectData failed (Win32 error {code}). Verify this is the original Windows user account and the protected key file has not been tampered with."
            ));
        }
        if data_out.pbData.is_null() {
            return Err("[NX_SEC_KEY_INACCESSIBLE] Windows DPAPI returned null plaintext pointer.".to_string());
        }

        let out = unsafe {
            let slice = std::slice::from_raw_parts(data_out.pbData, data_out.cbData as usize);
            let mut buf = Zeroizing::new(slice.to_vec());
            // Scrub Win32 heap allocation before LocalFree
            std::ptr::write_bytes(data_out.pbData, 0, data_out.cbData as usize);
            LocalFree(data_out.pbData as _);
            // ensure move returns Clean Zeroizing<Vec<u8>>
            std::mem::take(&mut *buf)
        };
        Ok(Zeroizing::new(out))
    }
}

#[cfg(not(target_os = "windows"))]
#[derive(Default)]
pub struct UnsupportedPlatformSecretStore;

#[cfg(not(target_os = "windows"))]
impl SecureSecretStore for UnsupportedPlatformSecretStore {
    fn protect_secret(&self, _description: &str, _plaintext: &[u8]) -> Result<Vec<u8>, String> {
        Err("[NX_SEC_PLATFORM_UNSUPPORTED] Platform keyring backend not yet configured for this OS.".to_string())
    }

    fn unprotect_secret(&self, _blob: &[u8]) -> Result<Zeroizing<Vec<u8>>, String> {
        Err("[NX_SEC_PLATFORM_UNSUPPORTED] Platform keyring backend not yet configured for this OS.".to_string())
    }
}

pub fn default_secret_store() -> impl SecureSecretStore {
    #[cfg(target_os = "windows")]
    {
        WindowsDpapiSecretStore
    }
    #[cfg(not(target_os = "windows"))]
    {
        UnsupportedPlatformSecretStore
    }
}

pub fn db_key_path_for(db_path: &Path) -> Result<PathBuf, String> {
    let parent = db_path
        .parent()
        .ok_or_else(|| "Database path does not have a parent directory".to_string())?;
    Ok(parent.join(DB_KEY_FILE_NAME))
}

pub fn auth_session_path_for(app_data_dir: &Path) -> PathBuf {
    app_data_dir.join(AUTH_SESSION_FILE_NAME)
}

pub fn is_plaintext_sqlite_file(path: &Path) -> Result<bool, String> {
    if !path.exists() {
        return Ok(false);
    }
    let meta = fs::metadata(path).map_err(|e| format!("Failed inspecting database metadata: {e}"))?;
    if meta.len() == 0 {
        return Ok(false);
    }
    let mut file = fs::File::open(path).map_err(|e| format!("Failed opening database header check: {e}"))?;
    let mut header = [0u8; 16];
    use std::io::Read;
    let n = file.read(&mut header).map_err(|e| format!("Failed reading database header: {e}"))?;
    if n < 16 {
        return Ok(false);
    }
    Ok(&header == SQLITE_PLAINTEXT_HEADER)
}

pub fn atomic_write_bytes(target_path: &Path, bytes: &[u8]) -> Result<(), String> {
    if let Some(parent) = target_path.parent() {
        fs::create_dir_all(parent).map_err(|e| format!("Failed creating secret directory: {e}"))?;
    }
    let tmp_path = target_path.with_extension("dpapi.tmp");
    {
        let mut f = fs::File::create(&tmp_path)
            .map_err(|e| format!("Failed creating staging secret file: {e}"))?;
        f.write_all(bytes)
            .map_err(|e| format!("Failed writing staging secret file: {e}"))?;
        f.sync_all()
            .map_err(|e| format!("Failed flushing staging secret file: {e}"))?;
    }
    if target_path.exists() {
        let bak_path = target_path.with_extension("dpapi.bak");
        let _ = fs::remove_file(&bak_path);
        fs::rename(target_path, &bak_path)
            .map_err(|e| format!("Failed backing up prior secret file: {e}"))?;
        if let Err(err) = fs::rename(&tmp_path, target_path) {
            let _ = fs::rename(&bak_path, target_path);
            return Err(format!("Failed activating updated secret file: {err}"));
        }
        let _ = fs::remove_file(&bak_path);
    } else {
        fs::rename(&tmp_path, target_path)
            .map_err(|e| format!("Failed activating new secret file: {e}"))?;
    }
    Ok(())
}

fn wrap_db_key_payload(key: &[u8; 32]) -> Zeroizing<Vec<u8>> {
    let mut payload = Zeroizing::new(Vec::with_capacity(64));
    payload.extend_from_slice(key);
    let digest = Sha256::digest(key);
    payload.extend_from_slice(&digest);
    payload
}

fn unwrap_db_key_payload(payload: &[u8]) -> Result<Zeroizing<[u8; 32]>, String> {
    if payload.len() != 64 {
        return Err(
            "[NX_SEC_KEY_CORRUPTED] Protected database key payload length is invalid.".to_string(),
        );
    }
    let mut key = Zeroizing::new([0u8; 32]);
    key.copy_from_slice(&payload[..32]);
    let expected_digest = Sha256::digest(&*key);
    if expected_digest.as_slice() != &payload[32..64] {
        return Err(
            "[NX_SEC_KEY_CORRUPTED] Protected database key integrity digest mismatch.".to_string(),
        );
    }
    Ok(key)
}

pub fn load_existing_db_key(
    key_path: &Path,
    store: &dyn SecureSecretStore,
) -> Result<Zeroizing<[u8; 32]>, String> {
    let raw = fs::read(key_path).map_err(|e| {
        format!(
            "[NX_SEC_KEY_INACCESSIBLE] Cannot read protected key file {}: {e}",
            key_path.display()
        )
    })?;
    if raw.len() <= DB_KEY_MAGIC.len() || &raw[..DB_KEY_MAGIC.len()] != DB_KEY_MAGIC {
        return Err(format!(
            "[NX_SEC_KEY_CORRUPTED] Protected key file {} has an unrecognized or corrupted header.",
            key_path.display()
        ));
    }
    let unprotected = store.unprotect_secret(&raw[DB_KEY_MAGIC.len()..])?;
    unwrap_db_key_payload(&unprotected)
}

pub fn resolve_or_initialize_db_key(
    db_path: &Path,
    key_path: &Path,
    store: &dyn SecureSecretStore,
) -> Result<DbKeyResolution, String> {
    let db_exists = db_path.exists()
        && fs::metadata(db_path)
            .map(|m| m.len() > 0)
            .unwrap_or(false);
    let db_is_plaintext = if db_exists {
        is_plaintext_sqlite_file(db_path)?
    } else {
        false
    };

    if key_path.exists() {
        let key = load_existing_db_key(key_path, store)?;
        return Ok(DbKeyResolution {
            key,
            created_new: false,
            db_exists,
            db_is_plaintext,
        });
    }

    // Critical fail-closed invariant:
    // Never silently generate a replacement key if an already-encrypted database exists on disk!
    if db_exists && !db_is_plaintext {
        return Err(format!(
            "[NX_SEC_KEY_MISSING] Encrypted NexStock database exists at {}, but DPAPI key file {} is missing. Refusing to overwrite or regenerate key. Restore the matching DPAPI key or import an encrypted recovery backup.",
            db_path.display(),
            key_path.display()
        ));
    }

    // Either brand-new install OR legacy plaintext DB awaiting one-time SQLCipher migration.
    let mut raw_key = Zeroizing::new([0u8; 32]);
    OsRng.fill_bytes(&mut *raw_key);
    let payload = wrap_db_key_payload(&raw_key);
    let protected_blob = store.protect_secret("NexStock Desktop SQLCipher DB Key", &payload)?;

    let mut file_bytes = Vec::with_capacity(DB_KEY_MAGIC.len() + protected_blob.len());
    file_bytes.extend_from_slice(DB_KEY_MAGIC);
    file_bytes.extend_from_slice(&protected_blob);
    atomic_write_bytes(key_path, &file_bytes)?;

    Ok(DbKeyResolution {
        key: raw_key,
        created_new: true,
        db_exists,
        db_is_plaintext,
    })
}

pub fn format_sqlcipher_hex_key(key: &[u8; 32]) -> Zeroizing<String> {
    Zeroizing::new(format!("x'{}'", hex::encode(key)))
}

pub fn store_refresh_session(
    session_path: &Path,
    session: &ProtectedAuthSession,
    store: &dyn SecureSecretStore,
) -> Result<(), String> {
    if session.refresh_token.trim().is_empty() {
        return Err("Cannot store empty refresh token".to_string());
    }
    let json = Zeroizing::new(
        serde_json::to_vec(session)
            .map_err(|e| format!("Failed serializing protected auth session: {e}"))?,
    );
    let protected = store.protect_secret("NexStock Desktop Auth Refresh Session", &json)?;
    let mut out = Vec::with_capacity(AUTH_SESSION_MAGIC.len() + protected.len());
    out.extend_from_slice(AUTH_SESSION_MAGIC);
    out.extend_from_slice(&protected);
    atomic_write_bytes(session_path, &out)
}

pub fn load_refresh_session(
    session_path: &Path,
    store: &dyn SecureSecretStore,
) -> Result<Option<ProtectedAuthSession>, String> {
    if !session_path.exists() {
        return Ok(None);
    }
    let raw = fs::read(session_path).map_err(|e| {
        format!(
            "[NX_AUTH_SESSION_READ_FAILED] Unable to read protected session file: {e}"
        )
    })?;
    if raw.len() <= AUTH_SESSION_MAGIC.len() || &raw[..AUTH_SESSION_MAGIC.len()] != AUTH_SESSION_MAGIC {
        return Err(
            "[NX_AUTH_SESSION_CORRUPTED] Protected auth session file header is invalid."
                .to_string(),
        );
    }
    let decrypted = store.unprotect_secret(&raw[AUTH_SESSION_MAGIC.len()..])?;
    let parsed: ProtectedAuthSession = serde_json::from_slice(&decrypted).map_err(|_| {
        "[NX_AUTH_SESSION_CORRUPTED] Protected auth session payload could not be decoded."
            .to_string()
    })?;
    if parsed.refresh_token.trim().is_empty() {
        return Ok(None);
    }
    Ok(Some(parsed))
}

pub fn clear_refresh_session(session_path: &Path) -> Result<(), String> {
    if session_path.exists() {
        fs::remove_file(session_path)
            .map_err(|e| format!("Failed clearing protected auth session: {e}"))?;
    }
    let bak = session_path.with_extension("dpapi.bak");
    if bak.exists() {
        let _ = fs::remove_file(bak);
    }
    Ok(())
}
