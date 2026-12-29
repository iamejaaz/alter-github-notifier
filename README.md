# Alter GitHub Notifier

A small browser extension for Brave and Chrome. It shows how many unread GitHub notifications you have on the toolbar icon, and a click opens your notifications.

It needs no token, no account and no server. It reads the count with the GitHub sign-in your browser already has.

## Install

1. Open `brave://extensions` (in Chrome: `chrome://extensions`).
2. Turn on **Developer mode** (top right).
3. Click **Load unpacked** and pick the `extension` folder of this repository.
4. Click the puzzle icon in the toolbar and pin **Alter GitHub Notifier**.
5. Turn off or remove any other GitHub notifier.

There is nothing to set up. If you are signed in to GitHub in this browser, the count shows within a second.

To update later: pull the repository, then click the reload arrow on the extension's card in `brave://extensions`.

## What the icon shows

| Badge | Meaning | Click |
| --- | --- | --- |
| A number, blue | Unread notifications. Above 9,999 it shows `10k+`. The tooltip has the exact number. | Opens your notifications |
| No badge | No unread notifications | Opens your notifications |
| `!` amber | You are signed out of GitHub | Opens the GitHub sign-in page |
| `off` grey | No connection to GitHub. The tooltip has the last count. | Opens your notifications |
| `?` grey | The count is not known right now: GitHub asked to slow down, GitHub had an error, or its page could not be read. The tooltip says which. | Opens your notifications |

The count is never shown as zero when it could not be read.

If a notifications tab is already open, a click goes to that tab and reloads it instead of opening a second one.

## When the count updates

- Once a minute.
- Right away when the browser starts, when you click the icon, when you open, leave or close a notifications tab, and when you open an issue, pull request, discussion, commit or release page (GitHub marks its notification as read then).
- After a failed check it tries again in 30 seconds, then waits longer each time (up to 30 minutes) while GitHub keeps failing. If GitHub answers with a wait time, that time is used.

## How it reads the count

It asks GitHub for `https://github.com/notifications?query=is%3Aunread`, the same page you see, with your browser's sign-in cookies. The number next to **Inbox** in the sidebar is the unread count. If that is missing it uses "Select all N notifications", then the paginator total. It stops downloading as soon as it has the number, which on a real page is after about a fifth of it.

GitHub can change that page at any time. If the count can no longer be read, the badge shows `?` and the options page shows the reason.

## Permissions

| Permission | Why |
| --- | --- |
| `alarms` | To wake up once a minute. The browser stops the extension's worker between checks. |
| `storage` | To keep the last count and the time of the next check while the worker is stopped. Stays in this browser. |
| Site access: `https://github.com/*` | To read the notifications page with your sign-in, to find an already open notifications or sign-in tab, and to notice when you open a thread. |

The browser grants site access for a whole site, not for one path, so it shows `github.com`. The only GitHub address the extension ever requests is `/notifications?query=is%3Aunread`.

It does not ask for the `tabs` permission, your browsing history or any other site.

## Privacy

- It talks only to `github.com/notifications`. With the optional token it also talks to `api.github.com/notifications`.
- It keeps only the unread count, check times and the ids of your open notifications tabs. It never stores notification titles, repository names or addresses of pages you visit.
- No analytics, no tracking, no remote code, no third party code. The extension is plain JavaScript with no build step.

## Optional token

You do not need one. It is a fallback in case GitHub changes its page and the badge stays on `?`.

Open the extension's **Options**, create a classic personal access token with only the `notifications` scope, and save it. The count then comes from `GET https://api.github.com/notifications`. The token is kept only in this browser's extension storage and is sent only to `api.github.com`. **Remove token** goes back to the normal way.

GitHub's notifications API accepts classic tokens only, not fine-grained ones.

## Development

```bash
npm install
```

```bash
npm test
```

`npm run test:unit` runs the unit tests for reading the count, the badge and the retry rules against saved, invented pages in `test/fixtures`.

`npm run test:e2e` loads the unpacked extension in headless Chromium and Brave with throwaway profiles, against a local fake GitHub server. It needs a Chromium from Playwright (`npx playwright install chromium`) or `CHROME_PATH`. No request goes to the real GitHub.

`npm run test:live` sends one signed-out request to the real GitHub and expects the signed-out badge.

`npm run icons` renders the icon PNGs from `assets/icon.svg`. `npm run preview` renders every badge state on light and dark toolbars.

## Licence

MIT
