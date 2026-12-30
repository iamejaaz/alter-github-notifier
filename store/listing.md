# Chrome Web Store listing

Everything that goes into the developer dashboard for this extension. Change a text here first, then in the dashboard, so the two stay the same.

The name, the short summary, the version and the icons inside the package come from `extension/manifest.json`. The dashboard cannot edit them. A change needs a new ZIP with a higher version.

## Package

Upload `alter-github-notifier.zip` from the [latest release](https://github.com/iamejaaz/alter-github-notifier/releases/latest).

## Store listing

**Description**

```
The toolbar icon of this extension shows one number: how many unread GitHub notifications you have. A click on the icon opens them. The number is updated once a minute.

No token, no extra account, no server. You only need to be signed in to github.com in this browser. After installing, click the puzzle icon on the toolbar and pin this extension, so the number is always in view.

What it does
• Shows the unread count as a small badge on the icon. No badge means nothing is unread.
• A click on the icon opens your notifications. If they are already open in a tab, the click switches to that tab and reloads it.
• Checks the count once a minute. It also checks when the browser starts, and about 2 seconds after you open or leave your notifications tab.
• Shows "!" when you are signed out. A click then opens the sign-in page.
• Also shows "!" when you have turned off the extension's site access. A click then opens the extension's details page in the browser, where you can turn the access on again.
• Shows "off" when there is no connection and "?" when the count could not be read. It shows no badge only when it has read that nothing is unread, never as a guess.

What it reads and keeps
• Once a minute it loads your own notifications page inside your browser, with the sign-in your browser already has. From that page it reads the unread number and whether you are signed in.
• It looks at the address of your open github.com tabs. It needs this to find the tab a click should go to, and to see when you open or leave that tab.
• It keeps the count and the result and times of its checks. Until the browser closes it also keeps the ID numbers of your open notifications tabs and of their windows. All of this stays in this browser only.
• It sends nothing to the developer or to anyone else. No analytics, no tracking, no remote code.

Open source under the MIT licence. The source code is on the website linked on this page.

This is an independent project. It is not affiliated with or endorsed by GitHub, Inc.
```

**Category:** Developer Tools

**Language:** English

**Store icon:** `store/icon-128.png`

**Screenshots, in this order:** `store/screenshot-1.jpg`, `store/screenshot-2.jpg`, `store/screenshot-3.jpg`

**Small promo tile:** `store/promo-small.jpg`

**Marquee promo tile, video, official URL:** empty

**Homepage URL**

```
https://github.com/iamejaaz/alter-github-notifier
```

**Support URL**

```
https://github.com/iamejaaz/alter-github-notifier/issues
```

**Mature content:** off

## Privacy

**Single purpose**

```
Shows the number of unread GitHub notifications as a badge on the toolbar icon. Once a minute the extension loads the user's own GitHub notifications page (https://github.com/notifications?query=is%3Aunread) inside the browser, with the GitHub sign-in the browser already has, and reads the unread number from that page. A click on the icon is a shortcut to the user's notifications: it opens https://github.com/notifications, or goes to the notifications tab that is already open and reloads it. When the user is signed out of GitHub, the click opens the GitHub sign-in page. When the user has turned off the extension's site access to github.com, the click opens the extension's own details page in the browser, where the access can be turned on. The extension does nothing else. It has no popup, no options page and no content scripts, and it sends no data to the developer or to anyone else.
```

**Why `alarms`**

```
The extension checks the unread count once a minute. The browser stops the service worker between checks, so an alarm is needed to wake it for the next check. After a failed check the same alarm is set to the time of the next try: 30 seconds after a first connection or server error, and up to 5 minutes after repeated failures or when the page cannot be read. When GitHub asks to slow down (HTTP 429), it is set to the time GitHub gives, at least 1 minute and at most 1 hour.
```

**Why `storage`**

```
chrome.storage.local keeps the result of the last check: the unread count (with a mark when GitHub shows it as a lower limit such as "99+") and the time it was read, the status (with the HTTP error code or the reason when a check failed), the times of the last and next check and the number of failed tries. The badge is drawn from this when the service worker starts again. chrome.storage.session keeps the ids of open GitHub notifications tabs and of their windows until the browser closes. Nothing else is stored. Nothing is synced or sent anywhere.
```

**Why the host permission `https://github.com/*`**

```
Used on github.com only, for two things. First, the service worker requests https://github.com/notifications?query=is%3Aunread with the user's existing GitHub sign-in and reads the unread number from that page. This is the only network request the extension makes. The browser attaches the sign-in cookies itself. The extension has no cookies permission and cannot read them. Second, the extension looks at the address of open github.com tabs, so a click on the icon goes to the notifications or sign-in tab that is already open, and so the count is checked again when the user opens or leaves the notifications tab. Chrome ignores the path in a host permission, so it cannot be limited to /notifications. No content script is injected and no page content is changed.
```

**Remote code:** No, I am not using remote code.

**Data usage:** tick **Website content** only. The extension reads the text of the user's notifications page, and the store counts data that is only handled inside the browser.

**Certifications:** all three are true for this extension: it does not sell user data, it does not use or transfer it for anything outside the single purpose, and it does not use it for creditworthiness or lending.

**Privacy policy URL**

```
https://github.com/iamejaaz/alter-github-notifier/blob/main/PRIVACY.md
```

## Distribution

**Payments:** Free

**Visibility:** Public

**Regions:** All regions

## Test instructions

The field takes 500 characters. Leave Username and Password empty.

```
No test account is needed. Any GitHub account works. Use a normal window, not Incognito.
1. Pin "Alter GitHub Notifier" from the puzzle menu. The number shows on that icon.
2. If the icon shows "!", you are signed out. Click it and sign in to GitHub.
3. Open https://github.com/notifications. About 2 seconds later the icon shows the unread count in blue.
4. Nothing unread means no badge. The tooltip then says "No unread GitHub notifications".
5. Click the icon. It goes to the notifications tab.
```

## Images

`npm run store` renders the screenshots, the promo tile and the store icon into `store/`. They are drawn from the real icon and the badge colours in `extension/lib/badge.js`. Render them again when the icon, a badge or the click behaviour changes.
