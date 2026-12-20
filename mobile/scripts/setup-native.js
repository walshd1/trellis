#!/usr/bin/env node
/* Generate and patch the Capacitor native projects (idempotent).
 *
 *   node scripts/setup-native.js [android|ios|all]      (run from mobile/)
 *
 * 1. Builds the web bundle (../dist/web-mobile) if missing.
 * 2. `npx cap add <platform>` when android/ or ios/ doesn't exist yet.
 * 3. Patches the generated projects:
 *    Android: trellis:// deep links, OAuth redirect scheme, "Share to Trellis" (ACTION_SEND text), the "Add to Trellis"
 *             Quick Settings tile (TrellisCaptureTile.java) and launcher shortcuts New task / Voice capture / Inbox
 *             (res/xml/trellis_shortcuts.xml; androidCaptureXml below, exported for test/d-integrations.test.js),
 *             notification permissions, no backups (androidNoBackup: allowBackup false and data extraction rules that
 *             exclude all app data), launcher + notification icons, optional release signing
 *             from ANDROID_KEYSTORE_PATH / ANDROID_KEYSTORE_PASSWORD / ANDROID_KEY_ALIAS / ANDROID_KEY_PASSWORD.
 *    iOS:     URL schemes (trellis, com.trellis.app, optional Google reversed client id from
 *             TRELLIS_GOOGLE_IOS_SCHEME), app icon and splash.
 *    Link previews: the TrellisNet plugin (name resolution for js/platform/platform.js httpPublic) on both platforms, in
 *             the app's package / App target, registered in MainActivity / TrellisBridgeViewController.
 *    Offline speech (wave H): the TrellisSpeech plugin (on-device SpeechRecognizer / SFSpeechRecognizer for
 *             js/ai/stt-native.js), registered the same way; Android gets RECORD_AUDIO, iOS the speech recognition and
 *             microphone usage texts.
 *    Round 10 (wave D): the sources in mobile/native/ are copied in. Android: the calendar provider plugin (201) with its
 *             permissions, registered in MainActivity. iOS: the App Group and EventKit plugins (27, 246, 201) in the App
 *             target, registered by TrellisBridgeViewController (Main.storyboard points at it), the App Group entitlement and
 *             calendar usage text; the Share Extension (27) and App Intents (246) sources are copied to ios/App/ShareExtension
 *             and ios/App/TrellisIntents. Xcode targets cannot be created from a script: add the Swift files to their targets,
 *             create a Share Extension target from ios/App/ShareExtension (Info.plist there) and an App Intents extension (or add
 *             TrellisIntents.swift to the App target), and give App, extension and intents the App Group
 *             group.app.trellis.tasks. Shared/TrellisQueue.swift belongs to all three.
 *    Version: Android versionName / versionCode and iOS MARKETING_VERSION / CURRENT_PROJECT_VERSION from the root
 *             package.json (scripts/version.js androidVersion / appleVersion).
 * 4. `npx cap sync <platform>`.
 * Pass --no-sync to skip step 4 (used by tests). Required as a module (tests), it only exports its pure helpers.
 */
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const MOBILE = path.join(__dirname, "..");
const ROOT = path.join(MOBILE, "..");
const RES = path.join(MOBILE, "resources");
const NATIVE = path.join(MOBILE, "native"); // round 10: plugin and extension sources kept in git (android/ and ios/ are generated)
const args = process.argv.slice(2);
const noSync = args.includes("--no-sync");
const which = args.find(a => !a.startsWith("--")) || "all";
const platforms = which === "all" ? ["android", "ios"] : [which];
// OAuth redirect schemes: Google wants the package name / bundle id; com.trellis.app is kept as an alias.
const OAUTH_SCHEMES = [JSON.parse(fs.readFileSync(path.join(MOBILE, "capacitor.config.json"), "utf8")).appId, "com.trellis.app"];

const run = (cmd, a, opts = {}) => { console.log(`$ ${cmd} ${a.join(" ")}`); const r = spawnSync(cmd, a, Object.assign({ cwd: MOBILE, stdio: "inherit", shell: process.platform === "win32" }, opts)); if (r.status !== 0) throw new Error(`${cmd} ${a.join(" ")} failed (${r.status})`); };
const read = f => fs.readFileSync(f, "utf8");
const write = (f, s) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, s); };
/** s with re replaced by rep; throws when re matches nothing, so a patch whose anchor is gone from a newer generated
 *  template stops the script instead of being skipped silently (what: the patch, for the message). */
function sub(s, re, rep, what) {
  if (s.search(re) < 0) throw new Error(`setup-native: patch "${what}" did not apply: ${re} not found in the generated file (did the Capacitor template change? update mobile/scripts/setup-native.js)`);
  return s.replace(re, rep);
}
/** Apply insert once: skipped when marker is already there (idempotent), and an error when the insert did not add it. */
function once(s, marker, insert) {
  if (s.includes(marker)) return s;
  const out = insert(s);
  if (!out.includes(marker)) throw new Error(`setup-native: patch "${marker}" did not apply (did the Capacitor template change? update mobile/scripts/setup-native.js)`);
  return out;
}

function ensureWeb() {
  if (!fs.existsSync(path.join(ROOT, "dist", "web-mobile", "index.html"))) run(process.execPath, [path.join(ROOT, "scripts", "build-web.js"), "mobile"], { cwd: ROOT });
}

/* ---------------- Android ---------------- */
/** The Android capture entry points for appId: the Quick Settings tile <service>, the launcher-shortcuts <meta-data> for
 *  MainActivity, res/xml/trellis_shortcuts.xml and its labels. Each opens a trellis:// deep link that js/platform/platform.js
 *  handles (captureMode: ?sheet=1 opens the capture sheet, ?voice=1 starts voice capture). → {service, meta, shortcuts, strings} */
function androidCaptureXml(appId) {
  const sc = (id, data) => `    <shortcut android:shortcutId="${id}" android:enabled="true" android:icon="@drawable/ic_stat_trellis" android:shortcutShortLabel="@string/trellis_sc_${id}">
        <intent android:action="android.intent.action.VIEW" android:data="${data}" android:targetPackage="${appId}" android:targetClass="${appId}.MainActivity" />
    </shortcut>`;
  return {
    service: `        <!-- trellis:tile -->
        <service android:name=".TrellisCaptureTile" android:exported="true" android:label="@string/trellis_tile" android:icon="@drawable/ic_stat_trellis" android:permission="android.permission.BIND_QUICK_SETTINGS_TILE">
            <intent-filter><action android:name="android.service.quicksettings.action.QS_TILE" /></intent-filter>
        </service>`,
    meta: `            <!-- trellis:shortcuts -->
            <meta-data android:name="android.app.shortcuts" android:resource="@xml/trellis_shortcuts" />`,
    shortcuts: `<?xml version="1.0" encoding="utf-8"?>
<shortcuts xmlns:android="http://schemas.android.com/apk/res/android">
${[sc("new", "trellis://capture?sheet=1"), sc("voice", "trellis://capture?voice=1"), sc("inbox", "trellis://go?route=inbox")].join("\n")}
</shortcuts>
`,
    strings: `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <string name="trellis_tile">Add to Trellis</string>
    <string name="trellis_sc_new">New task</string>
    <string name="trellis_sc_voice">Voice capture</string>
    <string name="trellis_sc_inbox">Inbox</string>
</resources>
`,
  };
}
/* No backups: the app's WebView storage holds the task data, the vault (sync passphrase, API tokens) and the app lock,
 * so none of it goes to Google Drive backups or a device-to-device transfer. android:allowBackup="false" stops cloud
 * backup and, up to Android 11, adb backup; Android 12+ still copies app data in a device-to-device transfer unless
 * android:dataExtractionRules excludes it, so the rules below exclude every domain for both. */
const BACKUP_DOMAINS = ["root", "file", "database", "sharedpref", "external", "device_root", "device_file", "device_database", "device_sharedpref"];
const ANDROID_DATA_RULES = `<?xml version="1.0" encoding="utf-8"?>
<!-- trellis: no app data in cloud backups or device-to-device transfers (mobile/scripts/setup-native.js) -->
<data-extraction-rules>
${["cloud-backup", "device-transfer"].map(k => `    <${k}>\n${BACKUP_DOMAINS.map(d => `        <exclude domain="${d}" path="." />`).join("\n")}\n    </${k}>`).join("\n")}
</data-extraction-rules>
`;
/** The generated AndroidManifest.xml text with backups off on <application>: allowBackup false, fullBackupContent false
 *  (Android 6-11) and dataExtractionRules @xml/trellis_data_extraction (ANDROID_DATA_RULES, Android 12+). Idempotent. */
function androidNoBackup(m) {
  return sub(m, /<application\b[^>]*>/, tag => {
    let t = tag.replace(/\s+android:(allowBackup|fullBackupContent|dataExtractionRules)="[^"]*"/g, "");
    return t.replace(/^<application\b/, `<application\n        android:allowBackup="false"\n        android:fullBackupContent="false"\n        android:dataExtractionRules="@xml/trellis_data_extraction"`);
  }, "no backups (<application>)");
}
/* App version (scripts/version.js: the root package.json is the single source of truth). */
const V = require(path.join(ROOT, "scripts", "version.js"));
/** Set versionName / versionCode in the generated android/app/build.gradle text to version v (default: the root version). */
function gradleWithVersion(gradle, v = V.rootVersion()) {
  const { versionName, versionCode } = V.androidVersion(v);
  return sub(sub(gradle, /(\n\s*versionCode\s+)\d+/, `$1${versionCode}`, "versionCode"), /(\n\s*versionName\s+)"[^"]*"/, `$1"${versionName}"`, "versionName");
}
/** Set MARKETING_VERSION (numeric) and CURRENT_PROJECT_VERSION (build number) in the generated App.xcodeproj/project.pbxproj text. */
function pbxprojWithVersion(pbx, v = V.rootVersion()) {
  const { marketingVersion, buildNumber } = V.appleVersion(v);
  return sub(sub(pbx, /(MARKETING_VERSION = )[^;]+;/g, `$1${marketingVersion};`, "MARKETING_VERSION"), /(CURRENT_PROJECT_VERSION = )[^;]+;/g, `$1${buildNumber};`, "CURRENT_PROJECT_VERSION");
}
/** The generated AndroidManifest.xml text with every Trellis patch: permissions, deep links, OAuth schemes, Share to
 *  Trellis, the Quick Settings tile, launcher shortcuts and no backups. Idempotent; throws when an anchor is missing. */
function patchAndroidManifest(m, appId, oauthSchemes = OAUTH_SCHEMES) {
  m = once(m, "android.permission.POST_NOTIFICATIONS", s => sub(s, /(<manifest[^>]*>)/, `$1\n    <uses-permission android:name="android.permission.POST_NOTIFICATIONS" />\n    <uses-permission android:name="android.permission.SCHEDULE_EXACT_ALARM" />\n    <uses-permission android:name="android.permission.RECEIVE_BOOT_COMPLETED" />`, "notification permissions"));
  m = once(m, "android.permission.RECORD_AUDIO", s => sub(s, /(<manifest[^>]*>)/, `$1\n    <uses-permission android:name="android.permission.RECORD_AUDIO" />`, "RECORD_AUDIO")); // voice capture and the on-device recogniser (TrellisSpeechPlugin)
  m = once(m, "android.permission.WRITE_CALENDAR", s => sub(s, /(<manifest[^>]*>)/, `$1\n    <uses-permission android:name="android.permission.READ_CALENDAR" />\n    <uses-permission android:name="android.permission.WRITE_CALENDAR" />`, "calendar permissions"));
  m = once(m, "<!-- trellis:intents -->", s => sub(s, /(<activity[\s\S]*?android:name="\.MainActivity"[\s\S]*?>)/, `$1
            <!-- trellis:intents -->
            <intent-filter android:autoVerify="false">
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
                <data android:scheme="trellis" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.VIEW" />
                <category android:name="android.intent.category.DEFAULT" />
                <category android:name="android.intent.category.BROWSABLE" />
${oauthSchemes.map(s => `                <data android:scheme="${s}" />`).join("\n")}
            </intent-filter>
            <intent-filter android:label="Add to Trellis">
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>`, "MainActivity intent filters"));
  const cap = androidCaptureXml(appId); // Quick Settings tile and launcher shortcuts
  m = once(m, "<!-- trellis:shortcuts -->", s => sub(s, /(<!-- trellis:intents -->)/, `${cap.meta.trim()}\n            $1`, "launcher shortcuts"));
  m = once(m, "<!-- trellis:tile -->", s => sub(s, /(\s*<\/application>)/, `\n${cap.service}$1`, "Quick Settings tile"));
  return androidNoBackup(m);
}
/** The generated android/app/build.gradle text with optional release signing from environment variables (CI secrets)
 *  and the root version. Idempotent; throws when an anchor is missing. */
function patchGradle(g, v = V.rootVersion()) {
  g = once(g, "trellis:signing", s => sub(sub(s, /android\s*\{/, `android {
    // trellis:signing — used when ANDROID_KEYSTORE_PATH is set (see .github/workflows/release.yml)
    signingConfigs {
        release {
            if (System.getenv("ANDROID_KEYSTORE_PATH")) {
                storeFile file(System.getenv("ANDROID_KEYSTORE_PATH"))
                storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
                keyAlias System.getenv("ANDROID_KEY_ALIAS")
                keyPassword System.getenv("ANDROID_KEY_PASSWORD")
            }
        }
    }`, "release signing config"), /(buildTypes\s*\{\s*release\s*\{)/, `$1\n            if (System.getenv("ANDROID_KEYSTORE_PATH")) { signingConfig signingConfigs.release }`, "release signing in buildTypes"));
  return gradleWithVersion(g, v);
}
if (require.main !== module) { module.exports = { androidCaptureXml, androidNoBackup, ANDROID_DATA_RULES, gradleWithVersion, pbxprojWithVersion, patchAndroidManifest, patchGradle, sub, once }; return; }

function patchAndroid() {
  const A = path.join(MOBILE, "android", "app", "src", "main");
  const manifestFile = path.join(A, "AndroidManifest.xml");
  const m = patchAndroidManifest(read(manifestFile), readAppId());
  const cap = androidCaptureXml(readAppId());
  write(manifestFile, m);
  write(path.join(A, "res", "xml", "trellis_data_extraction.xml"), ANDROID_DATA_RULES);
  write(path.join(A, "res", "xml", "trellis_shortcuts.xml"), cap.shortcuts);
  write(path.join(A, "res", "values", "trellis_capture.xml"), cap.strings);

  // MainActivity: turn "Share to Trellis" (ACTION_SEND) into a trellis://share deep link that the
  // Capacitor App plugin delivers to platform.js (appUrlOpen / getLaunchUrl).
  const javaDir = path.join(A, "java", ...readAppId().split("."));
  write(path.join(javaDir, "MainActivity.java"), `package ${readAppId()};

import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        registerPlugin(TrellisCalendarPlugin.class); // round 10 (201): push tasks to a device calendar
        registerPlugin(TrellisNetPlugin.class); // link previews: resolve a name so the web app can refuse local-network addresses
        registerPlugin(TrellisSpeechPlugin.class); // offline speech: the on-device recogniser (js/ai/stt-native.js)
        setIntent(toDeepLink(getIntent()));
        super.onCreate(savedInstanceState);
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(toDeepLink(intent));
    }

    /** ACTION_SEND text/plain → ACTION_VIEW trellis://share?text=… (fills the capture sheet) */
    private static Intent toDeepLink(Intent intent) {
        if (intent == null || !Intent.ACTION_SEND.equals(intent.getAction())) return intent;
        String type = intent.getType();
        if (type == null || !type.startsWith("text/")) return intent;
        String subject = intent.getStringExtra(Intent.EXTRA_SUBJECT);
        String text = intent.getStringExtra(Intent.EXTRA_TEXT);
        StringBuilder sb = new StringBuilder();
        if (subject != null && !subject.trim().isEmpty() && (text == null || !text.contains(subject))) sb.append(subject.trim());
        if (text != null && !text.trim().isEmpty()) { if (sb.length() > 0) sb.append(' '); sb.append(text.trim()); }
        if (sb.length() == 0) return intent;
        Intent view = new Intent(Intent.ACTION_VIEW, Uri.parse("trellis://share?text=" + Uri.encode(sb.toString())));
        view.setFlags(intent.getFlags());
        return view;
    }
}
`);

  // Round 10 (201): the calendar provider plugin, in the app's package
  write(path.join(javaDir, "TrellisCalendarPlugin.java"), read(path.join(NATIVE, "android", "TrellisCalendarPlugin.java")).replace("package __APP_ID__;", `package ${readAppId()};`));
  // Link previews: name resolution for platform.js httpPublic (refuses a public name that points into the local network)
  write(path.join(javaDir, "TrellisNetPlugin.java"), read(path.join(NATIVE, "android", "TrellisNetPlugin.java")).replace("package __APP_ID__;", `package ${readAppId()};`));
  // Offline speech: the on-device recogniser for js/ai/stt-native.js
  write(path.join(javaDir, "TrellisSpeechPlugin.java"), read(path.join(NATIVE, "android", "TrellisSpeechPlugin.java")).replace("package __APP_ID__;", `package ${readAppId()};`));
  // The "Add to Trellis" Quick Settings tile (declared above)
  write(path.join(javaDir, "TrellisCaptureTile.java"), read(path.join(NATIVE, "android", "TrellisCaptureTile.java")).replace("package __APP_ID__;", `package ${readAppId()};`));

  // Icons: adaptive launcher icon (foreground + background colour), legacy PNGs, notification icon.
  const B = require(path.join(ROOT, "scripts", "build-web.js"));
  const R = path.join(A, "res");
  const dens = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
  for (const [d, k] of Object.entries(dens)) {
    write(path.join(R, `mipmap-${d}`, "ic_launcher.png"), B.renderMark(Math.round(48 * k)));
    write(path.join(R, `mipmap-${d}`, "ic_launcher_round.png"), B.renderMark(Math.round(48 * k), { radius: 0.5 }));
    write(path.join(R, `mipmap-${d}`, "ic_launcher_foreground.png"), B.renderMark(Math.round(108 * k), { tile: null, box: 1, lattice: 0.42 }));
    write(path.join(R, `drawable-${d}`, "ic_stat_trellis.png"), B.renderMark(Math.round(24 * k), { tile: null, box: 1, lattice: 0.8, stroke: 0.12 }));
  }
  write(path.join(R, "mipmap-anydpi-v26", "ic_launcher.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">\n    <background android:drawable="@color/ic_launcher_background"/>\n    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>\n</adaptive-icon>\n`);
  write(path.join(R, "mipmap-anydpi-v26", "ic_launcher_round.xml"), read(path.join(R, "mipmap-anydpi-v26", "ic_launcher.xml")));
  write(path.join(R, "values", "ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${B.TOKENS.accent}</color>\n</resources>\n`);
  for (const f of fs.readdirSync(R)) if (/^drawable(-land|-port)?(-[a-z]+dpi)?$/.test(f) && fs.existsSync(path.join(R, f, "splash.png"))) {
    const sz = 320;
    // Plain background colour: these drawables are stretched to the screen, so no logo here.
    write(path.join(R, f, "splash.png"), B.renderMark(Math.round(sz / 8), { canvas: B.TOKENS.bg, tile: null, lattice: 0 }));
  }

  // Optional release signing from environment variables (CI secrets), and the version.
  const gradleFile = path.join(MOBILE, "android", "app", "build.gradle");
  write(gradleFile, patchGradle(read(gradleFile)));
  console.log("patched android/");
}

/* ---------------- iOS ---------------- */
function patchIOS() {
  const appDir = path.join(MOBILE, "ios", "App", "App");
  const plistFile = path.join(appDir, "Info.plist");
  let p = read(plistFile);
  const schemes = ["trellis", ...OAUTH_SCHEMES].concat(process.env.TRELLIS_GOOGLE_IOS_SCHEME ? [process.env.TRELLIS_GOOGLE_IOS_SCHEME] : []);
  const block = `\t<key>CFBundleURLTypes</key>\n\t<array>\n\t\t<dict>\n\t\t\t<key>CFBundleURLName</key>\n\t\t\t<string>app.trellis.tasks</string>\n\t\t\t<key>CFBundleURLSchemes</key>\n\t\t\t<array>\n${schemes.map(s => `\t\t\t\t<string>${s}</string>`).join("\n")}\n\t\t\t</array>\n\t\t</dict>\n\t</array>\n`;
  p = p.replace(/\t?<key>CFBundleURLTypes<\/key>\s*<array>[\s\S]*?<\/array>\s*(?=\t?<key>|<\/dict>\s*<\/plist>)/, "");
  p = sub(p, /<dict>\n/, `<dict>\n${block}`, "CFBundleURLTypes");
  if (!p.includes("ITSAppUsesNonExemptEncryption")) p = sub(p, /<dict>\n/, "<dict>\n\t<key>ITSAppUsesNonExemptEncryption</key>\n\t<false/>\n", "ITSAppUsesNonExemptEncryption");
  write(plistFile, p);
  // Round 10 (201, 27, 246): calendar usage text, App Group entitlement, plugins and extension sources
  p = read(plistFile);
  for (const [k, v] of [["NSCalendarsUsageDescription", "Trellis adds your dated tasks to the calendar you choose, and removes the events it made."], ["NSCalendarsFullAccessUsageDescription", "Trellis adds your dated tasks to the calendar you choose, and removes the events it made."], ["NSCalendarsWriteOnlyAccessUsageDescription", "Trellis adds your dated tasks to the calendar you choose."],
    ["NSSpeechRecognitionUsageDescription", "Trellis turns your voice recordings into text on this iPhone or iPad; the audio is not sent anywhere."], ["NSMicrophoneUsageDescription", "Trellis records your voice when you capture tasks by speaking."]])
    if (!p.includes(k)) p = sub(p, /<dict>\n/, `<dict>\n\t<key>${k}</key>\n\t<string>${v}</string>\n`, k);
  write(plistFile, p);
  const ent = path.join(appDir, "App.entitlements");
  if (!fs.existsSync(ent) || !read(ent).includes("group.app.trellis.tasks")) write(ent, `<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n\t<key>com.apple.security.application-groups</key>\n\t<array>\n\t\t<string>group.app.trellis.tasks</string>\n\t</array>\n</dict>\n</plist>\n`);
  for (const f of ["TrellisAppGroupPlugin.swift", "TrellisCalendarPlugin.swift", "TrellisNetPlugin.swift", "TrellisSpeechPlugin.swift", "TrellisBridgeViewController.swift"]) write(path.join(appDir, f), read(path.join(NATIVE, "ios", "App", f)));
  write(path.join(appDir, "TrellisQueue.swift"), read(path.join(NATIVE, "ios", "Shared", "TrellisQueue.swift")));
  for (const [from, to] of [["ShareExtension/ShareViewController.swift", "ShareExtension/ShareViewController.swift"], ["ShareExtension/Info.plist", "ShareExtension/Info.plist"], ["Shared/TrellisQueue.swift", "ShareExtension/TrellisQueue.swift"], ["Intents/TrellisIntents.swift", "TrellisIntents/TrellisIntents.swift"]])
    write(path.join(MOBILE, "ios", "App", to), read(path.join(NATIVE, "ios", from)));
  const sb = path.join(appDir, "Base.lproj", "Main.storyboard");
  if (fs.existsSync(sb)) write(sb, once(read(sb), 'customClass="TrellisBridgeViewController"', s => sub(s, /customClass="CAPBridgeViewController" customModule="Capacitor"/, 'customClass="TrellisBridgeViewController" customModule="App" customModuleProvider="target"', "Main.storyboard bridge view controller")));
  console.log("iOS: add the copied Swift files and the Share Extension / App Intents targets in Xcode (see the header of scripts/setup-native.js)");
  const icon = path.join(appDir, "Assets.xcassets", "AppIcon.appiconset");
  if (fs.existsSync(icon)) for (const f of fs.readdirSync(icon)) if (f.endsWith(".png")) fs.copyFileSync(path.join(RES, "icon-only.png"), path.join(icon, f));
  const splash = path.join(appDir, "Assets.xcassets", "Splash.imageset");
  if (fs.existsSync(splash)) for (const f of fs.readdirSync(splash)) if (f.endsWith(".png")) fs.copyFileSync(path.join(RES, "splash.png"), path.join(splash, f));
  const pbx = path.join(MOBILE, "ios", "App", "App.xcodeproj", "project.pbxproj");
  if (fs.existsSync(pbx)) write(pbx, pbxprojWithVersion(read(pbx)));
  console.log("patched ios/");
}

function readAppId() { return JSON.parse(read(path.join(MOBILE, "capacitor.config.json"))).appId; }

ensureWeb();
for (const p of platforms) {
  // iOS keeps CocoaPods (Capacitor 8+ defaults to Swift Package Manager, which makes no App.xcworkspace for the release job)
  if (!fs.existsSync(path.join(MOBILE, p))) run("npx", ["cap", "add", p].concat(p === "ios" ? ["--packagemanager", "CocoaPods"] : []));
  if (p === "android") patchAndroid(); else patchIOS();
  if (!noSync) run("npx", ["cap", "sync", p]);
}
