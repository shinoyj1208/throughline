# Throughline

A Windows desktop news app that puts the day on one page. Seven stories, mostly IT and development with some of the wider world, sit in tiles that always fit the window, with your mail and WhatsApp live beside them.

![The Retro look: a newspaper front page with mail beside it](docs/retro.png)

*The screenshots use invented stories and a sample inbox.*

## Download

Get the Windows installer from the [latest release](https://github.com/shinoyj1208/throughline/releases/latest). It is not signed, so Windows may warn about an unknown publisher.

## Features

- **One page, no scrolling.** Seven stories chosen from public news feeds. "More stories" brings the next seven, and Browse has search and topics.
- **Retro or Modern.** A switch at the top changes between a black and white newspaper and full-colour tiles.
- **Mail and WhatsApp on the home screen.** Connect Gmail, Yahoo, iCloud, Outlook or another IMAP account, and the official WhatsApp Web. Minimize either one to a tab on the edge and the news takes the space.
- **Full articles in the app**, where the website allows it.
- **Weather and calendar.** The current weather and your next meeting at the top.
- **AI summaries and questions** about a story, with your own Claude API key.
- **Daily recap**, alerts for topics you follow, and unread counts in the tray.

| Modern | Mail and WhatsApp minimized |
| --- | --- |
| ![The Modern look with full-colour tiles](docs/modern.png) | ![Retro with both sections folded to tabs on the right](docs/minimized.png) |

## Run it from the code

You need Windows and [Node.js](https://nodejs.org).

    npm install
    npm start        run the app
    npm test         run the tests
    npm run dist     build the Windows installer into dist

Build from a short folder path: the installer tool fails when a full path is longer than about 260 characters.

## Privacy

- There is no Throughline server or account. Settings stay on your PC.
- The mail password, calendar link and API key are encrypted by Windows for your user account.
- For IMAP accounts the inbox is opened read-only: the app cannot send, delete or mark messages. Outlook and WhatsApp are their own websites, shown inside the app with separate sign-in storage.
- Weather comes from [Open-Meteo](https://open-meteo.com), which receives your city's position.
- Nothing goes to the AI until you press Sum up or ask something. Then the article and your question are sent to Anthropic.

## How it is built

Electron with plain JavaScript, HTML and CSS, and no interface framework.

| Path | What it does |
| --- | --- |
| `src/main.js` | Window, tray, storage, permissions |
| `src/engine` | Feeds, topics, merging reports of the same event, mail, recap, articles, weather and calendar, AI |
| `src/engine/sources.js` | The built-in news sources; add or change them here |
| `src/ui` | The interface. `pick.js` chooses the seven stories, and both looks live in `styles.css` |
| `test` | Tests for the news engine, story picker, mail reader and extras |

See [CHANGELOG.md](CHANGELOG.md) for what changed in each version.

The fonts, Geist and Barlow Condensed, are under the SIL Open Font License; their licences are in `src/ui/fonts`.
