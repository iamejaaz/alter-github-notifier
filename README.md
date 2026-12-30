# Alter GitHub Notifier

A small extension for Brave and Chrome. The toolbar icon shows how many unread GitHub notifications you have. A click opens your notifications.

There is nothing to set up: no token, no extra account, no server. It reads the count with the GitHub sign-in your browser already has.

## Install

1. Download [alter-github-notifier.zip](https://github.com/iamejaaz/alter-github-notifier/releases/latest/download/alter-github-notifier.zip). That link always gives the latest release.
2. Unpack it. You get a folder named `alter-github-notifier`. If you get loose files instead, put them in a new folder with that name.
3. Move the folder to a place where it can stay. The browser runs the extension from it.
4. Open `brave://extensions` (in Chrome: `chrome://extensions`).
5. Turn on **Developer mode** (top right) and leave it on.
6. Click **Load unpacked** and pick the `alter-github-notifier` folder, the one with `manifest.json` in it.
7. The icon shows on the toolbar. If it does not, click the puzzle icon and pin **Alter GitHub Notifier**.
8. Turn off or remove any other GitHub notifier.

To run it from a clone of this repository instead, pick the clone's `extension` folder in step 6.

If you are signed in to GitHub in this browser, the count shows within a few seconds. If you are not, the badge shows `!`. Click it, sign in, and the count shows.

Good to know:

- Keep Developer mode on. While it is off, Chrome and Brave can turn off extensions loaded this way. If that happens, turn Developer mode on again and the extension comes back. Do not click **Remove**.
- Do not move or delete the folder while the extension is loaded. To move it: click **Remove** on its card, move the folder, then **Load unpacked** from the new place.
- To update: download the new `alter-github-notifier.zip` from the [releases page](https://github.com/iamejaaz/alter-github-notifier/releases), unpack it, and replace the old folder with the new one, same name and place. Then click the reload arrow on the extension's card. With a clone: `git pull`, then the reload arrow.
- To remove: click **Remove** on the card. That also deletes what the extension stored.

## What the icon shows

| Badge | Meaning | Click |
| --- | --- | --- |
| A number, blue | Unread notifications. Above 9,999 it shows thousands, for example `12k+`. The tooltip has the exact number. | Opens your notifications |
| No badge | No unread notifications | Opens your notifications |
| `!` amber | You are signed out of GitHub. | Opens the GitHub sign-in page |
| `!` amber | Site access to github.com is turned off for the extension. The tooltip says so. | Opens the extension's details page. Under **Site access**, turn on **Automatically allow access on the following sites**. |
| `off` grey | No connection to GitHub. The tooltip has the last count. | Opens your notifications |
| `?` grey | The count is not known right now: GitHub asked to slow down, GitHub had an error, or its page could not be read. The tooltip says which. | Opens your notifications |
| `…` grey | The first check after install is still running | Opens your notifications |

Zero is never a guess. The badge goes away only when GitHub's page said that nothing is unread.

If a notifications tab is already open, a click goes to that tab and reloads it. It does not open a second one.

## When the count updates

- Once a minute, also while you are signed out.
- When the browser starts.
- About 2 seconds after you open, reload, leave or close a notifications tab. A click on the icon opens or reloads that tab, so it updates the count too.

When a check fails:

- No connection: the next try is after 30 seconds. Until then the last count stays if it is less than 5 minutes old. An older count gives way to `off` at once. After a second failure the badge shows `off` and it tries once a minute.
- GitHub error: the same first step, with `?` in place of `off`. After a second failure it waits 1, 2, 4, then 5 minutes between tries.
- A page it cannot read: the badge shows `?` at once and it waits 1, 2, 4, then 5 minutes between tries.
- GitHub asks to slow down (HTTP 429): the badge shows `?` at once. It waits the time GitHub gives, at least 1 minute and at most 1 hour, and nothing checks earlier.

## How it reads the count

It asks GitHub for `https://github.com/notifications?query=is%3Aunread`, the page you see yourself, with your browser's sign-in cookies. The number next to **Inbox** in the sidebar is the unread count. If that number is missing, it uses the one in "Select all N notifications". Zero (no badge) is shown only when the page says the list is empty.

It stops the download as soon as it has the number. On a real page that is within the first tenth of the page. With no unread notifications the page is small and it reads all of it.

GitHub can change that page at any time. If the count can no longer be read, the badge shows `?`, its tooltip says why, and the extension needs an update.

## Permissions

| Permission | Why |
| --- | --- |
| `alarms` | To wake up once a minute. The browser stops the extension's worker between checks. |
| `storage` | To keep the result of the last check and the time of the next one while the worker is stopped. Until the browser closes, it also keeps the ids of open notifications tabs and of their windows. All of it stays in this browser. |
| Site access: `https://github.com/*` | To read the notifications page with your sign-in, and to find a notifications or sign-in tab that is already open. |

The browser grants site access for a whole site, not for one path, and calls it "read and change your data". What the extension does with it:

- Its own requests go to one address only: `/notifications?query=is%3Aunread`. GitHub sees each one like you opening that page.
- A click on the icon opens, focuses or reloads your notifications tab or the sign-in page. It changes nothing on GitHub.
- It can see the address and title of open github.com tabs. It uses the address to find a notifications or sign-in tab, and it stores only the ids of notifications tabs and of their windows.

It does not ask for the `tabs` permission, your browsing history or any other site. It cannot be turned on in private windows, because those have their own sign-in.

## Privacy

- Its only network request is the one to `github.com/notifications` described above.
- It stores the unread count and the result and times of the last check. Until the browser closes, it also stores the ids of your open notifications tabs and of their windows. It never stores your username, notification titles, repository names or addresses of pages you visit.
- It shares nothing. No data goes to the developer or to anyone else.
- No analytics, no tracking, no remote code, no third party code. The extension is plain JavaScript with no build step.

The full text is in the [privacy policy](PRIVACY.md).

## Development

```bash
npm install
```

```bash
npm test
```

`npm run test:unit` runs the unit tests for reading the count, the badge, the retry rules and the tab handling. The pages in `test/fixtures` are invented and built by `npm run fixtures`.

`npm run test:e2e` loads the unpacked extension in headless Chromium and Brave with temporary profiles, against a local fake GitHub server. No request goes to the real GitHub. It needs `openssl` for a test certificate. On macOS it finds Playwright's Chromium (`npx playwright install chromium`) and Brave without any setting. On other systems set `CHROME_PATH` and `BRAVE_PATH`.

`npm run test:live` loads the extension in a clean profile against the real GitHub, signed out, and expects the signed-out badge.

`npm run icons` renders the icon PNGs from `assets/icon.svg`. `npm run preview` renders every badge state on light and dark toolbars. `npm run store` renders the Chrome Web Store images into `store/`. The texts for the store are in [store/listing.md](store/listing.md).

The release file is `alter-github-notifier.zip`, made with `git archive --format=zip -o ../alter-github-notifier.zip HEAD:extension`. Keep that name, because the Install link uses it.

## Licence

MIT

This is an independent project. It is not affiliated with or endorsed by GitHub, Inc.
