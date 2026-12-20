package com.the151universe.health;

import android.app.Activity;
import android.net.Uri;
import android.webkit.ValueCallback;
import android.webkit.WebView;
import androidx.core.content.FileProvider;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebChromeClient;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;

/**
 * Le foto scelte arrivano alla pagina leggibili (misurato su un telefono vero).
 *
 * Il selettore di foto di Android 14+ dà alla pagina un indirizzo il cui «quanto è grande» non è
 * quello vero: il WebView prende la misura, poi legge, i conti non tornano e la lettura muore con
 * NotReadableError (su ogni foto, anche quelle della fotocamera). Qui, prima di dare la scelta alla
 * pagina, ogni file si copia nella cache dell'app (cartella `scelte`, svuotata a ogni scelta) e la
 * pagina riceve la copia dal FileProvider dell'app: misura e byte sono gli stessi. Una copia che non
 * riesce lascia passare l'indirizzo originale (la pagina dice allora che la foto non si legge).
 */
class FotoLeggibili extends BridgeWebChromeClient {
    private final Activity act;

    FotoLeggibili(Bridge bridge) {
        super(bridge);
        act = bridge.getActivity();
    }

    @Override
    public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
        return super.onShowFileChooser(view, uris -> {
            if (uris == null || uris.length == 0) { cb.onReceiveValue(uris); return; }
            new Thread(() -> {
                Uri[] out = new Uri[uris.length];
                File dir = new File(act.getCacheDir(), "scelte");
                File[] vecchie = dir.listFiles();
                if (vecchie != null) for (File f : vecchie) f.delete();
                dir.mkdirs();
                for (int i = 0; i < uris.length; i++) out[i] = copia(uris[i], new File(dir, "scelta-" + i + estensione(uris[i])));
                act.runOnUiThread(() -> cb.onReceiveValue(out));
            }).start();
        }, params);
    }

    private String estensione(Uri u) {
        String t = act.getContentResolver().getType(u);
        if ("image/png".equals(t)) return ".png";
        if ("image/webp".equals(t)) return ".webp";
        if ("image/heic".equals(t) || "image/heif".equals(t)) return ".heic";
        return ".jpg";
    }

    private Uri copia(Uri u, File f) {
        try (InputStream in = act.getContentResolver().openInputStream(u); OutputStream o = new FileOutputStream(f)) {
            if (in == null) return u;
            byte[] b = new byte[65536];
            int n;
            while ((n = in.read(b)) > 0) o.write(b, 0, n);
        } catch (Exception e) {
            f.delete();
            return u;
        }
        return FileProvider.getUriForFile(act, act.getPackageName() + ".fileprovider", f);
    }
}
