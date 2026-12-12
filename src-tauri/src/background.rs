//! Lumen in the background: closing the window hides it to the tray (when the person keeps
//! that setting on), so the live connection stays open and notices still pop up as system
//! notifications. It can start with the computer, hidden (`--hidden`), and a second launch
//! (the Start menu, a notification) brings back the running one.

use std::sync::atomic::{AtomicBool, Ordering};
use tauri::menu::{Menu, MenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Manager, WindowEvent};
use tauri_plugin_autostart::ManagerExt;

/// The argument the login entry starts Lumen with.
pub const HIDDEN: &str = "--hidden";

/// Whether closing the window keeps Lumen running. On until the webview says otherwise, so a
/// close before the settings load never quits by surprise.
pub struct KeepRunning(pub AtomicBool);

pub fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = AsRef::<tauri::Webview>::as_ref(&w).show();
        let _ = w.set_focus();
    }
}

/// Hides the window, and tells WebView2 its page is hidden too, so the sky and the themes stop
/// drawing (a hidden window alone leaves the page "visible" and animating).
fn hide(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = AsRef::<tauri::Webview>::as_ref(&w).hide();
        let _ = w.hide();
    }
}

pub fn setup(app: &tauri::App) -> tauri::Result<()> {
    app.manage(KeepRunning(AtomicBool::new(true)));

    let open = MenuItem::with_id(app, "open", "Open Lumen", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "Quit Lumen", true, None::<&str>)?;
    let menu = Menu::with_items(app, &[&open, &quit])?;
    let mut tray = TrayIconBuilder::with_id("lumen")
        .tooltip("Lumen")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, e| match e.id().as_ref() {
            "open" => show(app),
            "quit" => app.exit(0),
            _ => {}
        })
        .on_tray_icon_event(|tray, e| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = e {
                show(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tray = tray.icon(icon.clone());
    }
    tray.build(app)?;

    // The window starts hidden (tauri.conf.json): shown now, unless this is the login start.
    if !std::env::args().any(|a| a == HIDDEN) {
        show(app.handle());
    }
    Ok(())
}

/// Closing the window hides it while Lumen keeps running in the background.
pub fn on_window_event(window: &tauri::Window, event: &WindowEvent) {
    if let WindowEvent::CloseRequested { api, .. } = event {
        if window.state::<KeepRunning>().0.load(Ordering::Relaxed) {
            api.prevent_close();
            hide(window.app_handle());
        }
    }
}

/// Applies the person's choices: keep running when the window closes, and start with the computer.
#[tauri::command]
pub fn set_background(app: AppHandle, keep: bool, at_login: bool) -> Result<bool, String> {
    app.state::<KeepRunning>().0.store(keep, Ordering::Relaxed);
    // Dev builds never touch the startup list: it would point Windows at target\debug.
    if cfg!(debug_assertions) {
        return Ok(false);
    }
    let launch = app.autolaunch();
    let now = launch.is_enabled().unwrap_or(false);
    // Starting with the computer only makes sense while closing keeps it running.
    let want = keep && at_login;
    if want != now {
        let r = if want { launch.enable() } else { launch.disable() };
        r.map_err(|e| e.to_string())?;
    }
    Ok(want)
}

/// Quits for real (the tray's Quit, or the app asking to).
#[tauri::command]
pub fn quit_app(app: AppHandle) {
    app.exit(0);
}
