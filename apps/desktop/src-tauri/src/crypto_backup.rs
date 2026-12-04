use aes_gcm::aead::{Aead, KeyInit, Payload};
use aes_gcm::{Aes256Gcm, Nonce};
use argon2::{Algorithm, Argon2, Params, Version};
use base64::engine::general_purpose::STANDARD as B64;
use base64::Engine;
use rand::rngs::OsRng;
use rand::RngCore;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use zeroize::Zeroizing;

pub const ENCRYPTED_BACKUP_FORMAT_VERSION: u32 = 2;
pub const CURRENT_DESKTOP_SQLITE_SCHEMA_VERSION: i64 = 12;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Argon2KdfParams {
    pub m_cost_kib: u32,
    pub t_cost: u32,
    pub p_cost: u32,
}

impl Default for Argon2KdfParams {
    fn default() -> Self {
        Self {
            m_cost_kib: 65_536, // 64 MiB OWASP baseline
            t_cost: 3,
            p_cost: 1,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BackupAssociatedMetadata {
    pub format_version: u32,
    pub app: String,
    pub tenant_id: String,
    pub branch_id: String,
    pub device_id: String,
    pub exported_at: String,
    pub schema_version: i64,
    pub payload_sha256: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct EncryptedRecoveryBackupEnvelope {
    pub format_version: u32,
    pub encrypted: bool,
    pub app: String,
    pub algorithm: String,
    pub kdf: String,
    pub kdf_params: Argon2KdfParams,
    pub salt_base64: String,
    pub nonce_base64: String,
    pub metadata: BackupAssociatedMetadata,
    pub ciphertext_base64: String,
}

fn derive_backup_key(
    passphrase: &str,
    salt: &[u8],
    params: &Argon2KdfParams,
) -> Result<Zeroizing<[u8; 32]>, String> {
    if passphrase.is_empty() {
        return Err("[NX_BACKUP_PASSPHRASE_REQUIRED] Backup passphrase must not be empty.".to_string());
    }
    if params.m_cost_kib < 8192 || params.m_cost_kib > 524_288 {
        return Err("[NX_BACKUP_INVALID_KDF] Unsupported Argon2id memory parameter.".to_string());
    }
    if params.t_cost < 1 || params.t_cost > 16 || params.p_cost < 1 || params.p_cost > 8 {
        return Err("[NX_BACKUP_INVALID_KDF] Unsupported Argon2id cost parameter.".to_string());
    }
    let argon_params = Params::new(params.m_cost_kib, params.t_cost, params.p_cost, Some(32))
        .map_err(|e| format!("[NX_BACKUP_KDF_ERROR] Invalid Argon2id configuration: {e}"))?;
    let argon2 = Argon2::new(Algorithm::Argon2id, Version::V0x13, argon_params);
    let mut key = Zeroizing::new([0u8; 32]);
    argon2
        .hash_password_into(passphrase.as_bytes(), salt, &mut *key)
        .map_err(|e| format!("[NX_BACKUP_KDF_ERROR] Argon2id key derivation failed: {e}"))?;
    Ok(key)
}

pub fn encrypt_recovery_backup_json(
    passphrase: &str,
    tenant_id: &str,
    branch_id: &str,
    device_id: &str,
    schema_version: i64,
    plaintext_payload_json: &str,
) -> Result<EncryptedRecoveryBackupEnvelope, String> {
    if passphrase.chars().count() < 8 {
        return Err(
            "[NX_BACKUP_WEAK_PASSPHRASE] Backup passphrase must be at least 8 characters."
                .to_string(),
        );
    }
    if tenant_id.trim().is_empty() || branch_id.trim().is_empty() || device_id.trim().is_empty() {
        return Err("[NX_BACKUP_INVALID_METADATA] Backup tenant, branch, and device identifiers are required.".to_string());
    }

    let kdf_params = Argon2KdfParams::default();
    let mut salt = [0u8; 16];
    let mut nonce_bytes = [0u8; 12];
    OsRng.fill_bytes(&mut salt);
    OsRng.fill_bytes(&mut nonce_bytes);

    let key = derive_backup_key(passphrase, &salt, &kdf_params)?;
    let cipher = Aes256Gcm::new_from_slice(&*key)
        .map_err(|_| "[NX_BACKUP_CIPHER_INIT_FAILED] Failed initializing AES-256-GCM cipher.".to_string())?;

    let payload_sha256 = hex::encode(Sha256::digest(plaintext_payload_json.as_bytes()));
    let metadata = BackupAssociatedMetadata {
        format_version: ENCRYPTED_BACKUP_FORMAT_VERSION,
        app: "NexStock".to_string(),
        tenant_id: tenant_id.to_string(),
        branch_id: branch_id.to_string(),
        device_id: device_id.to_string(),
        exported_at: chrono::Utc::now().to_rfc3339(),
        schema_version,
        payload_sha256,
    };

    let aad_bytes = serde_json::to_vec(&metadata)
        .map_err(|e| format!("Failed serializing backup metadata AAD: {e}"))?;
    let ciphertext = cipher
        .encrypt(
            Nonce::from_slice(&nonce_bytes),
            Payload {
                msg: plaintext_payload_json.as_bytes(),
                aad: &aad_bytes,
            },
        )
        .map_err(|_| "[NX_BACKUP_ENCRYPT_FAILED] AES-256-GCM encryption failed.".to_string())?;

    Ok(EncryptedRecoveryBackupEnvelope {
        format_version: ENCRYPTED_BACKUP_FORMAT_VERSION,
        encrypted: true,
        app: "NexStock".to_string(),
        algorithm: "AES-256-GCM".to_string(),
        kdf: "Argon2id".to_string(),
        kdf_params,
        salt_base64: B64.encode(salt),
        nonce_base64: B64.encode(nonce_bytes),
        metadata,
        ciphertext_base64: B64.encode(ciphertext),
    })
}

pub fn decrypt_and_verify_recovery_backup(
    passphrase: &str,
    expected_tenant_id: Option<&str>,
    envelope: &EncryptedRecoveryBackupEnvelope,
) -> Result<Zeroizing<String>, String> {
    if !envelope.encrypted || envelope.format_version != ENCRYPTED_BACKUP_FORMAT_VERSION {
        return Err("[NX_BACKUP_FORMAT_UNSUPPORTED] Unsupported encrypted backup format version.".to_string());
    }
    if envelope.app != "NexStock" || envelope.metadata.app != "NexStock" {
        return Err("[NX_BACKUP_INVALID_APP] Backup file does not belong to NexStock.".to_string());
    }
    if envelope.algorithm != "AES-256-GCM" || envelope.kdf != "Argon2id" {
        return Err("[NX_BACKUP_UNSUPPORTED_CIPHER] Unsupported cipher suite or KDF.".to_string());
    }
    if envelope.metadata.format_version != ENCRYPTED_BACKUP_FORMAT_VERSION {
        return Err("[NX_BACKUP_TAMPERED_METADATA] Backup metadata version mismatch.".to_string());
    }
    if envelope.metadata.schema_version < 1
        || envelope.metadata.schema_version > CURRENT_DESKTOP_SQLITE_SCHEMA_VERSION
    {
        return Err(format!(
            "[NX_BACKUP_SCHEMA_INCOMPATIBLE] Backup schema version {} is incompatible with desktop runtime v{}.",
            envelope.metadata.schema_version, CURRENT_DESKTOP_SQLITE_SCHEMA_VERSION
        ));
    }
    if let Some(expected_tid) = expected_tenant_id {
        if !expected_tid.is_empty() && envelope.metadata.tenant_id != expected_tid {
            return Err(format!(
                "[NX_BACKUP_TENANT_MISMATCH] Backup belongs to tenant \"{}\" and cannot be restored into active tenant \"{}\".",
                envelope.metadata.tenant_id, expected_tid
            ));
        }
    }

    let salt = B64
        .decode(&envelope.salt_base64)
        .map_err(|_| "[NX_BACKUP_CORRUPTED] Invalid base64 salt in encrypted backup.".to_string())?;
    let nonce_bytes = B64
        .decode(&envelope.nonce_base64)
        .map_err(|_| "[NX_BACKUP_CORRUPTED] Invalid base64 nonce in encrypted backup.".to_string())?;
    if salt.len() < 16 || nonce_bytes.len() != 12 {
        return Err("[NX_BACKUP_CORRUPTED] Invalid cryptographic salt or nonce length.".to_string());
    }
    let ciphertext = B64
        .decode(&envelope.ciphertext_base64)
        .map_err(|_| "[NX_BACKUP_CORRUPTED] Invalid base64 ciphertext payload.".to_string())?;

    let key = derive_backup_key(passphrase, &salt, &envelope.kdf_params)?;
    let cipher = Aes256Gcm::new_from_slice(&*key)
        .map_err(|_| "[NX_BACKUP_CIPHER_INIT_FAILED] Failed initializing AES-256-GCM cipher.".to_string())?;
    let aad_bytes = serde_json::to_vec(&envelope.metadata)
        .map_err(|e| format!("Failed serializing backup metadata AAD: {e}"))?;

    let plaintext_bytes = Zeroizing::new(
        cipher
            .decrypt(
                Nonce::from_slice(&nonce_bytes),
                Payload {
                    msg: &ciphertext,
                    aad: &aad_bytes,
                },
            )
            .map_err(|_| {
                "[NX_BACKUP_AUTH_FAILED] Wrong passphrase or corrupted/tampered backup file (AEAD authentication failed)."
                    .to_string()
            })?,
    );

    let actual_sha = hex::encode(Sha256::digest(&*plaintext_bytes));
    if actual_sha != envelope.metadata.payload_sha256 {
        return Err(
            "[NX_BACKUP_CHECKSUM_MISMATCH] Decrypted backup payload checksum verification failed."
                .to_string(),
        );
    }

    let plaintext_str = String::from_utf8((*plaintext_bytes).clone()).map_err(|_| {
        "[NX_BACKUP_CORRUPTED] Decrypted backup payload is not valid UTF-8 JSON.".to_string()
    })?;

    Ok(Zeroizing::new(plaintext_str))
}
