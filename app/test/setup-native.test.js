"use strict";
/* node app/test/setup-native.test.js — mobile/scripts/setup-native.js patches the generated Capacitor projects (ids SN-xx).
 *   SN-01 the Android manifest of a fresh `npx cap add android` gets every patch (permissions, deep links, OAuth schemes,
 *         Share to Trellis, tile, shortcuts, no backups), and a second run changes nothing
 *   SN-02 a manifest whose anchors are gone (a changed template) stops the script with an error naming the patch, for
 *         every anchor; the backups-off patch included. No patch is skipped silently.
 *   SN-03 build.gradle: release signing and the version are patched; a missing anchor is an error
 *   SN-04 the iOS project file: a missing MARKETING_VERSION / CURRENT_PROJECT_VERSION is an error
 *   SN-05 the iOS project file: every Swift source the app brings is in the App target (file reference, group, build
 *         file, Sources phase), a second run changes nothing, and a project without the anchors is an error
 *   SN-06 the template's CapacitorView.swift makes TrellisBridgeViewController, which registers the app's plug-ins; every
 *         plug-in class in mobile/native/ios/App is registered there and is in the App target */
const assert = require("node:assert/strict");
const S = require("../../mobile/scripts/setup-native.js");

let n = 0;
const t = (name, fn) => { try { fn(); n++; } catch (e) { console.error(`FAIL ${name}`); throw e; } };

// what `npx cap add android` generates (Capacitor 7 / 8), trimmed to the parts the patches touch
const MANIFEST = `<?xml version="1.0" encoding="utf-8"?>
<manifest xmlns:android="http://schemas.android.com/apk/res/android">

    <application
        android:allowBackup="true"
        android:icon="@mipmap/ic_launcher"
        android:label="@string/app_name"
        android:theme="@style/AppTheme">

        <activity
            android:configChanges="orientation|keyboardHidden|keyboard|screenSize|locale|smallestScreenSize|screenLayout|uiMode"
            android:name=".MainActivity"
            android:launchMode="singleTask"
            android:exported="true">

            <intent-filter>
                <action android:name="android.intent.action.MAIN" />
                <category android:name="android.intent.category.LAUNCHER" />
            </intent-filter>

        </activity>
    </application>

    <uses-permission android:name="android.permission.INTERNET" />
</manifest>
`;
const GRADLE = `apply plugin: 'com.android.application'

android {
    namespace "app.trellis.tasks"
    defaultConfig {
        applicationId "app.trellis.tasks"
        versionCode 1
        versionName "1.0"
    }
    buildTypes {
        release {
            minifyEnabled false
        }
    }
}
`;
const APP = "app.trellis.tasks";

t("SN-01 a fresh Android manifest gets every patch; a second run changes nothing", () => {
  const m = S.patchAndroidManifest(MANIFEST, APP);
  for (const s of ["android.permission.POST_NOTIFICATIONS", "android.permission.RECORD_AUDIO", "android.permission.WRITE_CALENDAR",
    "<!-- trellis:intents -->", '<data android:scheme="trellis" />', `<data android:scheme="${APP}" />`, "android.intent.action.SEND",
    "<!-- trellis:shortcuts -->", "<!-- trellis:tile -->", 'android:allowBackup="false"', 'android:dataExtractionRules="@xml/trellis_data_extraction"'])
    assert.ok(m.includes(s), s);
  assert.doesNotMatch(m, /allowBackup="true"/);
  assert.equal(S.patchAndroidManifest(m, APP), m, "idempotent");
});

t("SN-02 a manifest without an anchor stops the script, for every patch (backups off included)", () => {
  const broken = [
    ["no <manifest> tag", MANIFEST.replace(/<manifest[^>]*>/, "<root>"), /notification permissions/],
    ["no MainActivity", MANIFEST.replace('android:name=".MainActivity"', 'android:name=".Other"'), /MainActivity intent filters/],
    ["no </application>", MANIFEST.replace("</application>", "</app>"), /Quick Settings tile/],
  ];
  for (const [what, src, re] of broken) assert.throws(() => S.patchAndroidManifest(src, APP), re, what);
  // the backups-off patch on its own: a manifest whose <application> tag it cannot find is an error, not a manifest that keeps backups on
  assert.throws(() => S.androidNoBackup(MANIFEST.replace(/<application\b/, "<app")), /no backups/);
  // a later anchor (the launcher shortcuts go next to the intent filters' marker) missing after the earlier patch ran
  assert.throws(() => S.once("x", "<!-- trellis:shortcuts -->", s => s), /did not apply/);
  assert.throws(() => S.sub("abc", /z/, "y", "demo"), /patch "demo" did not apply/);
});

t("SN-03 build.gradle: signing and the version; a missing anchor is an error", () => {
  const g = S.patchGradle(GRADLE, "2.0.0-beta.1");
  assert.match(g, /trellis:signing/); assert.match(g, /signingConfig signingConfigs\.release/);
  assert.doesNotMatch(g, /versionCode 1\n/); assert.doesNotMatch(g, /versionName "1\.0"/);
  assert.equal(S.patchGradle(g, "2.0.0-beta.1"), g, "idempotent");
  assert.throws(() => S.patchGradle(GRADLE.replace(/buildTypes \{\s*release \{/, "buildTypes {\n        debug {"), "2.0.0-beta.1"), /release signing in buildTypes/);
  assert.throws(() => S.patchGradle(GRADLE.replace(/versionCode 1/, ""), "2.0.0-beta.1"), /versionCode/);
});

t("SN-04 the iOS project file: a missing version setting is an error", () => {
  assert.match(S.pbxprojWithVersion("\tMARKETING_VERSION = 1.0;\n\tCURRENT_PROJECT_VERSION = 1;\n", "2.0.0-beta.1"), /MARKETING_VERSION = 2\.0\.0;/);
  assert.throws(() => S.pbxprojWithVersion("\tCURRENT_PROJECT_VERSION = 1;\n", "2.0.0-beta.1"), /MARKETING_VERSION/);
});

// the shape of the project file `npx cap add ios` generates (Capacitor 9), cut down to the sections the patch touches
const PBX = `/* Begin PBXBuildFile section */
\t\tAAAAAAAAAAAAAAAAAAAAAA01 /* AppDelegate.swift in Sources */ = {isa = PBXBuildFile; fileRef = AAAAAAAAAAAAAAAAAAAAAA02 /* AppDelegate.swift */; };
/* End PBXBuildFile section */

/* Begin PBXFileReference section */
\t\tAAAAAAAAAAAAAAAAAAAAAA02 /* AppDelegate.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = AppDelegate.swift; sourceTree = "<group>"; };
/* End PBXFileReference section */

/* Begin PBXGroup section */
\t\tAAAAAAAAAAAAAAAAAAAAAA03 /* App */ = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA02 /* AppDelegate.swift */,
\t\t\t);
\t\t\tpath = App;
\t\t};
/* End PBXGroup section */

/* Begin PBXSourcesBuildPhase section */
\t\tAAAAAAAAAAAAAAAAAAAAAA04 /* Sources */ = {
\t\t\tisa = PBXSourcesBuildPhase;
\t\t\tfiles = (
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA01 /* AppDelegate.swift in Sources */,
\t\t\t);
\t\t};
/* End PBXSourcesBuildPhase section */
`;
t("SN-05 the iOS project file: the app's Swift sources are in the App target; idempotent; missing anchors are errors", () => {
  const out = S.pbxprojWithSources(PBX);
  const section = name => out.split(`/* Begin ${name} section */`)[1].split(`/* End ${name} section */`)[0];
  for (const f of S.IOS_APP_SOURCES) {
    const ref = new RegExp(`([0-9A-F]{24}) /\\* ${f.name.replace(".", "\\.")} \\*/ = \\{isa = PBXFileReference; lastKnownFileType = sourcecode\\.swift; [^}]*path = ${f.path.replace(/[.\/]/g, "\\$&")}; sourceTree`).exec(section("PBXFileReference"));
    assert.ok(ref, `${f.name}: a file reference with its path`);
    assert.ok(section("PBXGroup").includes(`${ref[1]} /* ${f.name} */,`), `${f.name}: in the App group`);
    const build = new RegExp(`([0-9A-F]{24}) /\\* ${f.name.replace(".", "\\.")} in Sources \\*/ = \\{isa = PBXBuildFile; fileRef = ${ref[1]} `).exec(section("PBXBuildFile"));
    assert.ok(build, `${f.name}: a build file that names the reference`);
    assert.ok(section("PBXSourcesBuildPhase").includes(`${build[1]} /* ${f.name} in Sources */,`), `${f.name}: in the Sources phase`);
  }
  assert.equal(new Set(out.match(/\b7E11[0-9A-F]{20}\b/g)).size, 2 * S.IOS_APP_SOURCES.length, "two ids for each file, none shared");
  assert.equal(S.pbxprojWithSources(out), out, "a second run changes nothing");
  for (const gone of ["/* End PBXBuildFile section */", "/* End PBXFileReference section */", "AAAAAAAAAAAAAAAAAAAAAA02 /* AppDelegate.swift */,", "AAAAAAAAAAAAAAAAAAAAAA01 /* AppDelegate.swift in Sources */,"])
    assert.throws(() => S.pbxprojWithSources(PBX.replace(gone, "")), /setup-native|not found|anchor/i, `without "${gone}" the script stops`);
});

t("SN-06 CapacitorView.swift makes the bridge that registers the plug-ins; each plug-in is registered and compiled", () => {
  const VIEW = "public struct CapacitorView: UIViewControllerRepresentable {\n    public func makeUIViewController(context: Context) -> CAPBridgeViewController {\n        CAPBridgeViewController()\n    }\n}\n";
  const out = S.capacitorViewWithBridge(VIEW);
  assert.match(out, /-> CAPBridgeViewController \{\n\s+TrellisBridgeViewController\(\)/, "the return type stays; the instance is the app's subclass");
  assert.equal(S.capacitorViewWithBridge(out), out, "a second run changes nothing");
  assert.throws(() => S.capacitorViewWithBridge("struct Other {}"), /CapacitorView/, "a template without the call is an error");
  const fs = require("node:fs"), path = require("node:path"), dir = path.join(__dirname, "..", "..", "mobile", "native", "ios", "App");
  const bridge = fs.readFileSync(path.join(dir, "TrellisBridgeViewController.swift"), "utf8"), inTarget = S.IOS_APP_SOURCES.map(f => f.name);
  for (const f of fs.readdirSync(dir).filter(x => x.endsWith(".swift"))) {
    assert.ok(inTarget.includes(f), `${f} is in the App target`);
    if (/Plugin\.swift$/.test(f)) assert.ok(bridge.includes(`registerPluginInstance(${f.replace(".swift", "")}())`), `${f}: registered by the bridge view controller`);
  }
  for (const f of ["TrellisQueue.swift", "TrellisIntents.swift"]) assert.ok(inTarget.includes(f), `${f} is in the App target`);
});

console.log(`setup-native.test.js: ${n} checks passed`);
