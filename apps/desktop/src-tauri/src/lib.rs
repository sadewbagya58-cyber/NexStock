pub mod commands;
pub mod crypto_backup;
pub mod db;
pub mod scanner;
pub mod security;
pub mod window_state;

use tauri::{LogicalPosition, LogicalSize, Manager, RunEvent, WindowEvent};
use window_state::{
    load_window_state, save_window_state, WindowStateStore, MIN_WINDOW_HEIGHT, MIN_WINDOW_WIDTH,
};

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let app = tauri::Builder::default()
        .setup(|app| {
            let app_data_dir = app
                .path()
                .app_data_dir()
                .map_err(|e| format!("Cannot resolve app data dir: {e}"))?;
            let db_path = app_data_dir.join("nexstock-offline.sqlite3");
            let db_state = db::open_and_migrate(db_path)?;
            app.manage(db_state);

            let win_state_path = app_data_dir.join("nexstock-window-state.json");
            let saved_state = load_window_state(&win_state_path);
            if !win_state_path.exists() {
                let _ = save_window_state(&win_state_path, &saved_state);
            }
            if let Some(main_window) = app.get_webview_window("main") {
                let _ = main_window
                    .set_min_size(Some(LogicalSize::new(MIN_WINDOW_WIDTH, MIN_WINDOW_HEIGHT)));
                if saved_state.maximized {
                    let _ = main_window.maximize();
                } else {
                    let _ = main_window
                        .set_size(LogicalSize::new(saved_state.width, saved_state.height));
                    if let (Some(x), Some(y)) = (saved_state.x, saved_state.y) {
                        let _ = main_window.set_position(LogicalPosition::new(x, y));
                    }
                }
            }
            app.manage(WindowStateStore {
                path: win_state_path,
                state: std::sync::Mutex::new(saved_state),
            });
            Ok(())
        })
        .on_window_event(|window, event| {
            if window.label() != "main" {
                return;
            }
            match event {
                WindowEvent::Resized(physical_size) => {
                    let maximized = window.is_maximized().unwrap_or(false);
                    let minimized = window.is_minimized().unwrap_or(false);
                    if let Some(store) = window.try_state::<WindowStateStore>() {
                        if let Ok(mut guard) = store.state.lock() {
                            guard.maximized = maximized;
                            if !maximized && !minimized {
                                let scale = window.scale_factor().unwrap_or(1.0);
                                let logical = physical_size.to_logical::<f64>(scale);
                                if logical.width >= MIN_WINDOW_WIDTH
                                    && logical.height >= MIN_WINDOW_HEIGHT
                                    && ((guard.width - logical.width).abs() > 1.0
                                        || (guard.height - logical.height).abs() > 1.0)
                                {
                                    guard.width = logical.width;
                                    guard.height = logical.height;
                                    let _ = save_window_state(&store.path, &guard);
                                }
                            } else if maximized {
                                let _ = save_window_state(&store.path, &guard);
                            }
                        }
                    }
                }
                WindowEvent::Moved(physical_pos) => {
                    let maximized = window.is_maximized().unwrap_or(false);
                    let minimized = window.is_minimized().unwrap_or(false);
                    if !maximized && !minimized {
                        if let Some(store) = window.try_state::<WindowStateStore>() {
                            if let Ok(mut guard) = store.state.lock() {
                                let scale = window.scale_factor().unwrap_or(1.0);
                                let logical = physical_pos.to_logical::<f64>(scale);
                                if (-32000.0..=32000.0).contains(&logical.x)
                                    && (-32000.0..=32000.0).contains(&logical.y)
                                    && (guard.x != Some(logical.x) || guard.y != Some(logical.y))
                                {
                                    guard.x = Some(logical.x);
                                    guard.y = Some(logical.y);
                                    let _ = save_window_state(&store.path, &guard);
                                }
                            }
                        }
                    }
                }
                WindowEvent::CloseRequested { .. } => {
                    if let Some(store) = window.try_state::<WindowStateStore>() {
                        if let Ok(mut guard) = store.state.lock() {
                            if let Ok(maximized) = window.is_maximized() {
                                guard.maximized = maximized;
                            }
                            let _ = save_window_state(&store.path, &guard);
                        }
                    }
                    if let Some(db_state) = window.try_state::<db::DesktopDbState>() {
                        if let Ok(conn) = db_state.conn.lock() {
                            let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                        }
                    }
                }
                _ => {}
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::desktop_get_status,
            commands::desktop_save_sync_snapshot,
            commands::desktop_resolve_barcode,
            commands::desktop_queue_offline_sale,
            commands::desktop_queue_print_job,
            commands::desktop_flush_sync_outbox,
            commands::desktop_save_draft_cart,
            commands::desktop_load_draft_cart,
            commands::desktop_clear_draft_cart,
            commands::desktop_list_local_invoices,
            commands::desktop_recover_in_flight_outbox,
            commands::desktop_check_integrity,
            commands::desktop_list_conflicts,
            commands::desktop_apply_sync_receipts,
            commands::desktop_set_device_security_state,
            commands::desktop_queue_offline_movement,
            commands::desktop_queue_offline_transfer,
            commands::desktop_queue_offline_waste_draft,
            commands::desktop_list_outbox,
            commands::desktop_resolve_local_conflict,
            commands::desktop_toggle_fullscreen,
            commands::desktop_store_auth_session,
            commands::desktop_has_auth_session,
            commands::desktop_refresh_auth_session,
            commands::desktop_clear_auth_session,
            commands::desktop_export_encrypted_backup,
            commands::desktop_import_encrypted_backup,
            commands::desktop_open_external_url,
            scanner::desktop_discover_scanner_devices,
            scanner::desktop_probe_serial_scanner,
        ])
        .build(tauri::generate_context!())
        .expect("error while building NexStock Tauri desktop runtime");

    app.run(|app_handle, event| {
        if let RunEvent::Exit = event {
            if let Some(db_state) = app_handle.try_state::<db::DesktopDbState>() {
                if let Ok(conn) = db_state.conn.lock() {
                    let _ = conn.execute_batch("PRAGMA wal_checkpoint(TRUNCATE);");
                }
            }
        }
    });
}
