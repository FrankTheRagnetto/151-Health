/* ===========================================================================
 * sport-icone.js — un disegnino per ogni tipo di allenamento.
 *
 * La casa del set: il calendario e sport.js leggono questi disegni.
 *
 *   Health.SPORT_KIND  { "<tipo Zepp>": "<famiglia>" }   (nomi: sport-tipi.js)
 *   Health.SPORT_ICON  { "<famiglia>": "<dentro di un svg 24×24>" }
 *
 * Il tratto lo dà il CSS (`svg.ic`: stroke currentColor, punte tonde);
 * `class="f"` = pieno (la testa). Tipo sconosciuto → «other». «Driving» (132)
 * non è un allenamento (orologio.js NON_SPORT): nessuna famiglia.
 * Fra i due segni «json» di FAMIGLIE e di ICON solo JSON stretto: lo legge anche il generatore.
 * ========================================================================= */
(function () {
'use strict';
var H = window.Health;

/* famiglia → tipi Zepp che la usano (la mappa al contrario si fa sotto) */
var FAMIGLIE = /*json*/{
  "gym":        [-1, 16, 24, 52, 50, 59, 111, 134, 149, 150, 12, 54, 57, 58, 144, 219],
  "hiit":       [49, 130, 51, 109, 167, 214, 218, 222, 226, 228],
  "run":        [1, 7, 110, 129, 192, 203, 2001],
  "walk":       [6, 108, 131, 215],
  "hike":       [22, 178, 224, 225, 13, 70, 184, 194],
  "treadmill":  [8, 40],
  "bike":       [9, 47, 48, 206, 207, 208, 209, 210, 211, 212],
  "indoorbike": [10, 143],
  "swim":       [14, 15, 154, 155, 156, 157, 196, 197, 221],
  "paddle":     [68, 23, 62, 65, 66, 106, 124, 133, 138, 139, 140, 141, 172, 200, 201, 202],
  "snow":       [11, 41, 42, 43, 44, 45, 46, 105, 125, 126, 127, 128, 136, 195, 217],
  "stretch":    [53, 55],
  "yoga":       [60, 61, 100],
  "dance":      [71, 72, 73, 74, 75, 76, 77, 112, 113, 115, 146, 159, 165, 166, 168, 185, 186, 187],
  "jumprope":   [21, 135, 183],
  "boxing":     [95, 96, 97, 98, 99, 101, 102, 103, 104, 114, 147, 148],
  "ball":       [17, 18, 78, 79, 80, 81, 82, 83, 84, 85, 86, 87, 88, 89, 90, 91, 92, 116, 120, 121, 122, 142, 145, 151,
                 152, 153, 158, 160, 161, 162, 164, 169, 170, 171, 188, 191, 199, 204, 205, 216, 227],
  "esports":    [189, 163, 173, 174, 175, 176, 177]
}/*json*/;

var ICON = /*json*/{
  "gym":        "<path d=\"M6.5 6.5v11M3.5 9v6M17.5 6.5v11M20.5 9v6M6.5 12h11\"/>",
  "run":        "<circle class=\"f\" cx=\"15\" cy=\"4.2\" r=\"2.2\"/><path d=\"M8.5 9.2l3.5-1.8 3.2 2.2 1.6 3 3 1M12 7.4l-1.8 5.6 3.6 3-1 5.2M10.2 13l-3 4H3.6\"/>",
  "walk":       "<circle class=\"f\" cx=\"13\" cy=\"4.2\" r=\"2.2\"/><path d=\"M11.5 8l-1.5 6 3 3 1 4.5M10 14l-2 7M11.5 8l3.5 3.5 3 1M11.5 8L8 10.5V14\"/>",
  "bike":       "<circle cx=\"5.5\" cy=\"16.5\" r=\"3.8\"/><circle cx=\"18.5\" cy=\"16.5\" r=\"3.8\"/><path d=\"M5.5 16.5l4-7.5h6M12 9l-2.5 7.5M15.5 9l3 7.5M14 6h3\"/>",
  "swim":       "<circle class=\"f\" cx=\"17\" cy=\"6.5\" r=\"2.2\"/><path d=\"M2.5 18c2 0 2-1.3 4-1.3s2 1.3 4 1.3 2-1.3 4-1.3 2 1.3 4 1.3 2-1.3 3-1.3M5 13.5l4.5-4 3.5 3 3-2\"/>",
  "stretch":    "<circle class=\"f\" cx=\"12\" cy=\"4.2\" r=\"2.2\"/><path d=\"M12 7.5v7M12 14.5l-4.5 6.5M12 14.5l4.5 6.5M12 9.5L6.5 4.5M12 9.5l5.5-5\"/>",
  "other":      "<path d=\"M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z\"/>",
  "hiit":       "<path d=\"M13.5 2.5L5.5 13.5h6l-1 8 8-11h-6z\"/>",
  "hike":       "<path d=\"M2.5 20.5h19M2.5 20.5l6.5-12 4 7M11.5 12.8l3-4.3 7 12M7 11.3l2 1.7 2-1.7\"/>",
  "treadmill":  "<circle class=\"f\" cx=\"10\" cy=\"3.8\" r=\"2\"/><path d=\"M9 7l-1.2 5 2.7 2.3M7.8 12l-2.3 3.3M9 7l3 2.5 2.5-.5M9 7L6 9.2M3 19h14l4-9h-3\"/>",
  "indoorbike": "<path d=\"M3.5 21h17M8.5 14l-3 7M16 15l1.5 6M4 6h5M6.5 6l2 8h7.5M16 15L18 5M16.5 5h4\"/><circle cx=\"16\" cy=\"15\" r=\"4\"/>",
  "paddle":     "<path d=\"M2.5 20c2 0 2-1.3 4-1.3s2 1.3 4 1.3 2-1.3 4-1.3 2 1.3 4 1.3 2-1.3 3-1.3M4 15.5h14.5M18 3L9.5 15.5\"/><path class=\"f\" d=\"M18 3l2.6 1.8-2.2 3.4-2.6-1.8z\"/>",
  "snow":       "<path d=\"M12 2.8v18.4M4 7.4l16 9.2M4 16.6l16-9.2M9.5 4l2.5 2.3L14.5 4M9.5 20l2.5-2.3 2.5 2.3M4.5 10.5l3.3-.9-.9-3.3M19.5 13.5l-3.3.9.9 3.3M4.5 13.5l3.3.9-.9 3.3M19.5 10.5l-3.3-.9.9-3.3\"/>",
  "yoga":       "<circle class=\"f\" cx=\"12\" cy=\"4.2\" r=\"2.2\"/><path d=\"M12 7.5v7M12 9.5l-4.5 4.5 2 1.5M12 9.5l4.5 4.5-2 1.5M4 18.5c2.5-2.5 5.5-3 8-1.5 2.5-1.5 5.5-1 8 1.5\"/>",
  "dance":      "<circle class=\"f\" cx=\"9.5\" cy=\"4.2\" r=\"2.2\"/><path d=\"M10.5 7.5l2 7M11 9.3l4.5-.5 3-4.8M11 9.3l-5 3M12.5 14.5l-3 6.5M12.5 14.5l4.5 1.5 2.5-3\"/>",
  "jumprope":   "<circle class=\"f\" cx=\"12\" cy=\"8.2\" r=\"2\"/><path d=\"M12 11.2v4.3M12 12.2l-6.5 3.3M12 12.2l6.5 3.3M12 15.5l-2 5M12 15.5l2 5M5.5 15.5A6.5 12.5 0 0 1 18.5 15.5\"/>",
  "boxing":     "<path d=\"M7.5 17.5C5.5 16.5 4.5 14.5 4.5 12V9.5a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5V14a3.5 3.5 0 0 1-3.5 3.5zM7.5 17.5v3.5h8.5v-3.5M4.5 10.5c2.5-.3 4.8.7 5.5 3.5\"/>",
  "ball":       "<circle cx=\"12\" cy=\"12\" r=\"8.8\"/><path d=\"M5.8 5.8c3.4 3.4 3.4 9 0 12.4M18.2 5.8c-3.4 3.4-3.4 9 0 12.4\"/>",
  "esports":    "<path d=\"M7.5 7.5h9a4.5 4.5 0 0 1 4.3 3.2l1.2 4.8a2.6 2.6 0 0 1-4.6 2.2L16 16H8l-1.4 1.7A2.6 2.6 0 0 1 2 15.5l1.2-4.8a4.5 4.5 0 0 1 4.3-3.2zM7 10.5v3M5.5 12h3\"/><circle class=\"f\" cx=\"16\" cy=\"11\" r=\"1\"/><circle class=\"f\" cx=\"18\" cy=\"13\" r=\"1\"/>"
}/*json*/;

var KIND = {};
Object.keys(FAMIGLIE).forEach(function (k) {
  FAMIGLIE[k].forEach(function (t) { KIND[String(t)] = k; });
});

H.SPORT_KIND = KIND;
H.SPORT_ICON = ICON;
})();
