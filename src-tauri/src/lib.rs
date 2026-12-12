mod background;
mod boot;
mod db;
mod device;
mod files;
mod reminders;
mod spell;

use tauri::Manager;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        // First, so a second launch hands over to the running Lumen before anything starts.
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| background::show(app)))
        .plugin(tauri_plugin_autostart::Builder::new().args([background::HIDDEN]).build())
        .plugin(tauri_plugin_process::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // Dev builds can point at a scratch database (LUMEN_DATA_DIR) so testing never
            // touches the real notes; release builds always use the app data dir.
            let dir = match std::env::var_os("LUMEN_DATA_DIR").filter(|_| cfg!(debug_assertions)) {
                Some(d) => std::path::PathBuf::from(d),
                None => app.path().app_data_dir()?,
            };
            std::fs::create_dir_all(&dir)?;
            app.manage(db::Db::open(&dir.join("lumen.db"))?);
            app.manage(files::FilesDir(dir.join("files")));
            // While WebView2 starts: read what the first screen will ask for.
            app.manage(boot::Boot::start(app.handle(), &dir));
            background::setup(app)?;
            Ok(())
        })
        .on_window_event(background::on_window_event)
        .invoke_handler(tauri::generate_handler![
            db::db_query,
            db::db_batch,
            boot::boot_take,
            boot::boot_plan,
            spell::spell_warm,
            spell::spell_check,
            spell::spell_suggest,
            spell::spell_personal,
            device::device_location,
            device::save_file,
            files::file_put,
            files::file_get,
            reminders::schedule_reminders,
            background::set_background,
            background::quit_app
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lumen");
}
