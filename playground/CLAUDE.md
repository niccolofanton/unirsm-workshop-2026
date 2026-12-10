# Playbook: istruzioni per Claude

Playbook è una web app per workshop: legge i sensori di un Arduino Nano via USB (Web Serial) e li trasforma in scene visive. Chi ti scrive spesso non programma: rispondi in italiano, con parole semplici, e spiega sempre come provare il risultato.

## Dove sono le cose
- `Playbook.html`: versione pronta, 25 MB in un file solo. **Non leggerla e non modificarla**: il codice leggibile è in `codice/`.
- `codice/js/serial.js`: collegamento seriale, lettura delle righe, simulatore.
- `codice/js/sensors/*.js`: un file per sensore (encoder, dist, imu, pir, audio, camera). Qui c'è come il dato grezzo viene letto e pulito.
- `codice/js/scenes/*.js`: scene 3D in Three.js. worlds = encoder, prism = distanza, flowers e city = IMU, shoal = PIR.
- `codice/js/wiring.js`: schemi di collegamento foro per foro.
- `firmware/playbook/playbook.ino`: firmware per Arduino Nano con tutti i sensori.

## I dati
Seriale a 115200 baud, una riga ogni 30 ms circa, coppie chiave:valore:
`enc:12,btn:0,clk:3,dist:34.2,pir:0,roll:1.2,pitch:-3.4,yaw:12.0`

| Sensore | Pin | Valori |
|---|---|---|
| Encoder EC11 | A D5, B D6, C GND, pulsante A0 e GND | `enc` scatti con segno, `btn` 0/1, `clk` numero di clic |
| HC-SR04 | Trig D2, Echo D3 | `dist` in cm, `-1` = nessuna eco |
| PIR HC-SR501 | OUT D4 | `pir` 0/1; resta a 1 qualche secondo, 30–60 s di assestamento all'accensione |
| MPU6050 | SDA A4, SCL A5 | `roll`, `pitch`, `yaw` in gradi; lo yaw deriva: serve un tasto "Azzera" |

Trappole già risolte, da riusare e non riscrivere:
- IMU: passa da `sensors/imu.js` (quaternioni, zero, `ch.extra.angles`). Gli angoli grezzi non sono riferiti alla freccia della board. Gli angoli finali sono: pitch > 0 = freccia su, roll > 0 = piegata a destra, yaw > 0 = girata a sinistra. Non misura gli spostamenti.
- Encoder: conta le differenze tra una lettura e l'altra, mai il valore assoluto.
- Distanza: ignora `-1` e ammorbidisci il valore.

## Quando chiedono di estrarre un sensore o creare una nuova esperienza
1. Se manca qualcosa di essenziale (quale sensore, quale gesto produce quale effetto), fai al massimo due domande; altrimenti parti.
2. Crea una **cartella nuova** dentro questa, senza modificare i file del Playbook:
   ```
   nome-esperienza/
     esperienza.html      si apre con doppio clic in Chrome o Edge
     nome_sketch/nome_sketch.ino   la cartella deve chiamarsi come lo sketch
     LEGGIMI.txt          collegamenti, come caricare lo sketch, come avviare
   ```
3. `esperienza.html`: un file solo, senza build e senza moduli locali (da file:// Chrome li blocca). Se serve Three.js, includilo nel file oppure caricalo da CDN e avvisa che serve internet.
   Deve avere: pulsante "Connetti scheda" (Web Serial parte solo da un clic), casella "Simulazione" per provare senza scheda, valori letti visibili in piccolo, messaggio chiaro se il browser non è Chrome o Edge.
4. Sketch: parti da `playbook.ino` e tieni **solo** i sensori richiesti, con gli stessi pin, lo stesso formato di riga e 115200 baud. Niente librerie esterne.
5. Più sensori: una sola board e un solo sketch; i pin non si sovrappongono. Scrivi le regole dell'interazione in un punto solo del codice, commentato, facile da cambiare. Audio e camera girano nel browser e si possono combinare con i sensori.
6. Se vogliono un host: Web Serial, camera e microfono funzionano solo da `https://`, `http://localhost` o aprendo il file; non da un indirizzo `http://` di rete.
7. Niente lampi rapidi: le luci salgono morbide.
8. Alla fine di' quali file hai creato, come collegare i fili e cosa fare per provarla. Non dire che funziona sulla scheda se non è stato provato.
