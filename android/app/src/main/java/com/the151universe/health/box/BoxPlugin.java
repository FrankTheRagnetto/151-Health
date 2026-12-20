package com.the151universe.health.box;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.the151universe.box.BoxFile;
import com.the151universe.health.zepp.Cassaforte;
import com.the151universe.health.zepp.Rete;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;
import org.json.JSONObject;

/**
 * La porta della pagina verso la Box (01/12/2026). La pagina non ha rete: chiede qui.
 *
 *   Capacitor.Plugins.Box.stato()                    → { consegnato, dev, dir }   (mai un segreto)
 *   Capacitor.Plugins.Box.consegna()                 → { dev, dir }   prende UNA volta dal PC (URL_CONSEGNA)
 *   Capacitor.Plugins.Box.leggi({ nome })            → { testo }      null = il file non c'è
 *   Capacitor.Plugins.Box.scrivi({ nome, testo })    → {}             gzip, poi temporaneo + rinomina
 *   Capacitor.Plugins.Box.elenco({ cartella })       → { voci: [{ nome, peso, quando }] }
 *   Capacitor.Plugins.Box.dimentica()
 *
 * Senza consegna nessun metodo va in rete (rifiuta SENZA_BOX). Dopo, solo verso l'host consegnato
 * (Rete.boxPuo). I nomi sono una lista chiusa (NOMI): la pagina non sceglie percorsi sulla Box.
 * La chiave dell'apparecchio e l'impronta della Box stanno nella cassaforte di Android (Cassaforte,
 * alias «health-box»). Nel registro nessun segreto, al massimo «consegnato».
 * I file sono in chiaro (gzip) sulla Box: decisione di progetto 01/12 («no locking necessary»).
 */
@CapacitorPlugin(name = "Box")
public class BoxPlugin extends Plugin {

    static final Pattern NOMI = Pattern.compile(
        "ricette\\.json\\.gz|diario/[a-z0-9-]{1,32}\\.json\\.gz|orologio/(indice\\.json|cose\\.json\\.gz|\\d{4}-\\d\\d\\.json\\.gz)");
    static final Pattern DEV = Pattern.compile("[a-z0-9-]{1,32}");
    private static final String K = "consegna";

    private Cassaforte cassa;
    private JSONObject cfg;      // la consegna, in memoria
    private BoxFile box;
    private final ExecutorService filo = Executors.newSingleThreadExecutor();

    @Override
    public void load() {
        cassa = new Cassaforte(getContext(), "health-box", "box-cassaforte");
        filo.execute(() -> {
            try { usa(cassa.leggi(K)); } catch (RuntimeException e) { cfg = null; }
        });
    }

    /** Mette in uso una consegna (testo JSON) già controllata; null = nessuna. */
    private void usa(String testo) {
        if (box != null) box.close();
        box = null; cfg = null;
        Rete.boxConsegnata(null);
        if (testo == null) return;
        try {
            JSONObject c = valida(testo);
            cfg = c;
            Rete.boxConsegnata(c.getString("host"));
        } catch (Exception e) {
            cfg = null;
        }
    }

    /** La consegna è buona o eccezione. */
    static JSONObject valida(String testo) throws Exception {
        JSONObject c = new JSONObject(testo);
        if (!"health".equals(c.optString("app"))) throw new IOException("not for Health");
        String host = c.getString("host");
        int port = c.getInt("port");
        if (host.isEmpty() || (port != 23 && port != 22)) throw new IOException("host");
        if (c.getString("user").isEmpty()) throw new IOException("user");
        if (!c.getString("key").contains("PRIVATE KEY")) throw new IOException("key");
        if (c.getString("known").trim().isEmpty()) throw new IOException("known");
        if (!DEV.matcher(c.getString("dev")).matches()) throw new IOException("dev");
        String dir = c.getString("dir");
        if (!dir.equals("prova") && !dir.equals("dati")) throw new IOException("dir");
        String base = c.optString("base", "");
        if (!base.isEmpty() && !BoxFile.sicuro(base.replaceAll("^/+|/+$", ""))) throw new IOException("base");
        return c;
    }

    private BoxFile box() throws IOException {
        if (cfg == null) throw new IOException("SENZA_BOX");
        String host = cfg.optString("host");
        int port = cfg.optInt("port");
        if (!Rete.boxPuo(host, port)) throw new IOException("SENZA_BOX");
        if (box == null) {
            String base = cfg.optString("base", "").replaceAll("^/+|/+$", "");
            String dove = (base.isEmpty() ? "" : base + "/") + "health/" + cfg.optString("dir");
            box = new BoxFile(host, port, port == 23 && Rete.boxPuo(host, 22) ? 22 : 0,
                cfg.optString("user"), cfg.optString("key"), cfg.optString("known"), dove);
        }
        return box;
    }

    private interface Lavoro { void fai() throws Exception; }

    private void lavora(PluginCall call, Lavoro l) {
        filo.execute(() -> {
            try { l.fai(); }
            catch (IOException e) {
                if ("SENZA_BOX".equals(e.getMessage())) call.reject("Health is not connected to the Box.", "SENZA_BOX");
                else call.reject("The Box is not answering.", "RETE");
            } catch (RuntimeException e) {
                call.reject("The phone's keystore is not answering.", "CASSAFORTE");
            } catch (Exception e) {
                call.reject("The Box is not answering.", "RETE");
            }
        });
    }

    @PluginMethod
    public void stato(PluginCall call) {
        lavora(call, () -> {
            JSObject o = new JSObject();
            o.put("consegnato", cfg != null);
            if (cfg != null) { o.put("dev", cfg.optString("dev")); o.put("dir", cfg.optString("dir")); }
            call.resolve(o);
        });
    }

    @PluginMethod
    public void consegna(PluginCall call) {
        lavora(call, () -> {
            if (!Rete.consegnaPuo(Rete.URL_CONSEGNA)) throw new IOException("url");
            String testo;
            HttpURLConnection h = (HttpURLConnection) new URL(Rete.URL_CONSEGNA).openConnection();
            try {
                h.setConnectTimeout(4000); h.setReadTimeout(6000);
                h.setInstanceFollowRedirects(false); h.setUseCaches(false);
                if (h.getResponseCode() != 200) { call.reject("Start the delivery on the PC first, with the cable in.", "CONSEGNA"); return; }
                try (InputStream in = h.getInputStream()) {
                    ByteArrayOutputStream b = new ByteArrayOutputStream();
                    byte[] buf = new byte[8192];
                    for (int n; (n = in.read(buf)) > 0; ) {
                        b.write(buf, 0, n);
                        if (b.size() > 64 * 1024) throw new IOException("too big");
                    }
                    testo = b.toString("UTF-8");
                }
            } catch (IOException e) {
                call.reject("Start the delivery on the PC first, with the cable in.", "CONSEGNA");
                return;
            } finally {
                h.disconnect();
            }
            JSONObject c;
            try { c = valida(testo); } catch (Exception e) { call.reject("The delivery from the PC is not for Health.", "CONSEGNA"); return; }
            cassa.scrivi(K, testo);
            usa(testo);
            android.util.Log.i("151Box", "consegnato");
            JSObject o = new JSObject();
            o.put("dev", c.getString("dev")); o.put("dir", c.getString("dir"));
            call.resolve(o);
        });
    }

    private static String nome(PluginCall call) throws IOException {
        String n = call.getString("nome");
        if (n == null || !NOMI.matcher(n).matches()) throw new IOException("name");
        return n;
    }

    @PluginMethod
    public void leggi(PluginCall call) {
        lavora(call, () -> {
            String n = nome(call);
            byte[] b = box().get(n);
            JSObject o = new JSObject();
            if (b == null) o.put("testo", JSONObject.NULL);
            else o.put("testo", new String(n.endsWith(".gz") ? BoxFile.ungz(b) : b, StandardCharsets.UTF_8));
            call.resolve(o);
        });
    }

    @PluginMethod
    public void scrivi(PluginCall call) {
        lavora(call, () -> {
            String n = nome(call), t = call.getString("testo");
            if (t == null) throw new IOException("text");
            byte[] b = t.getBytes(StandardCharsets.UTF_8);
            box().putAtomic(n, n.endsWith(".gz") ? BoxFile.gz(b) : b);
            call.resolve();
        });
    }

    @PluginMethod
    public void elenco(PluginCall call) {
        lavora(call, () -> {
            String c = call.getString("cartella");
            if (!"diario".equals(c) && !"orologio".equals(c)) throw new IOException("folder");
            JSArray a = new JSArray();
            for (BoxFile.Voce v : box().list(c)) {
                JSObject o = new JSObject();
                o.put("nome", v.nome); o.put("peso", v.peso); o.put("quando", v.quando);
                a.put(o);
            }
            JSObject o = new JSObject();
            o.put("voci", a);
            call.resolve(o);
        });
    }

    @PluginMethod
    public void dimentica(PluginCall call) {
        lavora(call, () -> {
            cassa.togli(K);
            usa(null);
            call.resolve();
        });
    }

    @Override
    protected void handleOnDestroy() {
        filo.execute(() -> { if (box != null) box.close(); });
        filo.shutdown();
    }
}
