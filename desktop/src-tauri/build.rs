// Red-team SUP-04: every app command is declared here, so a window can call only the commands its capability file grants
// (capabilities/main.json, capabilities/capture.json). Without this list, any window could call any command.
const COMMANDS: &[&str] = &[
    "set_reminders",
    "notify",
    "secret_set",
    "secret_get",
    "secret_delete",
    "sync_folder_pick",
    "sync_folder_get",
    "sync_folder_clear",
    "sync_folder_list",
    "sync_folder_remove",
    "sync_folder_read",
    "sync_folder_write",
    "http_request",
    "fetch_ics",
    "oauth_loopback",
    "open_url",
    "bookmark_open_path",
    "bookmark_run",
    "capture_server_start",
    "capture_server_stop",
    "capture_server_status",
    "capture_forward",
    "open_capture_window",
    "autostart_set",
    "autostart_get",
    "shortcut_set",
    "shortcut_get",
    "deep_link_initial",
    "show_main_window",
    "office_status",
    "office_convert",
];

fn main() {
    tauri_build::try_build(tauri_build::Attributes::new().app_manifest(tauri_build::AppManifest::new().commands(COMMANDS))).expect("failed to run tauri-build");
}
