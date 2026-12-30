# Privacy policy

Alter GitHub Notifier shows your unread GitHub notification count on the browser toolbar. This page says what it reads, what it keeps and what it shares.

## What it reads

- Once a minute it loads `https://github.com/notifications?query=is%3Aunread` inside your browser, with the GitHub sign-in your browser already has. It does the same when the browser starts and about 2 seconds after you open or leave your notifications tab. From that page it reads the unread number and whether you are signed in. The page also holds your GitHub username, your notification titles and repository names. Of these, the extension only checks whether a username is present, to know that you are signed in. It keeps none of them.
- It looks at the address of open github.com tabs to find your notifications tab or the sign-in tab, and to check the count again when you open or leave the notifications tab.
- It cannot read your GitHub password or your cookies. When it loads that page, the browser adds your sign-in by itself.

It uses what it reads only to show the count on the toolbar icon and to open the right tab.

## What it keeps

- The unread count, the result of the last check, the times of the last and next check and the number of failed tries.
- Until the browser closes: the ID numbers that the browser gives to your open notifications tabs and to their windows.

All of it stays in the extension's storage in your browser. Removing the extension deletes this data. The extension never stores your username, notification titles, repository names or addresses of pages you visit.

## What it shares

Nothing. No data goes to the developer or to anyone else. Nothing is sold and nothing is used for ads. There are no analytics, no tracking and no third party code. Its only network request is the one to github.com described above.

## Chrome Web Store

The use of data by this extension follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/policies), including the Limited Use requirements.

## Questions

Open an issue at https://github.com/iamejaaz/alter-github-notifier/issues.
