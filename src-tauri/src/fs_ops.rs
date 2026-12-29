use std::collections::HashMap;
use std::ffi::OsString;
use std::fs::{self, File, OpenOptions};
use std::io::{ErrorKind, Read, Seek, SeekFrom, Write};
use std::path::{Component, Path, PathBuf};
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::UNIX_EPOCH;

use serde::Serialize;
use tauri::ipc::{InvokeBody, Request, Response};
use tauri::{AppHandle, Manager, State};

const MAX_SYMLINK_DEPTH: usize = 16;
const MAX_READ_AT_LEN: usize = 64 * 1024 * 1024;
static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);
static FORBIDDEN_ROOTS_CACHE: OnceLock<Vec<PathBuf>> = OnceLock::new();

#[derive(Default)]
pub struct OpenFiles {
    next_id: AtomicU32,
    files: Mutex<HashMap<u32, Arc<Mutex<File>>>>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct DirEntryInfo {
    pub name: String,
    pub is_directory: bool,
}

#[derive(Serialize)]
pub struct FileStatInfo {
    pub size: u64,
    pub mtime: Option<f64>,
}

#[derive(Serialize)]
pub struct BackupResultInfo {
    pub created: Vec<String>,
    pub failed: Option<String>,
    pub error: Option<String>,
}

fn forbidden_roots(app: &AppHandle) -> &'static [PathBuf] {
    FORBIDDEN_ROOTS_CACHE.get_or_init(|| {
        let mut roots = Vec::new();
        let resolver = app.path();

        if let Ok(home) = resolver.home_dir() {
            roots.push(home.join(".config"));
            roots.push(home.join(".ssh"));
        }
        if let Ok(app_data) = resolver.app_data_dir() {
            roots.push(app_data.join("EBWebView"));
        }
        if let Ok(app_local_data) = resolver.app_local_data_dir() {
            roots.push(app_local_data.join("EBWebView"));
        }
        if let Ok(data_dir) = resolver.data_dir() {
            roots.push(data_dir.join("EBWebView"));
        }
        if let Ok(local_data_dir) = resolver.local_data_dir() {
            roots.push(local_data_dir.join("EBWebView"));
        }

        let mut expanded = Vec::new();
        for root in roots {
            let norm = normalize_lexical(&root);
            if let Ok(canon) = fs::canonicalize(&root) {
                let canon_norm = normalize_lexical(&canon);
                if canon_norm != norm {
                    expanded.push(canon_norm);
                }
            }
            expanded.push(norm);
        }
        expanded
    })
}

/// Strips Windows `\\?\` verbatim disk prefix and `\\?\UNC\` prefix so paths compare consistently.
fn strip_verbatim_prefix(path: &Path) -> PathBuf {
    #[cfg(windows)]
    {
        use std::path::Prefix;
        let mut components = path.components();
        if let Some(Component::Prefix(p)) = components.next() {
            match p.kind() {
                Prefix::VerbatimDisk(..) => {
                    if let Some(s) = path.to_str().and_then(|s| s.get(4..)) {
                        return PathBuf::from(s);
                    }
                }
                Prefix::VerbatimUNC(..) => {
                    if let Some(s) = path.to_str().and_then(|s| s.get(8..)) {
                        return PathBuf::from(format!(r"\\{s}"));
                    }
                }
                _ => {}
            }
        }
    }
    path.to_path_buf()
}

/// Resolves `.` and `..` components without touching the filesystem.
fn normalize_lexical(path: &Path) -> PathBuf {
    let stripped = strip_verbatim_prefix(path);
    let mut out = PathBuf::new();

    for comp in stripped.components() {
        match comp {
            Component::Prefix(p) => out.push(p.as_os_str()),
            Component::RootDir => out.push(comp.as_os_str()),
            Component::CurDir => {}
            Component::ParentDir => {
                // Never pop past the root / prefix.
                if matches!(out.components().next_back(), Some(Component::Normal(_))) {
                    out.pop();
                }
            }
            Component::Normal(s) => out.push(s),
        }
    }

    out
}

fn component_eq(a: Component<'_>, b: Component<'_>) -> bool {
    #[cfg(windows)]
    {
        a.as_os_str()
            .to_string_lossy()
            .to_lowercase()
            == b.as_os_str().to_string_lossy().to_lowercase()
    }
    #[cfg(not(windows))]
    {
        a == b
    }
}

fn path_starts_with(path: &Path, root: &Path) -> bool {
    let mut path_iter = path.components();
    for root_comp in root.components() {
        match path_iter.next() {
            Some(path_comp) if component_eq(path_comp, root_comp) => {}
            _ => return false,
        }
    }
    true
}

fn is_forbidden(path: &Path, roots: &[PathBuf]) -> bool {
    roots.iter().any(|root| path_starts_with(path, root))
}

fn is_reparse_or_symlink(meta: &fs::Metadata) -> bool {
    if meta.file_type().is_symlink() {
        return true;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        const FILE_ATTRIBUTE_REPARSE_POINT: u32 = 0x0400;
        if (meta.file_attributes() & FILE_ATTRIBUTE_REPARSE_POINT) != 0 {
            return true;
        }
    }
    false
}

/// Checks whether `path` (or any existing prefix of it) is a symlink/junction when
/// `canonicalize()` is unsupported by the underlying filesystem (e.g. FUSE on Windows).
fn resolve_symlinks_fallback(path: &Path, depth: usize) -> Result<Option<PathBuf>, ()> {
    if depth >= MAX_SYMLINK_DEPTH {
        return Err(());
    }

    let mut current = PathBuf::new();
    let components: Vec<Component<'_>> = path.components().collect();
    for (idx, comp) in components.iter().enumerate() {
        current.push(comp.as_os_str());
        if !matches!(comp, Component::Normal(_)) {
            continue;
        }
        let meta = match fs::symlink_metadata(&current) {
            Ok(m) => m,
            Err(e) if e.kind() == ErrorKind::NotFound => return Ok(None),
            Err(e) if e.kind() == ErrorKind::PermissionDenied => return Err(()),
            // Virtual filesystems may return non-standard errors on intermediate segments.
            Err(_) => continue,
        };
        if is_reparse_or_symlink(&meta) {
            let target = fs::read_link(&current).map_err(|_| ())?;
            let mut next = if target.is_absolute() {
                target
            } else {
                current
                    .parent()
                    .unwrap_or_else(|| Path::new(""))
                    .join(target)
            };
            for rest in &components[idx + 1..] {
                next.push(rest.as_os_str());
            }
            return Ok(Some(normalize_lexical(&next)));
        }
    }

    Ok(None)
}

fn has_disallowed_windows_prefix(path: &Path) -> bool {
    #[cfg(windows)]
    {
        use std::path::Prefix;
        if let Some(Component::Prefix(p)) = path.components().next() {
            return matches!(p.kind(), Prefix::DeviceNS(..) | Prefix::Verbatim(..));
        }
    }
    false
}

fn validate_path_with_roots(raw_path: &str, roots: &[PathBuf]) -> Result<PathBuf, String> {
    if raw_path.is_empty() {
        return Err("forbidden path: ".to_string());
    }
    let raw = Path::new(raw_path);
    if !raw.is_absolute() || has_disallowed_windows_prefix(raw) {
        return Err(format!("forbidden path: {raw_path}"));
    }

    let mut current = normalize_lexical(raw);
    for depth in 0..=MAX_SYMLINK_DEPTH {
        if is_forbidden(&current, roots) {
            return Err(format!("forbidden path: {raw_path}"));
        }

        let mut candidate = current.clone();
        let mut tail: Vec<OsString> = Vec::new();
        let mut resolved: Option<PathBuf> = None;
        let mut fallback_target: Option<PathBuf> = None;

        loop {
            match fs::canonicalize(&candidate) {
                Ok(canon) => {
                    let mut full = canon;
                    for seg in tail.iter().rev() {
                        full.push(seg);
                    }
                    resolved = Some(normalize_lexical(&full));
                    break;
                }
                Err(e) if e.kind() == ErrorKind::NotFound => {
                    if let Some(name) = candidate.file_name() {
                        tail.push(name.to_os_string());
                        if !candidate.pop() {
                            break;
                        }
                    } else {
                        break;
                    }
                }
                Err(e) if e.kind() == ErrorKind::PermissionDenied => {
                    return Err(format!("forbidden path: {raw_path}"));
                }
                // FUSE / WinFsp / Dokan drives on Windows often fail `GetFinalPathNameByHandleW`
                // with ERROR_UNRECOGNIZED_VOLUME (1005) or similar even though normal file I/O works.
                // Fall back to lexical normalization plus explicit symlink/junction checks.
                Err(_) => match resolve_symlinks_fallback(&current, depth) {
                    Ok(Some(target)) => {
                        fallback_target = Some(target);
                        break;
                    }
                    Ok(None) => {
                        resolved = Some(current.clone());
                        break;
                    }
                    Err(()) => return Err(format!("forbidden path: {raw_path}")),
                },
            }
        }

        if let Some(target) = fallback_target {
            current = target;
            continue;
        }

        if let Some(final_path) = resolved {
            if is_forbidden(&final_path, roots) {
                return Err(format!("forbidden path: {raw_path}"));
            }
            // Return the resolved/canonicalized path to avoid symlink swap TOCTOU.
            return Ok(final_path);
        }

        return Ok(current);
    }

    Err(format!("forbidden path: {raw_path}"))
}

fn percent_decode_utf8(input: &str) -> Result<String, String> {
    let bytes = input.as_bytes();
    let mut out = Vec::with_capacity(bytes.len());
    let mut i = 0;
    while i < bytes.len() {
        if bytes[i] == b'%' {
            if i + 2 >= bytes.len() {
                return Err("invalid percent-encoding in path header".to_string());
            }
            let hex = std::str::from_utf8(&bytes[i + 1..i + 3])
                .map_err(|_| "invalid UTF-8 in path header".to_string())?;
            let value = u8::from_str_radix(hex, 16)
                .map_err(|_| "invalid hex escape in path header".to_string())?;
            out.push(value);
            i += 3;
        } else {
            out.push(bytes[i]);
            i += 1;
        }
    }
    String::from_utf8(out).map_err(|_| "path is not valid UTF-8".to_string())
}

/// Writes `data` to `target` atomically via a same-directory temp file + `sync_all` + `rename`.
/// Falls back to direct write only if the filesystem rejects atomic rename onto an existing file
/// (some virtual/FUSE drives do not implement replace-existing cleanly).
fn write_atomic(target: &Path, data: &[u8]) -> Result<(), String> {
    let parent = target
        .parent()
        .filter(|p| !p.as_os_str().is_empty())
        .ok_or_else(|| "cannot determine parent directory".to_string())?;
    let seq = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let tmp_name = format!(".vngedi.{}.{seq}.tmp", std::process::id());
    let tmp_path = parent.join(tmp_name);

    let write_res = (|| -> std::io::Result<()> {
        let mut file = OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&tmp_path)?;
        file.write_all(data)?;
        file.sync_all()?;
        Ok(())
    })();

    if let Err(err) = write_res {
        let _ = fs::remove_file(&tmp_path);
        return Err(err.to_string());
    }

    match fs::rename(&tmp_path, target) {
        Ok(()) => Ok(()),
        Err(rename_err) => {
            let _ = fs::remove_file(&tmp_path);
            if rename_err.kind() == ErrorKind::PermissionDenied {
                return Err(rename_err.to_string());
            }
            // Fallback for virtual filesystems (e.g. FUSE) that reject rename-replace.
            fs::write(target, data).map_err(|e| format!("{rename_err}; fallback write failed: {e}"))
        }
    }
}

async fn run_blocking<T, F>(f: F) -> Result<T, String>
where
    T: Send + 'static,
    F: FnOnce() -> Result<T, String> + Send + 'static,
{
    tauri::async_runtime::spawn_blocking(f)
        .await
        .map_err(|e| format!("task failed: {e}"))?
}

#[tauri::command]
pub async fn fs_read_dir(app: AppHandle, path: String) -> Result<Vec<DirEntryInfo>, String> {
    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        let entries = fs::read_dir(&valid).map_err(|e| e.to_string())?;
        let mut out = Vec::new();
        for entry in entries.flatten() {
            // Follow symlinks so symlinked save/game folders are still identified as directories.
            let is_directory = fs::metadata(entry.path())
                .map(|m| m.is_dir())
                .or_else(|_| entry.file_type().map(|t| t.is_dir()))
                .unwrap_or(false);
            out.push(DirEntryInfo {
                name: entry.file_name().to_string_lossy().into_owned(),
                is_directory,
            });
        }
        Ok(out)
    })
    .await
}

#[tauri::command]
pub async fn fs_read_text_file(app: AppHandle, path: String) -> Result<String, String> {
    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        fs::read_to_string(&valid).map_err(|e| e.to_string())
    })
    .await
}

#[tauri::command]
pub async fn fs_write_text_file(
    app: AppHandle,
    path: String,
    content: String,
) -> Result<(), String> {
    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        write_atomic(&valid, content.as_bytes())
    })
    .await
}

#[tauri::command]
pub async fn fs_read_file(app: AppHandle, path: String) -> Result<Response, String> {
    let roots = forbidden_roots(&app);
    let bytes = run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        fs::read(&valid).map_err(|e| e.to_string())
    })
    .await?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn fs_write_file(app: AppHandle, request: Request<'_>) -> Result<(), String> {
    let raw_header = request
        .headers()
        .get("path")
        .ok_or_else(|| "missing file path".to_string())?
        .to_str()
        .map_err(|_| "invalid path header".to_string())?;
    let path = percent_decode_utf8(raw_header)?;

    let data: Vec<u8> = match request.body() {
        InvokeBody::Raw(bytes) => bytes.clone(),
        InvokeBody::Json(serde_json::Value::Array(items)) => items
            .iter()
            .map(|v| {
                v.as_u64()
                    .and_then(|n| u8::try_from(n).ok())
                    .ok_or_else(|| format!("invalid byte in data to write: {v}"))
            })
            .collect::<Result<Vec<u8>, _>>()?,
        _ => return Err("unexpected request body".to_string()),
    };

    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        write_atomic(&valid, &data)
    })
    .await
}

/// Atomically creates `<path>.bak` (always refreshed) and `<path>.original.bak` (created once,
/// never overwritten) on the Rust side to avoid round-tripping save bytes over IPC.
#[tauri::command]
pub async fn fs_backup_file(app: AppHandle, path: String) -> Result<BackupResultInfo, String> {
    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid_src = validate_path_with_roots(&path, roots)?;
        match valid_src.try_exists() {
            Ok(false) => {
                return Ok(BackupResultInfo {
                    created: Vec::new(),
                    failed: None,
                    error: None,
                })
            }
            Err(e) => {
                return Ok(BackupResultInfo {
                    created: Vec::new(),
                    failed: Some(path),
                    error: Some(e.to_string()),
                })
            }
            Ok(true) => {}
        }

        let previous = format!("{path}.bak");
        let original = format!("{path}.original.bak");
        let valid_prev = validate_path_with_roots(&previous, roots)?;
        let valid_orig = validate_path_with_roots(&original, roots)?;

        let bytes = match fs::read(&valid_src) {
            Ok(b) => b,
            Err(e) => {
                return Ok(BackupResultInfo {
                    created: Vec::new(),
                    failed: Some(path),
                    error: Some(e.to_string()),
                })
            }
        };

        let mut created = Vec::new();
        if let Err(e) = write_atomic(&valid_prev, &bytes) {
            return Ok(BackupResultInfo {
                created,
                failed: Some(previous),
                error: Some(e),
            });
        }
        created.push(previous);

        // Create `.original.bak` atomically only if it does not already exist.
        match OpenOptions::new()
            .write(true)
            .create_new(true)
            .open(&valid_orig)
        {
            Ok(mut file) => {
                if let Err(e) = file.write_all(&bytes).and_then(|_| file.sync_all()) {
                    let _ = fs::remove_file(&valid_orig);
                    return Ok(BackupResultInfo {
                        created,
                        failed: Some(original),
                        error: Some(e.to_string()),
                    });
                }
                created.push(original);
            }
            Err(e) if e.kind() == ErrorKind::AlreadyExists => {}
            Err(e) => {
                return Ok(BackupResultInfo {
                    created,
                    failed: Some(original),
                    error: Some(e.to_string()),
                })
            }
        }

        Ok(BackupResultInfo {
            created,
            failed: None,
            error: None,
        })
    })
    .await
}

#[tauri::command]
pub async fn fs_exists(app: AppHandle, path: String) -> Result<bool, String> {
    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        match fs::metadata(&valid) {
            Ok(_) => Ok(true),
            Err(e) if e.kind() == ErrorKind::NotFound => Ok(false),
            Err(e) => Err(e.to_string()),
        }
    })
    .await
}

#[tauri::command]
pub async fn fs_stat(app: AppHandle, path: String) -> Result<FileStatInfo, String> {
    let roots = forbidden_roots(&app);
    run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        let meta = fs::metadata(&valid).map_err(|e| e.to_string())?;
        let mtime = meta.modified().ok().map(|t| match t.duration_since(UNIX_EPOCH) {
            Ok(d) => d.as_secs_f64() * 1000.0,
            Err(e) => -(e.duration().as_secs_f64() * 1000.0),
        });
        Ok(FileStatInfo {
            size: meta.len(),
            mtime,
        })
    })
    .await
}

#[tauri::command]
pub async fn fs_open_random(
    app: AppHandle,
    state: State<'_, OpenFiles>,
    path: String,
) -> Result<u32, String> {
    let roots = forbidden_roots(&app);
    let file = run_blocking(move || {
        let valid = validate_path_with_roots(&path, roots)?;
        File::open(&valid).map_err(|e| e.to_string())
    })
    .await?;

    let mut table = state
        .files
        .lock()
        .map_err(|_| "file table lock poisoned".to_string())?;
    let mut id = state.next_id.fetch_add(1, Ordering::Relaxed);
    while table.contains_key(&id) {
        id = state.next_id.fetch_add(1, Ordering::Relaxed);
    }
    table.insert(id, Arc::new(Mutex::new(file)));
    Ok(id)
}

#[tauri::command]
pub async fn fs_read_at(
    state: State<'_, OpenFiles>,
    id: u32,
    offset: u64,
    length: usize,
) -> Result<Response, String> {
    if length > MAX_READ_AT_LEN {
        return Err(format!("read length {length} exceeds limit"));
    }
    let handle = {
        let files = state
            .files
            .lock()
            .map_err(|_| "file table lock poisoned".to_string())?;
        files
            .get(&id)
            .cloned()
            .ok_or_else(|| format!("invalid file handle: {id}"))?
    };

    let bytes = run_blocking(move || {
        let mut file = handle
            .lock()
            .map_err(|_| "file lock poisoned".to_string())?;
        file.seek(SeekFrom::Start(offset))
            .map_err(|e| e.to_string())?;
        let mut buf = vec![0u8; length];
        let mut filled = 0usize;
        while filled < length {
            let read = file.read(&mut buf[filled..]).map_err(|e| e.to_string())?;
            if read == 0 {
                break;
            }
            filled += read;
        }
        buf.truncate(filled);
        Ok(buf)
    })
    .await?;
    Ok(Response::new(bytes))
}

#[tauri::command]
pub async fn fs_close_random(state: State<'_, OpenFiles>, id: u32) -> Result<(), String> {
    let removed = state
        .files
        .lock()
        .map_err(|_| "file table lock poisoned".to_string())?
        .remove(&id);
    if let Some(handle) = removed {
        let _ = run_blocking(move || {
            drop(handle);
            Ok(())
        })
        .await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn decodes_percent_encoded_utf8_paths() {
        let encoded = "Z%3A%5C%E5%AD%98%E6%A1%A3%5C1-1-LT1.save";
        assert_eq!(
            percent_decode_utf8(encoded).unwrap(),
            r"Z:\存档\1-1-LT1.save"
        );
    }

    #[test]
    fn rejects_relative_and_forbidden_paths() {
        #[cfg(windows)]
        let roots = vec![
            PathBuf::from(r"C:\Users\Alice\.ssh"),
            PathBuf::from(r"C:\Users\Alice\AppData\Roaming\com.vngedi.app\EBWebView"),
        ];
        #[cfg(not(windows))]
        let roots = vec![
            PathBuf::from("/home/alice/.ssh"),
            PathBuf::from("/home/alice/.config/com.vngedi.app/EBWebView"),
        ];

        assert!(validate_path_with_roots("", &roots).is_err());
        assert!(validate_path_with_roots("relative/save.save", &roots).is_err());

        #[cfg(windows)]
        {
            assert!(validate_path_with_roots(r"C:\Users\Alice\.ssh\id_rsa", &roots).is_err());
            assert!(validate_path_with_roots(r"c:\users\alice\.SSH\id_rsa", &roots).is_err());
            assert!(
                validate_path_with_roots(r"C:\Users\Alice\Games\..\.ssh\id_rsa", &roots).is_err()
            );
            assert!(
                validate_path_with_roots(r"\\?\C:\Users\Alice\.ssh\id_rsa", &roots).is_err()
            );
            assert!(
                validate_path_with_roots(r"C:\Users\Alice\.ssh2\not_ssh.save", &roots).is_ok()
            );
            assert!(validate_path_with_roots(r"Z:\app\game\saves\1-1-LT1.save", &roots).is_ok());
        }
        #[cfg(not(windows))]
        {
            assert!(validate_path_with_roots("/home/alice/.ssh/id_rsa", &roots).is_err());
            assert!(validate_path_with_roots("/home/alice/games/../.ssh/id_rsa", &roots).is_err());
            assert!(validate_path_with_roots("/home/alice/.ssh2/not_ssh.save", &roots).is_ok());
            assert!(validate_path_with_roots("/mnt/fuse/game/saves/1-1-LT1.save", &roots).is_ok());
        }
    }

    #[test]
    fn normalizes_parent_segments_and_verbatim_prefixes() {
        #[cfg(windows)]
        {
            assert_eq!(
                normalize_lexical(Path::new(r"Z:\app\..\..\game\.\saves\1.save")),
                PathBuf::from(r"Z:\game\saves\1.save")
            );
            assert_eq!(
                normalize_lexical(Path::new(r"\\?\UNC\server\share\dir\..\file.save")),
                PathBuf::from(r"\\server\share\file.save")
            );
        }
        #[cfg(not(windows))]
        assert_eq!(
            normalize_lexical(Path::new("/app/../../game/./saves/1.save")),
            PathBuf::from("/game/saves/1.save")
        );
    }

    #[test]
    fn writes_atomically_and_replaces_existing_file() {
        let dir = std::env::temp_dir().join(format!("vngedi_fs_ops_test_{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        let target = dir.join("save.dat");

        write_atomic(&target, b"first").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"first");
        write_atomic(&target, b"second").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"second");

        // No stray temp files left behind.
        let count = fs::read_dir(&dir).unwrap().count();
        assert_eq!(count, 1);

        let _ = fs::remove_dir_all(&dir);
    }
}
