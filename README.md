# Throughline

A Windows news app that draws the news as a transit map. Six tech lines (AI, Code, Cloud, Security, Systems, Tech industry) and four for everything else (Business, World, Science, Sport).

    npm install
    npm start        run it
    npm test         check the news engine, map layout and mail reader
    npm run dist     build the installer into dist

Build from a short folder path: the Windows installer tool fails when the full path is longer than about 260 characters.

- `src/main.js`: window, storage, permissions
- `src/engine`: feeds, sorting stories onto lines, merging reports of the same event, mail
- `src/ui`: the interface. `layout.js` holds the map geometry

Add or change built-in sources in `src/engine/sources.js`.
