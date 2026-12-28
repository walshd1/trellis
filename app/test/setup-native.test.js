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
 *         plug-in class in mobile/native/ios/App is registered there and is in the App target
 *   SN-07 the iOS project file: the Share Extension is a target that the App target depends on and embeds, with its
 *         sources, bundle id, version and App Group entitlement; the App gets the entitlement too; a second run changes
 *         nothing; a project without an anchor is an error */
const assert = require("node:assert/strict");
const S = require("../../mobile/scripts/setup-native.js");

let n = 0;
/** A file of mobile/native/ios as text. @param {string} rel */
const fs7 = rel => require("node:fs").readFileSync(require("node:path").join(__dirname, "..", "..", "mobile", "native", "ios", rel), "utf8");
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

// the rest of the generated project file that the share extension patch touches (same cut-down shape as PBX above)
const PBX_FULL = PBX.replace("/* Begin PBXGroup section */", `/* Begin PBXGroup section */
\t\tAAAAAAAAAAAAAAAAAAAAAA10 = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA03 /* App */,
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA11 /* Products */,
\t\t\t);
\t\t};
\t\tAAAAAAAAAAAAAAAAAAAAAA11 /* Products */ = {
\t\t\tisa = PBXGroup;
\t\t\tchildren = (
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA12 /* App.app */,
\t\t\t);
\t\t};`) + `
/* Begin PBXNativeTarget section */
\t\tAAAAAAAAAAAAAAAAAAAAAA20 /* App */ = {
\t\t\tisa = PBXNativeTarget;
\t\t\tbuildPhases = (
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA04 /* Sources */,
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA21 /* Resources */,
\t\t\t);
\t\t\tdependencies = (
\t\t\t);
\t\t\tname = App;
\t\t};
/* End PBXNativeTarget section */

/* Begin PBXProject section */
\t\tAAAAAAAAAAAAAAAAAAAAAA30 /* Project object */ = {
\t\t\tisa = PBXProject;
\t\t\ttargets = (
\t\t\t\tAAAAAAAAAAAAAAAAAAAAAA20 /* App */,
\t\t\t);
\t\t};
/* End PBXProject section */

/* Begin XCBuildConfiguration section */
\t\tAAAAAAAAAAAAAAAAAAAAAA40 /* Debug */ = {
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tINFOPLIST_FILE = App/Info.plist;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 16.0;
\t\t\t\tMARKETING_VERSION = 1.0;
\t\t\t};
\t\t\tname = Debug;
\t\t};
\t\tAAAAAAAAAAAAAAAAAAAAAA41 /* Release */ = {
\t\t\tisa = XCBuildConfiguration;
\t\t\tbuildSettings = {
\t\t\t\tCURRENT_PROJECT_VERSION = 1;
\t\t\t\tINFOPLIST_FILE = App/Info.plist;
\t\t\t\tIPHONEOS_DEPLOYMENT_TARGET = 16.0;
\t\t\t\tMARKETING_VERSION = 1.0;
\t\t\t};
\t\t\tname = Release;
\t\t};
/* End XCBuildConfiguration section */
`;
t("SN-07 the iOS project file: the Share Extension target, embedded in the app, with the App Group on both", () => {
  const out = S.pbxprojWithShareExtension(PBX_FULL, "app.example.tasks");
  const obj = re => { const m = re.exec(out); assert.ok(m, `an object matching ${re}`); return m; };
  const target = obj(/([0-9A-F]{24}) \/\* ShareExtension \*\/ = \{isa = PBXNativeTarget;[^\n]*productType = "com\.apple\.product-type\.app-extension";/);
  assert.match(out, new RegExp(`targets = \\(\\n\\t+AAAAAAAAAAAAAAAAAAAAAA20 /\\* App \\*/,\\n\\t+${target[1]} /\\* ShareExtension \\*/,`), "the project lists the target");
  const dep = obj(new RegExp(`([0-9A-F]{24}) /\\* PBXTargetDependency \\*/ = \\{isa = PBXTargetDependency; target = ${target[1]} `));
  assert.match(out, new RegExp(`name = App;`), "the App target is still there");
  assert.match(out, new RegExp(`dependencies = \\(\\n\\t+${dep[1]} /\\* PBXTargetDependency \\*/,\\n\\t+\\);\\n\\t+name = App;`), "the App target depends on it");
  assert.match(out, new RegExp(`containerPortal = AAAAAAAAAAAAAAAAAAAAAA30 /\\* Project object \\*/; proxyType = 1; remoteGlobalIDString = ${target[1]};`), "the dependency's proxy names the project and the target");
  const embed = obj(/([0-9A-F]{24}) \/\* Embed Foundation Extensions \*\/ = \{isa = PBXCopyFilesBuildPhase;[^\n]*dstSubfolderSpec = 13; files = \([0-9A-F]{24} \/\* ShareExtension\.appex in Embed Foundation Extensions \*\/, \);/);
  assert.match(out, new RegExp(`AAAAAAAAAAAAAAAAAAAAAA21 /\\* Resources \\*/,\\n\\t+${embed[1]} /\\* Embed Foundation Extensions \\*/,`), "the App target embeds the extension (PlugIns)");
  for (const f of ["ShareViewController.swift", "TrellisQueue.swift"]) {
    const bf = obj(new RegExp(`([0-9A-F]{24}) /\\* ${f.replace(".", "\\.")} in Sources \\*/ = \\{isa = PBXBuildFile; fileRef = (7E11[0-9A-F]{20}) `));
    assert.match(out, new RegExp(`isa = PBXSourcesBuildPhase;[^\\n]*${bf[1]} /\\* ${f.replace(".", "\\.")} in Sources`), `${f}: compiled by the extension`);
    assert.match(out, new RegExp(`${bf[2]} /\\* ${f.replace(".", "\\.")} \\*/ = \\{isa = PBXFileReference; lastKnownFileType = sourcecode\\.swift; path = ${f.replace(".", "\\.")};`), `${f}: a file in the ShareExtension group`);
  }
  assert.match(out, /isa = PBXGroup; children = \([^)]*ShareViewController\.swift[^)]*Info\.plist[^)]*\); path = ShareExtension;/, "the group is the ShareExtension folder");
  const cfgs = out.match(/isa = XCBuildConfiguration; buildSettings = \{APPLICATION_EXTENSION_API_ONLY = YES;[^\n]*/g) || [];
  assert.equal(cfgs.length, 2, "Debug and Release settings for the extension");
  for (const c of cfgs) for (const want of ["CODE_SIGN_ENTITLEMENTS = ShareExtension/ShareExtension.entitlements;", "INFOPLIST_FILE = ShareExtension/Info.plist;", "GENERATE_INFOPLIST_FILE = YES;", "IPHONEOS_DEPLOYMENT_TARGET = 16.0;", "PRODUCT_BUNDLE_IDENTIFIER = app.example.tasks.share;", "SKIP_INSTALL = YES;", 'PRODUCT_NAME = "$(TARGET_NAME)";', '"$(inherited)", "@executable_path/Frameworks", "@executable_path/../../Frameworks"'])
    assert.ok(c.includes(want), `the extension's settings have ${want}`);
  assert.equal((out.match(/\n\t+CODE_SIGN_ENTITLEMENTS = App\/App\.entitlements;\n\t+INFOPLIST_FILE = App\/Info\.plist;/g) || []).length, 2, "the App target has its App Group entitlement in both configurations");
  assert.match(S.IOS_ENTITLEMENTS, /com\.apple\.security\.application-groups[\s\S]*group\.app\.trellis\.tasks/, "the entitlement file names the App Group");
  assert.match(fs7("Shared/TrellisQueue.swift"), /"group\.app\.trellis\.tasks"/, "the same group the queue opens");
  const versioned = S.pbxprojWithVersion(out, "2.0.0-beta.1");
  assert.equal((versioned.match(/MARKETING_VERSION = 2\.0\.0;/g) || []).length, 4, "the extension gets the app's version (an embedded extension must match)");
  assert.equal(S.pbxprojWithShareExtension(out, "app.example.tasks"), out, "a second run changes nothing");
  let depth = 0; for (const c of out) { if (c === "{" || c === "(") depth++; else if (c === "}" || c === ")") depth--; }
  assert.equal(depth, 0, "brackets balance");
  for (const gone of ["/* Project object */ = {", "AAAAAAAAAAAAAAAAAAAAAA20 /* App */,\n\t\t\t);\n\t\t};\n/* End PBXProject", "/* Products */,", "/* App.app */,", "/* Resources */,", "dependencies = (", "INFOPLIST_FILE = App/Info.plist;", "IPHONEOS_DEPLOYMENT_TARGET = 16.0;", "/* Begin PBXFileReference section */"])
    assert.throws(() => S.pbxprojWithShareExtension(PBX_FULL.split(gone).join(""), "app.example.tasks"), /setup-native/, `without "${gone.slice(0, 40)}" the script stops`);
});

console.log(`setup-native.test.js: ${n} checks passed`);
