# DESIGN — The 151 Health

Aspetto **«Notte blu»**.
Lo stile vive in un posto solo: `www/style.css` (variabili in `:root`).

- Fondo blu-nero `#0d1013`, schede `#151a20`, tasti `#1d242c`, bordi `#2a333d`,
  testo `#e9eef3` / `#8fa0b0`. Accento blu `#1b8bf9`.
- Ogni zona ha il suo colore, uguale nel calendario e nella barra in fondo:
  sport `#1b8bf9`,
  sonno `#8b7cf6`, sostanze `#2bc4b4`, peso `#f39a4a`, cibo `#a3d65c`. Nel calendario il sonno
  è una lineetta alta quanto il punteggio, le altre zone un puntino.
- Verdetto: verde `#35c46a` meglio, rosso `#e06060` peggio, oro `#f0b429`
  record. Sta sul NUMERO e sulla spunta, mai su uno sfondo grigio.
- Caratteri: Barlow Condensed (titoli, etichette, tasti, maiuscolo spaziato),
  Barlow (testo e numeri). Niente cifre a segmenti: la 1.1.0 grigia «orologio
  da palestra» è stata bocciata («tutta grigia e deprimente», 06/10).
- Bersagli da pollice: almeno 44 px (i «−/+» e la spunta 48-56 px). Niente emoji.
- Il giorno aperto: quattro riquadri 2 × 2, sempre gli stessi — Sonno ·
  Allenamento / Peso · Sostanze. Un riquadro con più cose apre
  la finestrella dal basso; Sostanze apre la sua finestrella con «Conferma».
  Sotto i quattro, non come quinto: «How you feel», Energy · Mood · Mind, tre
  scelte a riga, un tocco, a icone:
  batteria, faccina, meteo della mente; rosso il lato basso, giallo il mezzo,
  verde l'alto. In fondo alla stessa scheda la riga Meals con «+ Meal».
- Sul telefono (sotto 900 px) l'oggi intero sta sopra la barra in fondo senza
  scorrere: caselle del mese alte 44, riquadri bassi (nome
  e valore su una riga). Misurato su telefoni da 384 × 853 e 384 × 832 px di pagina.
- Barra in fondo: Giorni · Sport · Food · Sonno · Impostazioni; dentro Sport, in alto,
  Train (palestra + My workouts) · History (sedute + record).
  Durante l'allenamento spariscono tutte e due.
- Sul PC (da 900 px): le zone in colonna a sinistra, Giorni e Train in due
  colonne (anche Sonno), ogni pagina larga uguale (1120); finestra a schermo pieno.
