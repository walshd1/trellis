# The Trellis settings file

`trellis-settings.json` holds your preferences: how Trellis looks and behaves, not what is in it. Keep it as a backup of your
setup, edit it by hand, or import it on another device or in the desktop or mobile app.

- **Export:** Settings → Data → Settings file → **Export settings**.
- **Import:** Settings → Data → Settings file → **Import settings**, choose the file, check the preview, then **Apply**.
  One **Undo** (the notice's button, or Ctrl+Z) puts every changed setting back.

It never contains tasks, projects, notes, areas, people, agendas, agenda templates, workspaces, logs or statistics, and
never a password, token, API key, sync or server address, app lock PIN, encryption key or recovery phrase. Those stay
where they are; use a backup (Settings → Data → Export backup) to move your data.

## Format

```json
{
  "app": "2.0.0",
  "device": {
    "accent": "blue",
    "theme": "dark",
    "undoToasts": true
  },
  "exportedAt": "2026-11-28T09:30:00.000Z",
  "format": "trellis-settings",
  "settings": {
    "clarifyMode": "guided",
    "density": "compact",
    "focusLimit": 5,
    "language": "auto",
    "pomo": {
      "brk": 5,
      "custom": { "brk": 10, "work": 45 },
      "enabled": true,
      "work": 25
    },
    "quickAddMode": "mindwtr",
    "weekStart": 1
  },
  "version": 1
}
```

| Field | Meaning |
|---|---|
| `format` | Always `"trellis-settings"`. Any other value: the file is refused. |
| `version` | The format version, an integer (now `1`). A file from a newer version is read; settings this version doesn't know are ignored and listed. |
| `exportedAt` | When the file was written (ISO 8601). Shown in the import preview. |
| `app` | The Trellis version that wrote it. Shown in the import preview. |
| `settings` | Preferences that follow you between devices (they also sync). |
| `device` | Look and layout choices of the device the file came from (theme, accent colour, list tint, sidebar items, …). Importing applies them to this device. |

Keys are sorted at every level and the file is indented with two spaces, so two exports compare line by line.

## Editing by hand

- Leave out any key you don't want to change: missing keys keep their current values.
- Each key accepts only the values the matching Settings control offers (for example `weekStart` is `0`, `1` or `6`,
  `focusLimit` is a whole number from 1 to 20, `theme` is `"system"`, `"light"` or `"dark"`). A value outside that is
  skipped and listed in the preview; the rest still applies.
- For a group such as `pomo` or `digests` you can give only the fields you want; the others keep their values.
- Unknown keys are ignored and listed, never stored.
- Your own presets (Settings → Choose how Trellis works → Presets) travel in `userPresets`; each one is checked as strictly as
  a preset file, and one that names an unknown key, a bad value or a secret is left out.
- Files over 1 MB, files that aren't JSON and JSON nested more than 16 levels are refused before anything is read.

## For developers

The list of keys and the shape each must have lives in `app/js/io/settings-file.js` (`SettingsFile.KEYS`,
`SettingsFile.DEVICE`). A module that adds a setting of its own registers it at load:

```js
SettingsFile.allow("myChoice", { type: "string", enum: ["a", "b", "c"] }, { label: () => L("my.choiceLabel") });
SettingsFile.allow("myPanelWide", { type: "boolean", def: false }, { device: true }); // a per-device lpGet key
```

The shape is a `SafeJSON.check` shape (app/CONTRACT.md "Safe JSON") and is also the import schema. `allow` returns `false`
for a name that looks like a secret. See app/CONTRACT.md "Settings file" and section 5.
