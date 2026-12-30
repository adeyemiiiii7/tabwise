# Privacy Policy — Tabwise

**Last updated December 2026**

Tabwise is a browser extension (Chrome, Brave, Dia) that organises your tabs and tracks screen time. This policy explains exactly what data the extension touches, where it goes, and how you control it.

---

## What Tabwise collects

| Data | Purpose | Where it's stored |
|------|---------|-------------------|
| Tab URLs and page titles | Categorization, tab records and the active timer checkpoint | Locally in your browser |
| Domain names | Screen time tracking (e.g. `youtube.com`) | Locally in your browser (`chrome.storage.local`) |
| Page titles, links, categories and time | Per-page reporting for the last seven calendar days | Locally in your browser |
| Time spent per domain | Screen time dashboard | Locally in your browser |
| Your category corrections | Matching saved sites, page paths and content IDs to categories | Locally in your browser |
| Your AI provider API key | Authenticating requests to your chosen AI service | Locally in your browser |
| Your settings and categories | Extension configuration | Locally in your browser |
| Per-tab memory signals (JS heap size, presence of video/canvas elements) | Estimating RAM usage in the Resources view | Locally in your browser |

---

## What leaves your device

When you enable AI categorization and supply a key, Tabwise sends a tab's **URL and title**, category names and example domains to your provider to classify eligible pages. Saved matches and supported search results skip this step. Tabwise does not include the page history or the list of saved page IDs in AI prompts.

- This data goes directly to your chosen provider (OpenAI, Anthropic, or Google).
- It is subject to that provider's privacy policy, not this one.
- **Tabwise has no backend servers.** There is no Tabwise cloud, no Tabwise database, and no telemetry endpoint. Nothing you do in the extension is ever transmitted to us.

If you use Tabwise without an AI key (the default), **nothing ever leaves your device.**

---

## Third-party services

Tabwise only communicates with the AI provider you explicitly configure:

| Provider | Privacy policy |
|----------|---------------|
| OpenAI | https://openai.com/privacy |
| Anthropic | https://www.anthropic.com/privacy |
| Google (Gemini) | https://policies.google.com/privacy |

Tabwise does not use any analytics services, crash reporters, advertising networks, or any other third-party services.

---

## What stays on your device

Everything else:

- Screen time history
- Saved site and page categories
- Tab records
- Your API key
- All settings and categories

All stored in `chrome.storage.local` — local to your browser profile, not synced across devices.

---

## How to delete your data

Open the Tabwise popup → **View Stats** → **Settings** → scroll to **Data**:

- **Reset algorithm** — clears saved site and page categories. Screen time is kept.
- **Export CSV** — download daily screen time totals by domain.
- **Delete all data** — permanently removes everything. Cannot be undone.

In **Sites**, removing a page deletes its time for that day and adjusts the domain total. Saved categories are separate. The timer prunes page details older than seven calendar days on its next update. Daily domain totals remain available. Page links in this breakdown omit fragments and query parameters except recognized content identifiers. Supported search results count toward domain totals without a page detail entry.

You can also clear all extension storage by removing and reinstalling the extension.

---

## Permissions

Tabwise requests the following Chrome permissions and uses them as follows:

| Permission | Why |
|------------|-----|
| `tabs` | Read tab URLs and titles to categorise them |
| `tabGroups` | Create and manage Chrome tab groups |
| `storage` | Save your settings and data locally |
| `alarms` | Run periodic checks for inactive tabs |
| `notifications` | Alert you about tabs that have been idle too long |
| `system.memory` | Read total system RAM for the Resources dashboard |

Host permissions for `api.openai.com`, `api.anthropic.com`, and `generativelanguage.googleapis.com` are required to make API calls to your chosen AI provider. These are only used when you have configured a key.

---

## No analytics, no advertising, no tracking

Tabwise does not:
- Collect usage analytics or crash reports
- Show ads or sponsored content
- Track you across websites
- Share any data with anyone

---

## Contact

For questions about this policy, open an issue at [github.com/adeyemiiiii7/tabwise/issues](https://github.com/adeyemiiiii7/tabwise/issues).
