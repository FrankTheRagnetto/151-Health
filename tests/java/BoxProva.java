import com.the151universe.box.BoxFile;
import com.the151universe.health.zepp.Rete;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.List;

/**
 * La Box di Health sul PC: BoxFile contro un sshd usa-e-getta e i muri di Rete.
 *
 *   java -cp <jsch>:<classi> BoxProva <porta sshd> <porta chiusa> <utente> <chiave> <known> <known sbagliato> <cartella>
 */
public class BoxProva {
    static int falliti = 0;
    static void check(boolean c, String m) {
        System.out.println((c ? "  ok  " : "  NO  ") + m);
        if (!c) falliti++;
    }
    static String leggi(String p) throws IOException { return new String(Files.readAllBytes(Paths.get(p)), StandardCharsets.UTF_8); }
    static byte[] b(String s) { return s.getBytes(StandardCharsets.UTF_8); }
    static String s(byte[] x) { return x == null ? null : new String(x, StandardCharsets.UTF_8); }

    public static void main(String[] a) throws Exception {
        int porta = Integer.parseInt(a[0]), chiusa = Integer.parseInt(a[1]);
        String user = a[2], chiave = leggi(a[3]), noti = leggi(a[4]), sbagliati = leggi(a[5]), dir = a[6];
        String base = dir + "/health/prova";

        // --- i muri della rete: prima della consegna nessuna Box
        Rete.boxConsegnata(null);
        check(!Rete.boxPuo("box.example", 23) && !Rete.boxPuo("127.0.0.1", 22), "senza consegna nessun host della Box è buono");
        Rete.boxConsegnata("u1-sub1.your-storagebox.de");
        check(Rete.boxPuo("u1-sub1.your-storagebox.de", 23) && Rete.boxPuo("U1-SUB1.your-storagebox.de", 22), "dopo la consegna: l'host consegnato, porta 23 e 22");
        check(!Rete.boxPuo("u2-sub1.your-storagebox.de", 23) && !Rete.boxPuo("evil.example", 23) && !Rete.boxPuo(null, 23),
            "un altro host no, nemmeno simile");
        check(!Rete.boxPuo("u1-sub1.your-storagebox.de", 443) && !Rete.boxPuo("u1-sub1.your-storagebox.de", 2222), "un'altra porta no");
        check(!Rete.cloudPuo("https://u1-sub1.your-storagebox.de/"), "la Box non apre la porta di Zepp (cloudPuo resta ai tre indirizzi)");
        Rete.boxConsegnata(null);
        check(!Rete.boxPuo("u1-sub1.your-storagebox.de", 23), "«Disconnect»: l'host torna non buono");
        check(Rete.consegnaPuo("http://127.0.0.1:47151/health-setup") && !Rete.consegnaPuo("http://127.0.0.1:47151/storage-setup")
            && !Rete.consegnaPuo("http://10.0.2.2:47151/health-setup") && !Rete.consegnaPuo("http://127.0.0.1:47151/health-setup?x"),
            "la consegna solo da http://127.0.0.1:47151/health-setup");

        // --- percorsi: mai fuori dalla base
        check(BoxFile.sicuro("diario/a52s.json.gz") && !BoxFile.sicuro("../x") && !BoxFile.sicuro("/etc/passwd")
            && !BoxFile.sicuro("a//b") && !BoxFile.sicuro("a/./b") && !BoxFile.sicuro("a\nb") && !BoxFile.sicuro(""),
            "BoxFile.sicuro: niente «..», «/» in testa, vuoti, a capo");

        // --- gzip
        byte[] testo = b("{\"v\":1,\"store\":{\"health.v1\":{\"t\":1,\"v\":null}}} àè");
        check(new String(BoxFile.ungz(BoxFile.gz(testo)), StandardCharsets.UTF_8).equals(s(testo)), "gzip: andata e ritorno identici");

        // --- contro l'sshd finto
        try (BoxFile f = new BoxFile("127.0.0.1", porta, 0, user, chiave, noti, base)) {
            check(f.get("diario/nessuno.json.gz") == null, "un file che non c'è → null (nessuna cartella ancora)");
            check(f.list("diario").isEmpty(), "elenco di una cartella che non c'è → vuoto");
            f.putAtomic("diario/a52s.json.gz", b("uno"));
            check("uno".equals(s(f.get("diario/a52s.json.gz"))), "putAtomic crea le cartelle e scrive; get rilegge uguale");
            f.putAtomic("diario/a52s.json.gz", b("due, più lungo"));
            check("due, più lungo".equals(s(f.get("diario/a52s.json.gz"))), "putAtomic sopra un file che c'è lo rimpiazza");
            List<BoxFile.Voce> l = f.list("diario");
            check(l.size() == 1 && l.get(0).nome.equals("a52s.json.gz") && l.get(0).peso == b("due, più lungo").length && l.get(0).quando > 0,
                "elenco: un file, nome, peso, data; nessun temporaneo rimasto");
            String[] resti = new java.io.File(base + "/diario").list();
            check(resti != null && resti.length == 1, "sul disco della Box finta nessun .tmp- lasciato indietro");
            f.putAtomic("orologio/2026-11.json.gz", BoxFile.gz(b("{\"v\":1}")));
            check("{\"v\":1}".equals(s(BoxFile.ungz(f.get("orologio/2026-11.json.gz")))), "un .json.gz scritto e riletto");
            f.rename("orologio/2026-11.json.gz", "orologio/2026-10.json.gz");
            check(f.get("orologio/2026-11.json.gz") == null && f.get("orologio/2026-10.json.gz") != null, "rename");
            f.remove("orologio/2026-10.json.gz");
            f.remove("orologio/2026-10.json.gz");
            check(f.get("orologio/2026-10.json.gz") == null, "remove (anche due volte: il secondo non è un errore)");
            boolean fuori = false;
            try { f.get("../segreto"); } catch (IOException e) { fuori = true; }
            check(fuori, "get(\"../segreto\") rifiutato prima di andare in rete");
            check(f.portaBuona() == porta, "la porta che ha risposto si ricorda");
        }
        try (BoxFile f = new BoxFile("127.0.0.1", chiusa, porta, user, chiave, noti, base)) {
            check("due, più lungo".equals(s(f.get("diario/a52s.json.gz"))) && f.portaBuona() == porta,
                "porta principale chiusa → la riserva risponde (come 23 → 22 in 4G)");
        }
        boolean rifiutata = false;
        try (BoxFile f = new BoxFile("127.0.0.1", porta, 0, user, chiave, sbagliati, base)) { f.get("diario/a52s.json.gz"); }
        catch (IOException e) { rifiutata = true; }
        check(rifiutata, "un server con un'altra impronta è rifiutato (non è la Box consegnata)");
        rifiutata = false;
        try (BoxFile f = new BoxFile("127.0.0.1", chiusa, 0, user, chiave, noti, base)) { f.get("diario/a52s.json.gz"); }
        catch (IOException e) { rifiutata = true; }
        check(rifiutata, "Box giù, nessuna riserva → errore (chi chiama resta «sporco» e riprova)");

        System.out.println(falliti == 0 ? "TUTTO VERDE" : falliti + " FALLITI");
        System.exit(falliti == 0 ? 0 : 1);
    }
}
