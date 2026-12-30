# Throughline

A Windows news app with a one-page front page: seven stories in tiles that always fit the window, with mail and WhatsApp live beside them once connected. The Retro and Modern switch at the top changes the look; both use the same page (`today()` in `src/ui/app.js`) and differ only in `styles.css`. Stories open in full inside the app where the site allows it, a line at the top shows the next meeting and the weather, and Claude can sum up or answer questions about a story with your own API key. `first-design.zip` holds the earlier map version.

    npm install
    npm start        run it
    npm test         check the news engine, story picker and mail reader
    npm run dist     build the installer into dist

Build from a short folder path: the Windows installer tool fails when the full path is longer than about 260 characters.

- `src/main.js`: window, storage, permissions
- `src/engine`: feeds, sorting stories onto lines, merging reports of the same event, mail, the recap
- `src/engine/article.js`, `glance.js`, `ai.js`: full articles, weather and calendar, summaries and questions (the model name is at the top of `ai.js`)
- `src/ui`: the interface. `pick.js` chooses the seven stories

Add or change built-in sources in `src/engine/sources.js`.
