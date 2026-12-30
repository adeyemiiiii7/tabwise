<div align="center">
  <img src="public/icons/128.png" alt="Tabwise" width="80" />

  # Tabwise

  **Organize your tabs automatically. Track where your time goes.**

  [![License: MIT](https://img.shields.io/badge/License-MIT-white.svg)](LICENSE)
  [![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
  [![Manifest V3](https://img.shields.io/badge/Manifest-V3-orange)](https://developer.chrome.com/docs/extensions/mv3/intro/)
  [![Built with Vite](https://img.shields.io/badge/Built%20with-Vite-646CFF?logo=vite&logoColor=white)](https://vitejs.dev/)

</div>

---

## What Tabwise does

Tabwise watches your tabs and automatically sorts them into groups — Work, Personal, Entertainment, or any custom category you define. It tracks how long you spend on each site and surfaces the data in a clean dashboard. No manual sorting. No tab chaos.

It works from day one without any setup. Add an AI key in Settings if you want better accuracy on unfamiliar sites.

---

## Features

- **Auto tab grouping** — groups eligible pages and skips quick searches and redirects on common search engines
- **AI or offline** — works without an API key using built-in pattern matching; add OpenAI, Claude, or Gemini to improve accuracy on unfamiliar sites
- **Page memory** — keep separate categories for conversations, documents, videos and other pages on the same site
- **Screen time dashboard** — daily totals, weekly bar chart, per-category breakdown and top pages with titles
- **Memory tracker** — see estimated RAM usage per open tab; close idle tabs in one click
- **Move groups to windows** — split any tab group out to its own Chrome window from the popup
- **Fully local** — all data lives in your browser. No accounts, no servers, no cloud sync

---

## Remembering individual pages

Choose a category in the prompt on a ChatGPT conversation or Notion page. Tabwise remembers that page when you reopen it, switch to it in the same tab, or reorganize all tabs. Each new conversation gets its own choice, even if you previously saved one category for all of ChatGPT. Blank chats wait until a conversation URL exists.

Tabwise also recognizes Claude and Gemini chats, Google documents and Drive files, YouTube videos, and Figma files. On other sites, choose **This page** or **This site** in the prompt. Open the toolbar popup and choose **Remember this page** to add or change a page override at any time. For ordinary links, Tabwise matches the origin and path and ignores query strings and fragments.

The dashboard shows seven days of page titles, links, categories and time. Earlier domain totals stay intact. A domain-only row includes time without page detail, such as Google searches. CSV exports continue to use daily domain totals.

## Screenshots

<img src="screenshots/popup.png" alt="Popup — live stats and tab groups" width="320" />

*Popup — live stats, tab groups, and one-click reorganise*

<img src="screenshots/dashboard-overview.png" alt="Dashboard — screen time overview" />

*Dashboard — screen time by day, category breakdown, top sites*

<img src="screenshots/dashboard-resources.png" alt="Resources — memory usage per tab" />

*Resources — estimated RAM per open tab, idle tab detection*

<img src="screenshots/settings.png" alt="Settings — AI provider and categories" />

*Settings — AI provider toggle, custom categories, data export*

---

## Installation

### Developer mode (build from source)

**Requirements:** Node.js 18+, and one of the supported browsers below

**Supported browsers:** Chrome · Brave · Dia (any Chromium-based browser)

```bash
git clone https://github.com/adeyemiiiii7/tabwise.git
cd tabwise
npm install
npm run build
```

Then load the extension:

| Browser | Extensions page |
|---------|----------------|
| Chrome | `chrome://extensions` |
| Brave | `brave://extensions` |
| Dia | `dia://extensions` |

1. Open the extensions page for your browser (links above)
2. Enable **Developer mode** (toggle, top-right)
3. Click **Load unpacked** → select the `dist/` folder
4. Click the Tabwise icon in your toolbar and complete the short onboarding

---

## AI Providers (all optional)

Tabwise works without any API key. Adding one improves categorisation accuracy on sites it hasn't seen before.

| Provider | Model | Get a key |
|----------|-------|-----------|
| OpenAI | gpt-4o-mini | [platform.openai.com/api-keys](https://platform.openai.com/api-keys) |
| Anthropic (Claude) | claude-haiku-4-5 | [console.anthropic.com/settings/keys](https://console.anthropic.com/settings/keys) |
| Google (Gemini) | gemini-2.0-flash-lite | [aistudio.google.com/apikey](https://aistudio.google.com/apikey) |

Once you have a key: open the popup → **Settings** → **AI Provider** → paste your key → Save.

You can also toggle AI off at any time (Settings → AI Provider → Use AI categorization) to switch back to pattern matching without losing your key.

---

## Privacy

Tabwise has no backend. All your data — screen time, tab history, learned categorisations, your API key — stays in your browser's local storage.

With AI categorization enabled, Tabwise sends your provider the URL and title of pages that need classification, your category names and example domains. Saved page matches and supported search results skip AI classification.

→ [Full privacy policy](PRIVACY.md)

---

## Development

```bash
npm run dev    # watch mode — rebuilds on every file save
```

After each build, go to your browser's extensions page (`chrome://extensions`, `brave://extensions`, or `dia://extensions`) and click the reload button next to Tabwise.

See [CONTRIBUTING.md](CONTRIBUTING.md) for the full development guide, project structure, and how to add a new AI provider.

---

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) before opening a PR.

For bugs and feature requests, use the [GitHub Issues](https://github.com/adeyemiiiii7/tabwise/issues) templates.

---

## License

MIT — © 2025 adeyemi

See [LICENSE](LICENSE) for the full text.
