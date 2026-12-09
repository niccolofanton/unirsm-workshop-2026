# Agentic AI, Prototyping & Design — Workshop UNIRSM 2026

Materiali del workshop tenuto da [Monogrid](https://www.monogrid.com) con gli studenti
di design di UNIRSM, 9–11 dicembre 2026.

![QR code di questo repository](qr.png)

## Cosa c'è qui

| File | Che cos'è |
|---|---|
| [Slide](https://docs.google.com/presentation/d/11hxNE6hSDXILEdtLlkFoYwh5Zs4OlM1Ij2Kp-1Mej0M/edit?usp=sharing) | La presentazione del workshop, su Google Slides |
| [`PROMPT.md`](PROMPT.md) | Il prompt che prepara Claude Code e il computer |
| [`CLAUDE.md`](CLAUDE.md) | Dice all'agente da dove partire quando apre questa cartella |
| [`playground/`](playground) | Il Playbook dei sensori: la pagina, la guida e il firmware Arduino |

## Si parte da qui

1. Installa [Claude Code](https://claude.ai/claude-code/desktop-download) e apri una
   conversazione nuova. Quando l'app chiede la cartella di lavoro, scegli la cartella
   Documenti. Funziona su macOS, Windows e Linux; su Linux, se l'app non è disponibile
   per la tua distribuzione, usa Claude Code dal terminale
   ([istruzioni](https://code.claude.com/docs/en/setup)).
2. Scrivi questo messaggio:

   ```text
   Se manca Git installalo, poi clona https://github.com/niccolofanton/unirsm-workshop-2026 in Documenti/unirsm-workshop-2026 e segui le istruzioni di PROMPT.md
   ```

3. Segui le domande dell'agente: installa Git, GitHub CLI e Node e ti fa
   accedere a GitHub e a Cloudflare.

Alla fine il computer è pronto, l'agente conosce le regole del workshop e hai i
materiali in una cartella.

In alternativa apri [`PROMPT.md`](PROMPT.md), copia il testo sotto la riga e incollalo
come primo messaggio.

## Cosa fa il prompt

- **Prepara il computer**: Git, GitHub, GitHub CLI, Node, Cloudflare e Wrangler.
- **Sceglie i modelli**: Opus a effort medio per i piani e per coordinare, Sonnet a
  effort medio per il lavoro in background, Fable vietato.
- **Salva le regole** nel file globale di Claude Code, così valgono in ogni progetto.
- **Gestisce Git e GitHub al posto tuo**: commit, push, branch e ritorno a una
  versione precedente.
- **Pubblica online** su Cloudflare e collega GitHub, così ogni aggiornamento esce da solo.
- **Spiega il bypass dei permessi**: che cosa comporta e come si attiva.

## Il Playbook dei sensori

La cartella [`playground/`](playground) contiene il Playbook preparato da Fabio.

1. Scarica la cartella. Da GitHub: **Code → Download ZIP**.
2. Apri `playground/Playbook.html` con Chrome o Edge. Non serve installare niente e
   non serve internet.
3. Premi «Connetti scheda» e scegli la porta di Arduino. Senza scheda, attiva
   «Simulazione» nella barra in basso.

- [`LEGGIMI.txt`](playground/LEGGIMI.txt): le istruzioni complete, driver compresi.
- [`Playbook-Guida.pdf`](playground/Playbook-Guida.pdf): la guida illustrata.
- [`firmware/playbook/playbook.ino`](playground/firmware/playbook/playbook.ino): il
  firmware, da caricare solo su un Arduino Nano nuovo.

## Il metodo in tre righe

1. **Trova**: salva riferimenti e idee ogni giorno, non partire da zero.
2. **Costruisci**: idea, piano, prove. Prima il piano, poi un passo alla volta.
3. **Pubblica**: metti online tutto, anche quello che non è finito.
