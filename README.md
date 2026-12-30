# Throughline

A Windows news app that shows seven stories at a time along one line, with mail and WhatsApp beside them. Stories open in full inside the app where the site allows it, a line at the top shows the next meeting and the weather, and Claude can sum up or answer questions about a story with your own API key. The first commit holds the earlier map version.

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
