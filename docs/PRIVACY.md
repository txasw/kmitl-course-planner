# Privacy policy

Effective date: 2026-11-29.

This policy covers the KCP: Course Planner for KMITL browser extension, its project site,
and the web version (Beta) at https://kcp.cecs.sh/app/. It is the privacy policy linked
from the Chrome Web Store and Firefox Add-ons listings and from the project site, and it
is published at https://github.com/txasw/kmitl-course-planner/blob/main/docs/PRIVACY.md.

The extension stores your plans and settings only in your browser. It has no account, no
server of its own, and no analytics or telemetry, and it loads no remote scripts or fonts.
Its only network traffic is read only requests for public course data to the KMITL
services described below.

The web version also stores your plans and settings only in your browser and has no
account and no analytics or telemetry. Its course data requests go to a forwarding service
on the project site, described under Web version (Beta), which passes them on to the same
KMITL services.

KCP: Course Planner for KMITL is an independent student project. It is not affiliated
with, sponsored by, or endorsed by King Mongkut's Institute of Technology Ladkrabang
(KMITL).

## Network requests

The extension contacts only two KMITL services, the same public endpoints the registration
site calls:

- https://regis.reg.kmitl.ac.th for course search results and the current registration
  term.
- https://api.reg.kmitl.ac.th for the faculty, department, curriculum, and subject
  category lists.

Requests are made only when you open the planner, run or refresh a search, or open a saved
plan, which is then checked against the current course data. There is no background
polling. A request carries only the search you chose, such as the term, the faculty, the
curriculum, or a subject id. As with any web request, those servers also receive your IP
address and basic browser details. KCP never signs in, never reads your KMITL login, and
never sends your plans anywhere.

On the registration pages, pre registration and registration, KCP sends one request of its
own: when the site has put out a version of its app script that KCP has not checked before,
KCP downloads that public script file once, in the background, to compare the parts each
page relies on with the versions KCP was tested with on that page. The request carries no
cookie and nothing about you, only the file name the page itself loaded, and the browser
answers it from its own cache when it already holds that file. KCP keeps the result, so
each new version is downloaded at most once per browser; a download that fails is tried
again only on a visit an hour later. Otherwise KCP shows your plan from what
it has stored, makes a request only when you search or check, and does not retry a request
that fails there, so it adds little load while registration is busy. Of the page address, KCP reads only which page is open and, on the
course search result page, the search shown there. It keeps nothing else the address
carries.

On those two pages the Planner button opens the registration helper, a checklist of your
plan beside the page. It shows what KCP stored before: your plan and, when you prepared
for registration, the sections of your planned subjects. On the pre registration page, and
on the registration page before you first register, it also reads which of your planned
subjects the page lists, with their sections, what the
page says about them, the term, and the step you are on, so the checklist ticks itself.
It reads only these course facts, never your name or student id and never the text of a
message the page shows, keeps them in memory while the page is open, and stores, logs,
or sends none of them. Once you have registered, it reads on the registration page only that
the page shows your registered subjects, and the term. It does not read a version of the
page KCP was not tested with, unless the check above finds every part KCP relies on for
that page unchanged, or a page a staff member
opened on a student's behalf; for that it checks only whether
the page marks such a session. The marks you set in the checklist stay on your device.

On the pre registration page, and on the registration page before you first confirm, when
you press Add for me or Add all for me, KCP enters your planned subjects and sections into the page's own form for you to review, one
subject at a time, through the same subject id field, section lists, and Add button you
would use. It writes only the planned public subject id into the page, presses the page's
Acknowledged button only after it has shown you a prerequisite condition the page raised,
and stops at the first problem. The only request this causes is the page's own check of
each subject, the same one typing the id causes. It never presses Continue or Confirm,
never submits or confirms your registration, and does not fill on a version of the page it
was not tested with, unless the check above finds every part KCP relies on for that page
unchanged. Once you have registered, it never fills on the registration page,
since each change there takes effect at once. You can turn filling off in the helper. You review the list and
submit your registration yourself.

## Data storage

The extension keeps the following in the browser's extension storage on your device:

- Your saved plans. If saved plan data is ever unreadable, a copy is set aside on the
  device so you can export it.
- Cached public course data: the faculty, department, curriculum, and subject category
  lists, the current registration term, and recent course search results.
- Your interface preferences, such as the language and the display options.
- The last search on each search tab, so the form can restore it after a reload.
- Registration helper data: for each plan you prepared for registration, the public
  course data of every section of its subjects, read once when you pressed prepare, and
  the checklist marks you set yourself. If this data is ever unreadable, a copy is set
  aside on the device, as for plans.
- The fill setting: whether you turned filling off, and the script names of any version of
  the registration page on which KCP turned filling off for safety. These names are the
  same for every student.
- The page version check: for up to eight versions of the registration site's app script,
  the script's public file name and a fingerprint of each part KCP compares on each of the
  two registration pages, or that the file could not be read, or the time a download did
  not complete. These names and
  fingerprints are the same for every student.
- The date and version of the installation.
- The onboarding state: when the welcome message showed, when the panel first opened,
  whether you turned off the entry prompt beside the Planner button, and whether and when
  you finished or skipped the product tour.
- A short lived record of a tab the extension opened for you, kept in session storage so
  that tab can open the planner.

| Data                                                                         | Kept for                                                  |
| ---------------------------------------------------------------------------- | --------------------------------------------------------- |
| Saved plans                                                                  | Until you delete the plan or remove the extension         |
| A set aside copy of unreadable plan data                                     | Until you remove the extension                            |
| Faculty, department, curriculum, and category lists, and the current term    | Used for up to 24 hours, then fetched again               |
| Course search results                                                        | Used for up to 10 minutes, then fetched again             |
| Preferences, last search per tab, install date and version, onboarding state | Until changed or until you remove the extension           |
| Registration helper data and checklist marks                                 | Kept for your 12 most recent plans, used for 7 days       |
| The fill setting                                                             | Until changed or until you remove the extension           |
| The page version check                                                       | Kept for the eight most recent versions of the page       |
| Record of a tab KCP opened for you (session storage)                         | At most one minute, and cleared when the browser restarts |

None of this data is uploaded anywhere.

## Deleting your data

Delete a single plan from the plan menu. Removing the extension deletes everything it
stored, because the browser clears an extension's storage when the extension is removed.
Images, plan JSON files, and copied text are created only when you ask for them. They go
where you choose, and KCP keeps no copy.

## First run

When you install the extension, it opens the registration course search page,
https://regis.reg.kmitl.ac.th/#/teach_table_selector, in a new tab and shows a short
welcome there. This happens once, and only if the browser has granted access to both KMITL
sites. Updates of the extension or the browser open no tab.

## Toolbar icon and shortcut

Clicking the KCP icon in the browser toolbar or pressing Alt+Shift+P (Option+Shift+P on
macOS) opens the planner. On a registration page it opens in that tab. On any other tab,
KCP opens the registration search page with the planner, or brings forward the tab it
opened for you within the last minute. It does this only when you ask. On Firefox, the
browser may ask at that moment for access to the two KMITL sites.

## Permissions

| Permission                                       | Why it is needed                                                                                                                                                           |
| ------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `storage`                                        | Saves your plans, preferences, and onboarding state, and caches public course data so the planner opens quickly and your plans survive a reload.                           |
| Host access to `https://regis.reg.kmitl.ac.th/*` | Shows the planner on the registration site, reads the public course search results, and reads the current registration term that sets the default term of the search form. |
| Host access to `https://api.reg.kmitl.ac.th/*`   | Reads the public faculty, department, curriculum, and subject category lists.                                                                                              |

KCP does not request the tabs, history, scripting, or all sites permissions, so it cannot
read the address or the content of your other tabs. The toolbar icon and the keyboard
shortcut are manifest entries, not permissions. Opening or bringing forward the
registration tab uses browser functions that need no extra permission.

## Web version (Beta)

The web version at https://kcp.cecs.sh/app/ (Thai) and https://kcp.cecs.sh/app/en/
(English) runs the same planner in a web page, without the registration helper.

It keeps the following in this browser's storage for kcp.cecs.sh:

- Your saved plans. If saved plan data is ever unreadable, a copy is set aside in the same
  storage so you can export it.
- Cached public course data: the faculty, department, curriculum, and subject category
  lists, the current registration term, and recent course search results.
- Your interface preferences, such as the language and the display options.
- The last search on each search tab, so the form can restore it after a reload.
- The onboarding state: when the panel first opened, and whether and when you finished or
  skipped the product tour.
- When you closed the first visit notice, so it shows once.
- The version of the web app that last loaded in this browser, so a tab left open on an
  older version cannot overwrite what a newer version saved.

| Data                                                                           | Kept for                                         |
| ------------------------------------------------------------------------------ | ------------------------------------------------ |
| Saved plans                                                                    | Until you delete the plan or clear the site data |
| A set aside copy of unreadable plan data                                       | Until you clear the site data                    |
| Faculty, department, curriculum, and category lists, and the current term      | Used for up to 24 hours, then fetched again      |
| Course search results                                                          | Used for up to 10 minutes, then fetched again    |
| Preferences, last search per tab, onboarding state, notice record, app version | Until changed or until you clear the site data   |

None of this data is uploaded as it is stored. What searches and plan checks send, and what
the service that answers them keeps, is as follows.

- Searches, and the checks that run when you open a plan, send the search each entry came
  from, such as the term, the faculty, the curriculum, or a subject id, to
  https://kcp.cecs.sh/api. A plan check sends the searches of all its entries within a few
  seconds, so together they show which subjects or groups the plan contains. The plan
  file, its name, and your settings are not sent.
- A Cloudflare Worker at kcp.cecs.sh/api forwards only the listed public read requests to
  regis.reg.kmitl.ac.th and api.reg.kmitl.ac.th. It builds each request itself and copies
  no cookie or header from your browser. It sets no cookie. It has no logging of its own:
  Workers logs and invocation logs are off.
- It keeps copies of course data only, keyed by the search and shared between visitors,
  for up to one minute for search results and one day for the reference lists and the
  current term, in the Cloudflare data centre that served the request. A search that
  failed is remembered, by the search alone, for 15 seconds.
- Cloudflare receives your IP address to deliver the site, under its own privacy policy.
  The Worker uses a salted hash of it as the key of a short rate limit counter and stores
  no address.
- A Cloudflare rule refuses requests to kcp.cecs.sh/api that do not come from the web
  version, such as requests from other sites, before they reach the Worker. A request it
  refuses can appear in the site owner's Cloudflare security log with the sender's IP
  address, browser details such as the user agent, the country and network it came from,
  and the requested address, including the search. Requests from the web version itself
  are not refused by that rule.
- KMITL receives each forwarded request from Cloudflare with a header that names the
  cecs.sh domain. KCP does not pass your address on. Until a test confirms that no address
  header is added on the way, KMITL may receive your IP address.
- Your browser never contacts KMITL from the web version, except when you open the
  official timetable link, which opens the KMITL site in a new tab.
- Clearing site data deletes your plans, and some browsers, Safari among them, can delete
  them after a period without a visit. Export a plan to keep a copy. On a shared computer,
  delete your plans before you leave, or use a private window.
- The web version has no account, no analytics, no registration helper, and no
  diagnostics, and it never runs on the KMITL site.

## Website

The project site at https://kcp.cecs.sh/ (Thai) and https://kcp.cecs.sh/en/ (English) is a
static site served by Cloudflare; its one service, at https://kcp.cecs.sh/api, is the
forwarding service of the web version described above. The site sets no cookies, runs no
analytics or tracking, and loads its fonts, styles, scripts, and images only from its own
address, which its Content Security Policy enforces. Cloudflare receives each request,
including your IP address, in order to deliver and protect the site, under the Cloudflare
privacy policy at https://www.cloudflare.com/privacypolicy/. The project adds no logging
of its own. It sees the aggregate traffic counts that Cloudflare shows every site owner,
and, for requests to kcp.cecs.sh/api that the rule above refuses, the security log entry
with the sender's IP address, browser details, the country and network, and the requested
address. Links to the stores and to GitHub lead to sites with their own privacy policies.

## Diagnostics

Development builds of the extension include a diagnostics view for catching changes in the
course data during development. It exists only in the development flavor, never in the
published extension, and any report it produces stays on your device. The web version has
no diagnostics flavor.

## Changes to this policy

Changes to this policy are published in this file and recorded in the repository history,
and the effective date above changes with them. A change that would collect new data is
described here before it ships.

## Contact

Open an issue at https://github.com/txasw/kmitl-course-planner/issues. For a matter you
would rather not raise in public, use the contact details on the maintainer's GitHub
profile at https://github.com/txasw.
