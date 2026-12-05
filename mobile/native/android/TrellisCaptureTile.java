// Quick Settings tile "Add to Trellis" (Android 7+): a tap opens the app on the capture sheet through the deep link
// trellis://capture?sheet=1, which js/platform/platform.js handleDeepLink turns into openCapture() (captureMode "sheet").
// Declared in AndroidManifest.xml by mobile/scripts/setup-native.js (androidCaptureXml). Not built or run in CI here.
package __APP_ID__;

import android.app.PendingIntent;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.service.quicksettings.Tile;
import android.service.quicksettings.TileService;

public class TrellisCaptureTile extends TileService {
    @Override
    public void onStartListening() {
        Tile tile = getQsTile();
        if (tile == null) return;
        tile.setState(Tile.STATE_INACTIVE);
        tile.updateTile();
    }

    @Override
    public void onClick() {
        Intent open = new Intent(Intent.ACTION_VIEW, Uri.parse("trellis://capture?sheet=1"));
        open.setClassName(getPackageName(), getPackageName() + ".MainActivity");
        open.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        if (Build.VERSION.SDK_INT >= 34) {
            startActivityAndCollapse(PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT));
        } else {
            startActivityAndCollapse(open);
        }
    }
}
