package __APP_ID__;

/* Link previews (NET-05 follow-up; not built or run in CI here): resolve a host name to its addresses so the web app can
 * refuse a public name that points into the local network before CapacitorHttp fetches it (CapacitorHttp has no such
 * check). JS: js/platform/platform.js httpPublic / addrsOk; every address must pass js/notes/app-link-previews.js hostOk.
 * Only resolves: no connection is made here. scripts/setup-native.js copies this file into the Android project, fills in
 * the package and registers the plugin in MainActivity. */

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.net.InetAddress;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

@CapacitorPlugin(name = "TrellisNet")
public class TrellisNetPlugin extends Plugin {
    /** A host name or a literal address; never empty (getAllByName("") would answer with loopback). */
    private static final Pattern HOST = Pattern.compile("^[A-Za-z0-9.:-]{1,253}$");
    private final ExecutorService pool = Executors.newFixedThreadPool(2);

    /** resolve({host}) → {addresses: ["93.184.216.34", "2606:2800::1", …]}; rejects when the name does not resolve. */
    @PluginMethod
    public void resolve(PluginCall call) {
        final String host = call.getString("host", "");
        if (host == null || !HOST.matcher(host).matches()) { call.reject("bad host"); return; }
        pool.execute(() -> {
            try {
                Set<String> seen = new LinkedHashSet<>();
                for (InetAddress a : InetAddress.getAllByName(host)) seen.add(a.getHostAddress());
                JSArray list = new JSArray();
                for (String s : seen) list.put(s);
                JSObject r = new JSObject(); r.put("addresses", list); call.resolve(r);
            } catch (Exception e) {
                call.reject("not found");
            }
        });
    }
}
