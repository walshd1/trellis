"use strict";
/* node app/test/setup-native.test.js — mobile/scripts/setup-native.js patches the generated Capacitor projects (ids SN-xx).
 *   SN-01 the Android manifest of a fresh `npx cap add android` gets every patch (permissions, deep links, OAuth schemes,
 *         Share to Trellis, tile, shortcuts, no backups), and a second run changes nothing
 *   SN-02 a manifest whose anchors are gone (a changed template) stops the script with an error naming the patch, for
 *         every anchor; the backups-off patch included. No patch is skipped silently.
 *   SN-03 build.gradle: release signing and the version are patched; a missing anchor is an error
 *   SN-04 the iOS project file: a missing MARKETING_VERSION / CURRENT_PROJECT_VERSION is an error */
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

console.log(`setup-native.test.js: ${n} checks passed`);
