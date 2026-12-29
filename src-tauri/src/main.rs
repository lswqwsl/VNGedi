// Prevents additional console window on Windows in release, DO NOT REMOVE!!
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod fs_ops;

// Tauri 插件：对话框、打开外链、自动更新、重启进程。
// 文件读写走 fs_ops 命令以兼容 Windows FUSE 等虚拟盘。
fn main() {
    tauri::Builder::default()
        .manage(fs_ops::OpenFiles::default())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .invoke_handler(tauri::generate_handler![
            fs_ops::fs_read_dir,
            fs_ops::fs_read_text_file,
            fs_ops::fs_write_text_file,
            fs_ops::fs_read_file,
            fs_ops::fs_write_file,
            fs_ops::fs_backup_file,
            fs_ops::fs_list_backups,
            fs_ops::fs_restore_backup,
            fs_ops::fs_env_paths,
            fs_ops::fs_open_dir,
            fs_ops::fs_exists,
            fs_ops::fs_stat,
            fs_ops::fs_open_random,
            fs_ops::fs_read_at,
            fs_ops::fs_close_random,
        ])
        // Run app
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}