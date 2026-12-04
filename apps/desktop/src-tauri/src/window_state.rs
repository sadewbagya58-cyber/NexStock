use serde::{Deserialize, Serialize};
use std::path::Path;
use std::sync::Mutex;

pub const MIN_WINDOW_WIDTH: f64 = 800.0;
pub const MIN_WINDOW_HEIGHT: f64 = 600.0;
pub const DEFAULT_WINDOW_WIDTH: f64 = 1366.0;
pub const DEFAULT_WINDOW_HEIGHT: f64 = 840.0;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
pub struct WindowState {
    pub width: f64,
    pub height: f64,
    pub x: Option<f64>,
    pub y: Option<f64>,
    pub maximized: bool,
}

impl Default for WindowState {
    fn default() -> Self {
        Self {
            width: DEFAULT_WINDOW_WIDTH,
            height: DEFAULT_WINDOW_HEIGHT,
            x: None,
            y: None,
            maximized: false,
        }
    }
}

impl WindowState {
    pub fn clamp_dimensions(&mut self) {
        if !self.width.is_finite() || self.width < MIN_WINDOW_WIDTH {
            self.width = DEFAULT_WINDOW_WIDTH;
        }
        if !self.height.is_finite() || self.height < MIN_WINDOW_HEIGHT {
            self.height = DEFAULT_WINDOW_HEIGHT;
        }
        if self.x.is_some_and(|v| !v.is_finite() || !(-32000.0..=32000.0).contains(&v)) {
            self.x = None;
        }
        if self.y.is_some_and(|v| !v.is_finite() || !(-32000.0..=32000.0).contains(&v)) {
            self.y = None;
        }
    }
}

pub struct WindowStateStore {
    pub path: std::path::PathBuf,
    pub state: Mutex<WindowState>,
}

pub fn load_window_state(path: &Path) -> WindowState {
    let raw = match std::fs::read_to_string(path) {
        Ok(content) => content,
        Err(_) => return WindowState::default(),
    };
    let clean_raw = raw.trim_start_matches('\u{feff}');
    let mut parsed: WindowState = match serde_json::from_str(clean_raw) {
        Ok(state) => state,
        Err(_) => return WindowState::default(),
    };
    parsed.clamp_dimensions();
    parsed
}

pub fn save_window_state(path: &Path, state: &WindowState) -> Result<(), String> {
    let mut clean = state.clone();
    clean.clamp_dimensions();
    if let Some(parent) = path.parent() {
        std::fs::create_dir_all(parent)
            .map_err(|e| format!("Failed creating window state dir: {e}"))?;
    }
    let json = serde_json::to_string_pretty(&clean)
        .map_err(|e| format!("Failed serializing window state: {e}"))?;
    std::fs::write(path, json).map_err(|e| format!("Failed writing window state: {e}"))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn clamps_undersized_and_non_finite_dimensions() {
        let mut s = WindowState {
            width: 320.0,
            height: f64::NAN,
            x: Some(99999.0),
            y: Some(-50.0),
            maximized: false,
        };
        s.clamp_dimensions();
        assert_eq!(s.width, DEFAULT_WINDOW_WIDTH);
        assert_eq!(s.height, DEFAULT_WINDOW_HEIGHT);
        assert_eq!(s.x, None);
        assert_eq!(s.y, Some(-50.0));
    }

    #[test]
    fn round_trips_valid_window_state() {
        let dir = std::env::temp_dir().join(format!("nexstock-winstate-{}", uuid::Uuid::new_v4()));
        let file = dir.join("nexstock-window-state.json");
        let original = WindowState {
            width: 1024.0,
            height: 768.0,
            x: Some(120.0),
            y: Some(80.0),
            maximized: true,
        };
        save_window_state(&file, &original).expect("save succeeds");
        let loaded = load_window_state(&file);
        assert_eq!(loaded, original);
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn returns_default_for_corrupt_or_missing_file() {
        let dir = std::env::temp_dir().join(format!("nexstock-winstate-corrupt-{}", uuid::Uuid::new_v4()));
        let file = dir.join("nexstock-window-state.json");
        assert_eq!(load_window_state(&file), WindowState::default());

        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(&file, "{broken-json").unwrap();
        assert_eq!(load_window_state(&file), WindowState::default());

        // UTF-8 BOM tolerance on Windows
        std::fs::write(&file, "\u{feff}{\"width\":1024,\"height\":768,\"x\":50,\"y\":60,\"maximized\":false}").unwrap();
        let bom_loaded = load_window_state(&file);
        assert_eq!(bom_loaded.width, 1024.0);
        assert_eq!(bom_loaded.height, 768.0);
        let _ = std::fs::remove_dir_all(&dir);
    }
}
