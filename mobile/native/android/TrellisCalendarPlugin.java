package __APP_ID__;

/* Round 10 clean-room build (row 201): push tasks to an Android calendar through the calendar provider (not built or run in
 * CI here). JS: TrellisPlatform.cal (js/platform/platform.js capCal). js/platform/native-shell.js decides what to write; this plugin writes
 * only to the calendar id it is given and never changes or deletes an event that does not carry the task's marker
 * (Events.CUSTOM_APP_URI = "trellis:task/<id>", repeated at the end of the description). Calendar permission is asked only
 * when the person turns the switch on (requestAccess). scripts/setup-native.js copies this file into the Android project,
 * fills in the package and registers the plugin in MainActivity. */

import android.Manifest;
import android.content.ContentResolver;
import android.content.ContentUris;
import android.content.ContentValues;
import android.database.Cursor;
import android.net.Uri;
import android.provider.CalendarContract;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.TimeZone;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "TrellisCalendar", permissions = { @Permission(alias = "calendar", strings = { Manifest.permission.READ_CALENDAR, Manifest.permission.WRITE_CALENDAR }) })
public class TrellisCalendarPlugin extends Plugin {
    private static final Pattern MARKER = Pattern.compile("^trellis:task/[A-Za-z0-9_-]{1,80}$");

    @PluginMethod
    public void requestAccess(PluginCall call) {
        if (getPermissionState("calendar") == PermissionState.GRANTED) { JSObject r = new JSObject(); r.put("granted", true); call.resolve(r); return; }
        requestPermissionForAlias("calendar", call, "accessResult");
    }

    @PermissionCallback
    private void accessResult(PluginCall call) {
        JSObject r = new JSObject(); r.put("granted", getPermissionState("calendar") == PermissionState.GRANTED); call.resolve(r);
    }

    private boolean allowed(PluginCall call) {
        if (getPermissionState("calendar") != PermissionState.GRANTED) { call.reject("Calendar access is off for Trellis."); return false; }
        return true;
    }

    /** A calendar the person can write to (contributor access or more), visible; read-only and subscribed ones are left out. */
    private boolean writable(ContentResolver cr, long id) {
        try (Cursor c = cr.query(CalendarContract.Calendars.CONTENT_URI, new String[] { CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL },
                CalendarContract.Calendars._ID + "=?", new String[] { String.valueOf(id) }, null)) {
            return c != null && c.moveToFirst() && c.getInt(0) >= CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR;
        }
    }

    @PluginMethod
    public void targets(PluginCall call) {
        if (!allowed(call)) return;
        JSArray list = new JSArray();
        String[] cols = { CalendarContract.Calendars._ID, CalendarContract.Calendars.CALENDAR_DISPLAY_NAME, CalendarContract.Calendars.ACCOUNT_NAME, CalendarContract.Calendars.CALENDAR_ACCESS_LEVEL, CalendarContract.Calendars.VISIBLE };
        try (Cursor c = getContext().getContentResolver().query(CalendarContract.Calendars.CONTENT_URI, cols, null, null, null)) {
            while (c != null && c.moveToNext()) {
                if (c.getInt(3) < CalendarContract.Calendars.CAL_ACCESS_CONTRIBUTOR || c.getInt(4) == 0) continue;
                JSObject o = new JSObject(); o.put("id", String.valueOf(c.getLong(0))); o.put("title", c.getString(1)); o.put("account", c.getString(2)); o.put("writable", true);
                list.put(o);
            }
        }
        JSObject r = new JSObject(); r.put("calendars", list); call.resolve(r);
    }

    private Long byMarker(ContentResolver cr, long cal, String marker) {
        try (Cursor c = cr.query(CalendarContract.Events.CONTENT_URI, new String[] { CalendarContract.Events._ID },
                CalendarContract.Events.CALENDAR_ID + "=? AND " + CalendarContract.Events.CUSTOM_APP_URI + "=? AND " + CalendarContract.Events.DELETED + "=0",
                new String[] { String.valueOf(cal), marker }, null)) {
            return c != null && c.moveToFirst() ? c.getLong(0) : null;
        }
    }

    private boolean ours(ContentResolver cr, long eventId, String marker) {
        try (Cursor c = cr.query(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, eventId), new String[] { CalendarContract.Events.CUSTOM_APP_URI, CalendarContract.Events.DESCRIPTION }, null, null, null)) {
            if (c == null || !c.moveToFirst()) return false;
            String uri = c.getString(0), desc = c.getString(1);
            return marker.equals(uri) || (desc != null && desc.endsWith(marker));
        }
    }

    @PluginMethod
    public void find(PluginCall call) {
        if (!allowed(call)) return;
        String marker = call.getString("marker", "");
        JSObject r = new JSObject();
        try { Long id = MARKER.matcher(marker).matches() ? byMarker(getContext().getContentResolver(), Long.parseLong(call.getString("calendarId", "-1")), marker) : null; r.put("eventId", id == null ? null : String.valueOf(id)); }
        catch (NumberFormatException e) { r.put("eventId", null); }
        call.resolve(r);
    }

    private static long parse(String s, boolean allDay) throws java.text.ParseException {
        SimpleDateFormat f = new SimpleDateFormat(allDay ? "yyyy-MM-dd" : "yyyy-MM-dd'T'HH:mm", Locale.US);
        f.setTimeZone(allDay ? TimeZone.getTimeZone("UTC") : TimeZone.getDefault()); // all-day events are stored at UTC midnight
        Date d = f.parse(s); if (d == null) throw new java.text.ParseException(s, 0); return d.getTime();
    }

    @PluginMethod
    public void upsert(PluginCall call) {
        if (!allowed(call)) return;
        ContentResolver cr = getContext().getContentResolver();
        String marker = call.getString("marker", "");
        if (!MARKER.matcher(marker).matches()) { call.reject("bad marker"); return; }
        long cal;
        try { cal = Long.parseLong(call.getString("calendarId", "")); } catch (NumberFormatException e) { call.reject("That calendar can't be written to."); return; }
        if (!writable(cr, cal)) { call.reject("That calendar can't be written to."); return; }
        boolean allDay = Boolean.TRUE.equals(call.getBoolean("allDay", false));
        long start, end;
        try { start = parse(call.getString("start", ""), allDay); end = parse(call.getString("end", ""), allDay); } catch (java.text.ParseException e) { call.reject("bad dates"); return; }
        if (allDay) end = end + 86400000L; else if (end <= start) end = start + 60000L;
        String notes = call.getString("notes", ""); if (notes.length() > 8000) notes = notes.substring(0, 8000);
        String title = call.getString("title", ""); if (title.length() > 500) title = title.substring(0, 500);
        ContentValues v = new ContentValues();
        v.put(CalendarContract.Events.CALENDAR_ID, cal);
        v.put(CalendarContract.Events.TITLE, title);
        v.put(CalendarContract.Events.DESCRIPTION, notes.isEmpty() ? marker : notes + "\n\n" + marker);
        v.put(CalendarContract.Events.EVENT_LOCATION, call.getString("location", ""));
        v.put(CalendarContract.Events.DTSTART, start);
        v.put(CalendarContract.Events.DTEND, end);
        v.put(CalendarContract.Events.ALL_DAY, allDay ? 1 : 0);
        v.put(CalendarContract.Events.EVENT_TIMEZONE, allDay ? "UTC" : TimeZone.getDefault().getID());
        v.put(CalendarContract.Events.CUSTOM_APP_PACKAGE, getContext().getPackageName());
        v.put(CalendarContract.Events.CUSTOM_APP_URI, marker);
        Long id = null;
        String given = call.getString("eventId");
        try { if (given != null) id = Long.parseLong(given); } catch (NumberFormatException e) { id = null; }
        if (id != null && !ours(cr, id, marker)) id = null;
        if (id == null) id = byMarker(cr, cal, marker);
        try {
            if (id != null) cr.update(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), v, null, null);
            else { Uri u = cr.insert(CalendarContract.Events.CONTENT_URI, v); id = u == null ? null : ContentUris.parseId(u); }
        } catch (Exception e) { call.reject("Couldn't write to that calendar: " + e.getMessage()); return; }
        JSObject r = new JSObject(); r.put("eventId", id == null ? null : String.valueOf(id)); call.resolve(r);
    }

    @PluginMethod
    public void delete(PluginCall call) {
        if (!allowed(call)) return;
        ContentResolver cr = getContext().getContentResolver();
        String marker = call.getString("marker", "");
        JSObject r = new JSObject();
        try {
            long id = Long.parseLong(call.getString("eventId", ""));
            if (!MARKER.matcher(marker).matches() || !ours(cr, id, marker)) { r.put("deleted", false); call.resolve(r); return; } // not ours: never deleted
            r.put("deleted", cr.delete(ContentUris.withAppendedId(CalendarContract.Events.CONTENT_URI, id), null, null) > 0);
        } catch (NumberFormatException e) { r.put("deleted", false); }
        call.resolve(r);
    }
}
