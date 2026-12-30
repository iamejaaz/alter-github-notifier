# Chrome Web Store listing

Everything that goes into the developer dashboard for this extension. Change a text here first, then in the dashboard, so the two stay the same.

The name, the short summary, the version and the icons inside the package come from `extension/manifest.json`. The dashboard cannot edit them. A change needs a new ZIP with a higher version.

## Package

Upload `alter-github-notifier.zip` from the [latest release](https://github.com/iamejaaz/alter-github-notifier/releases/latest).

## Store listing

**Description**

```
Shows your unread GitHub notification count as a number on the toolbar icon. A click opens your notifications.

There is nothing to set up: no token, no extra account, no server. You only need to be signed in to github.com in this browser.

What it does
• Shows the unread count on the icon. No number means nothing is unread.
• A click opens your notifications. If they are already open in a tab, the click goes to that tab and reloads it.
• Checks once a minute, when the browser starts, and about 2 seconds after you open or leave that tab.
• Shows "!" when you are signed out. A click then opens the sign-in page.
• Shows "off" with no connection and "?" when the count could not be read. It never shows zero when it does not know.

What it reads and keeps
• Once a minute it loads your own notifications page inside your browser, with the sign-in your browser already has, and reads the unread number from it.
• It looks at the address of open tabs on that site, to find the tab it should go to.
• It keeps the count and the check times in this browser only.
• It sends nothing to the developer or to anyone else. No analytics, no tracking, no remote code.

Open source under the MIT licence: https://github.com/iamejaaz/alter-github-notifier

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
Shows the number of unread GitHub notifications as a badge on the toolbar icon. Once a minute the extension loads the user's own GitHub notifications page (https://github.com/notifications?query=is%3Aunread) inside the browser, with the GitHub sign-in the browser already has, and reads the unread number from that page. A click on the icon is a shortcut to that list: it opens the notifications page, or goes to the notifications tab that is already open. When the user is signed out of GitHub, the click opens the GitHub sign-in page. The extension does nothing else. It has no popup, no options page and no content scripts, and it sends no data to the developer or to anyone else.
```

**Why `alarms`**

```
The extension checks the unread count once a minute. The browser stops the service worker between checks, so an alarm is needed to wake it for the next check. When a check fails or GitHub asks to slow down, the same alarm is set to a later time.
```

**Why `storage`**

```
chrome.storage.local keeps the result of the last check: the unread count, the status (with the HTTP error code or the reason when a check failed), the times of the last and next check and the number of failed tries. The badge is drawn from this when the service worker starts again. chrome.storage.session keeps the ids of open GitHub notifications tabs and of their windows until the browser closes. Nothing else is stored. Nothing is synced or sent anywhere.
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

```
No account from the developer is needed. Any GitHub account works.

1. In the same browser profile, sign in to https://github.com with any GitHub account.
2. Wait a few seconds. The toolbar icon shows the number of unread notifications in blue. No number means there are none unread.
3. Click the icon. The notifications page opens.

Signed out of GitHub, the icon shows "!" and a click opens the GitHub sign-in page.
```

## Images

`npm run store` renders the screenshots, the promo tile and the store icon into `store/`. They are drawn from the real icon and the badge colours in `extension/lib/badge.js`. Render them again when the icon, a badge or the click behaviour changes.
