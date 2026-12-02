use crate::error::{AppError, AppResult};
use std::path::Path;
use std::process::Command;
use tauri::{
    image::Image,
    menu::{Menu, MenuItem},
    tray::TrayIconBuilder,
    AppHandle, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder,
};

/// Open local data directory in macOS Finder (AC-F001-006).
pub fn open_directory_in_finder(dir: &Path) -> AppResult<()> {
    #[cfg(target_os = "macos")]
    {
        Command::new("open")
            .arg(dir)
            .spawn()
            .map_err(|e| AppError::new("ERR-ST-012", format!("无法打开 Finder: {}", e)))?;
        Ok(())
    }
    #[cfg(not(target_os = "macos"))]
    {
        let _ = dir;
        Ok(())
    }
}

/// Register macOS top status bar tray icon:
/// Strictly brush icon ONLY (no text label) with 3 menu items: 输入灵感 / 打开主窗口 / 退出.
/// Zero global hotkeys in Phase 1 (PSD-006 / AC-F002-001).
pub fn setup_tray(app: &AppHandle) -> tauri::Result<()> {
    let item_capture = MenuItem::with_id(app, "tray_capture", "输入灵感", true, None::<&str>)?;
    let item_open = MenuItem::with_id(app, "tray_open_main", "打开主窗口", true, None::<&str>)?;
    let item_quit = MenuItem::with_id(app, "tray_quit", "退出", true, None::<&str>)?;

    let menu = Menu::with_items(app, &[&item_capture, &item_open, &item_quit])?;

    let icon_bytes = include_bytes!("../../icons/tray-brush.png");
    let tray_image = Image::from_bytes(icon_bytes)?;

    let mut builder = TrayIconBuilder::with_id("fuwrite-tray")
        .menu(&menu)
        .show_menu_on_left_click(true)
        .on_menu_event(|app_handle, event| match event.id().as_ref() {
            "tray_capture" => {
                let _ = show_quick_capture_window(app_handle);
            }
            "tray_open_main" => {
                show_main_window(app_handle);
            }
            "tray_quit" => {
                app_handle.exit(0);
            }
            _ => {}
        });

    #[cfg(target_os = "macos")]
    {
        builder = builder.icon_templated(tray_image);
    }
    #[cfg(not(target_os = "macos"))]
    {
        builder = builder.icon(tray_image);
    }

    builder.build(app)?;
    Ok(())
}

pub fn show_main_window(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("main") {
        let _ = win.show();
        let _ = win.unminimize();
        let _ = win.set_focus();
    }
}

/// Show or create the borderless centered-top Quick Capture window (360×268, always on top).
/// Preserves form draft when hidden on blur/Esc (AC-F002-001).
pub fn show_quick_capture_window(app: &AppHandle) -> tauri::Result<()> {
    if let Some(win) = app.get_webview_window("quick-capture") {
        position_quick_capture_top_center(app, &win);
        let _ = win.show();
        let _ = win.set_focus();
        return Ok(());
    }

    let win = WebviewWindowBuilder::new(
        app,
        "quick-capture",
        WebviewUrl::App("index.html?window=quick-capture".into()),
    )
    .title("输入灵感")
    .inner_size(380.0, 276.0)
    .resizable(false)
    .decorations(false)
    .always_on_top(true)
    .skip_taskbar(true)
    .visible(false)
    .build()?;

    position_quick_capture_top_center(app, &win);

    // Hide on blur while preserving draft state inside React
    let win_clone = win.clone();
    win.on_window_event(move |event| {
        if let tauri::WindowEvent::Focused(false) = event {
            let _ = win_clone.hide();
        }
    });

    let _ = win.show();
    let _ = win.set_focus();
    Ok(())
}

fn position_quick_capture_top_center(app: &AppHandle, win: &tauri::WebviewWindow) {
    let monitor = app
        .get_webview_window("main")
        .and_then(|m| m.current_monitor().ok().flatten())
        .or_else(|| app.primary_monitor().ok().flatten());

    if let Some(mon) = monitor {
        let size = mon.size();
        let pos = mon.position();
        let scale = mon.scale_factor();
        let win_w = (380.0 * scale) as i32;
        let x = pos.x + ((size.width as i32) - win_w) / 2;
        // Centered horizontally, ~22% from top (Spotlight-like comfortable visual anchor)
        let y = pos.y + ((size.height as f64) * 0.22) as i32;
        let _ = win.set_position(PhysicalPosition::new(x, y));
    } else {
        let _ = win.center();
    }
}
