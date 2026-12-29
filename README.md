# Alter GitHub Notifier

A small browser extension for Brave and Chrome. It shows how many unread GitHub notifications you have on the toolbar icon, and a click opens your notifications.

There is nothing to set up: no token, no extra account, no server. It reads the count with the GitHub sign-in your browser already has.

## Install

1. Clone this repository, or download it as a ZIP and unpack it. Put it where it can stay: the browser runs the extension from this folder.
2. Open `brave://extensions` (in Chrome: `chrome://extensions`).
3. Turn on **Developer mode** (top right) and leave it on.
4. Click **Load unpacked** and pick the `extension` folder of this repository.
5. The icon shows on the toolbar. If it does not, click the puzzle icon and pin **Alter GitHub Notifier**.
6. Turn off or remove any other GitHub notifier.

If you are signed in to GitHub in this browser, the count shows within a few seconds.

Good to know:

- If you turn Developer mode off, the browser turns the extension off and lists it under Safety check. Turn Developer mode on again and it works again.
- If you move or delete the folder, the extension is gone at the next browser start. Load it again from the new place.
- To update: pull the repository, then click the reload arrow on the extension's card in `brave://extensions`.
- To remove: click **Remove** on the card. That also deletes what the extension stored.

## What the icon shows

| Badge | Meaning | Click |
| --- | --- | --- |
| A number, blue | Unread notifications. Above 9,999 it shows thousands, for example `12k+`. The tooltip has the exact number. | Opens your notifications |
| No badge | No unread notifications | Opens your notifications |
| `!` amber | You are signed out of GitHub, or site access to github.com is turned off for the extension. The tooltip says which. | Signed out: opens the GitHub sign-in page |
| `off` grey | No connection to GitHub. The tooltip has the last count. | Opens your notifications |
| `?` grey | The count is not known right now: GitHub asked to slow down, GitHub had an error, or its page could not be read. The tooltip says which. | Opens your notifications |
| `…` grey | The first check after install is still running | Opens your notifications |

The count is never shown as zero when it could not be read.

If a notifications tab is already open, a click goes to that tab and reloads it instead of opening a second one.

## When the count updates

- Once a minute.
- Right away when the browser starts, and when you open, reload, leave or close a notifications tab. A click on the icon opens or reloads that tab, so it updates the count too.
- After one failed check it keeps the last count and tries again in 30 seconds. With no connection it then tries once a minute. While GitHub answers with an error or with a page it cannot read, it waits longer each time, up to 30 minutes. If GitHub answers with a wait time, that time is used (at least 1 minute, at most 1 hour).

## How it reads the count

It asks GitHub for `https://github.com/notifications?query=is%3Aunread`, the same page you see, with your browser's sign-in cookies. The number next to **Inbox** in the sidebar is the unread count. If that is missing it uses the number in "Select all N notifications". Zero (no badge) is shown only when GitHub's page says the list is empty.

It stops downloading at the first notification in the list, which on a real page is after about a fifth of it. With no unread notifications the page is small and it reads all of it.

GitHub can change that page at any time. If the count can no longer be read, the badge shows `?`, its tooltip says why, and the extension needs an update.

## Permissions

| Permission | Why |
| --- | --- |
| `alarms` | To wake up once a minute. The browser stops the extension's worker between checks. |
| `storage` | To keep the result of the last check and the time of the next one while the worker is stopped, and until the browser closes the ids of open notifications tabs. Stays in this browser. |
| Site access: `https://github.com/*` | To read the notifications page with your sign-in, and to find an already open notifications or sign-in tab. |

The browser grants site access for a whole site, not for one path. It lists `https://github.com/*` and words it as "read and change your data". The extension only reads, and the only GitHub address it ever requests is `/notifications?query=is%3Aunread`.

It does not ask for the `tabs` permission, your browsing history or any other site. It cannot be turned on in private windows, because those have their own sign-in.

## Privacy

- It talks only to `github.com/notifications`.
- It keeps the unread count, the result and times of the last check, and until the browser closes the ids of your open notifications tabs. It never stores notification titles, repository names or addresses of pages you visit.
- No analytics, no tracking, no remote code, no third party code. The extension is plain JavaScript with no build step.

## Development

```bash
npm install
```

```bash
npm test
```

`npm run test:unit` runs the unit tests for reading the count, the badge, the retry rules and the tab handling. The pages in `test/fixtures` are invented and built by `npm run fixtures`.

`npm run test:e2e` loads the unpacked extension in headless Chromium and Brave with throwaway profiles, against a local fake GitHub server. It needs a Chromium from Playwright (`npx playwright install chromium`) or `CHROME_PATH`. No request goes to the real GitHub.

`npm run test:live` loads the extension in a clean profile against the real GitHub, signed out, and expects the signed-out badge.

`npm run icons` renders the icon PNGs from `assets/icon.svg`. `npm run preview` renders every badge state on light and dark toolbars.

## Licence

MIT
