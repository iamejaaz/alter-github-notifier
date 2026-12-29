const USER = 'octo-example';

const REPOS = ['example-org/widgets', 'example-org/gadgets', 'sample-labs/toolkit'];

const SUBJECTS = [
  'Fix flaky date parsing in the importer',
  'Add retry to the upload worker',
  'Docs: explain the sandbox flag',
  'Bump lint rules to the 2026 preset',
  'Crash when the config file is empty',
];

function head(title, user) {
  return `<!DOCTYPE html>
<html lang="en" data-color-mode="auto">
<head>
  <meta charset="utf-8">
  <title>${title}</title>
  <meta name="route-pattern" content="/notifications(.:format)" data-turbo-transient>
  <meta name="user-login" content="${user}">
  <meta name="viewport" content="width=device-width">
  <style>body{font:14px system-ui;margin:0}.side{float:left;width:240px;padding:16px}.main{margin-left:272px;padding:16px}li{list-style:none}</style>
</head>`;
}

const HEADER = `
  <header class="AppHeader">
    <a href="/notifications" aria-label="Notifications" class="prc-Button-ButtonBase appHeaderButton"><svg aria-hidden="true" height="16" width="16"></svg></a>
    <nav aria-label="Breadcrumbs"><a href="/notifications" class="contextCrumb prc-Breadcrumbs-Item">Notifications</a></nav>
  </header>`;

function sideItem(label, href, count, active = false, counterClass = 'count text-normal') {
  const counter = count === null ? '' : `\n              <span class="${counterClass}">${count}</span>`;
  return `
      <li class="ActionListItem${active ? ' ActionListItem--navActive' : ''}">
        <a id="item-${label.toLowerCase().replace(/\W+/g, '-')}" href="${href}" class="ActionListContent ActionListContent--visual16">
          <span class="ActionListItem-visual ActionListItem-visual--leading"><svg aria-hidden="true" height="16" width="16"></svg></span>
          <span class="ActionListItem-label">
            <div class="d-flex flex-justify-between">
              ${label}${counter}
            </div>
          </span>
        </a>
      </li>`;
}

function sidebar(unreadLabel) {
  return `
  <div class="side">
    <nav aria-label="Notifications">
      <ul class="ActionListWrap">${sideItem('Inbox', '/notifications', unreadLabel, true)}${sideItem('Saved', '/notifications?query=is%3Asaved', null)}${sideItem('Done', '/notifications?query=is%3Adone', null)}
      </ul>
      <ul class="js-notification-mobile-filters ActionListWrap">${sideItem('Assigned', '/notifications?query=reason%3Aassign', null)}${sideItem('Participating', '/notifications?query=reason%3Aparticipating', unreadLabel === null ? null : '3')}${sideItem('Review requested', '/notifications?query=reason%3Areview-requested', null)}
      </ul>
    </nav>
    <nav aria-label="Notifications, narrow" class="d-md-none">
      <ul class="ActionListWrap">${sideItem('Inbox', '/notifications', unreadLabel, true, 'Counter')}
      </ul>
    </nav>
  </div>`;
}

function item(index, padding) {
  const repo = REPOS[index % REPOS.length];
  const subject = SUBJECTS[index % SUBJECTS.length];
  return `
        <li class="notifications-list-item d-flex flex-items-center notification-unread js-notifications-list-item" data-notification-id="NT_example${index}">
          <a class="notification-list-item-link" href="/${repo}/pull/${100 + index}">
            <p class="markdown-title">${subject}</p>
            <span class="f6">${repo} #${100 + index}</span>
          </a>
          <span class="f6 mr-2 px-2 flex-shrink-0">+${(index % 9) + 1}</span>
          <template>${'x'.repeat(padding)}</template>
        </li>`;
}

function list(total, totalLabel, shown, padding) {
  const items = Array.from({ length: shown }, (_, index) => item(index, padding)).join('');
  return `
    <div class="js-check-all-container">
      <div class="Box-header d-flex">
        <span class="js-count-selected-text">0</span> selected
        <button type="button" class="d-none d-sm-block js-notifications-mark-all tmp-ml-3 btn-link f6">Select all ${totalLabel} notifications</button>
      </div>
      <div class="js-notifications-group Box">
        <ul>${items}
        </ul>
        <div class="Box-footer mt-0 p-2 js-notifications-group-view-all">
          <a class="d-block width-full color-bg-default text-center h6" href="/notifications?query=is%3Aunread+repo%3A${REPOS[0]}">View all ${total} notifications</a>
        </div>
      </div>
    </div>`;
}

const BLANK = `
    <div class="js-notifications-list js-socket-channel js-notifications-blankslate">
      <div class="blankslate blankslate-spacious color-bg-default rounded-2">
        <svg aria-hidden="true" height="24" width="24" class="octicon octicon-search blankslate-icon"></svg>
        <h3 class="blankslate-heading">No results</h3>
        <p class="blankslate-description">No notifications match this search.</p>
      </div>
    </div>`;

const PAGINATOR = `
    <div class="js-notifications-list-paginator-counts"></div>`;

export function notificationsPage(unread, { label = unread.toLocaleString('en-US'), padding = 0, withSidebar = true } = {}) {
  const side = withSidebar ? sidebar(unread === 0 ? null : label) : '';
  const main = unread === 0 ? BLANK : list(unread, label, Math.min(unread, 25), padding);
  return `${head('Notifications', USER)}
<body class="logged-in env-production">${HEADER}${side}
  <div class="main">${main}${PAGINATOR}
  </div>
</body>
</html>
`;
}

export function inboxCounterMissingPage(unread) {
  return notificationsPage(unread).replace(/\n\s*<span class="(?:count text-normal|Counter)">[^<]*<\/span>/g, '');
}

export function noTotalsPage(unread) {
  return inboxCounterMissingPage(unread).replace(/<button[^>]*js-notifications-mark-all[\s\S]*?<\/button>/, '');
}

export function zeroWithoutSidebarPage() {
  return notificationsPage(0, { withSidebar: false });
}

export function zeroCounterPage() {
  return notificationsPage(0).replace(
    /(Inbox)(\s*<\/div>)/,
    '$1\n              <span class="count text-normal">0</span>$2',
  );
}

export function changedPage() {
  return `${head('Notifications', USER)}
<body class="logged-in env-production">
  <react-app app-name="inbox-next">
    <script type="application/json" data-target="react-app.embeddedData">{"payload":{"view":"inbox","threads":[{"id":"NT_example1","subject":"${SUBJECTS[0]}"}]}}</script>
    <div data-target="react-app.reactRoot"><h1>Inbox</h1><ul><li class="thread-row">${SUBJECTS[0]}</li></ul></div>
  </react-app>
</body>
</html>
`;
}

export function loginPage(returnTo = '') {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Sign in to GitHub</title>
  <meta name="user-login" content="">
</head>
<body class="logged-out env-production session-authentication">
  <main>
    <h1>Sign in to GitHub</h1>
    <form action="/session" accept-charset="UTF-8" method="post">
      <input type="hidden" name="return_to" value="${returnTo}">
      <label for="login_field">Username or email address</label>
      <input type="text" name="login" id="login_field" autocomplete="username">
      <label for="password">Password</label>
      <input type="password" name="password" id="password" autocomplete="current-password">
      <input type="submit" name="commit" value="Sign in">
    </form>
  </main>
</body>
</html>
`;
}

export function otherPage(title) {
  return `${head(title, USER)}
<body class="logged-in env-production"><main><h1>${title}</h1></main></body>
</html>
`;
}
