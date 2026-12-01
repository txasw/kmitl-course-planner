# 81. Student initiated fill on the regular registration page

Status: Accepted
Date: 2026-11-30

Builds on ADR-0076, the registration helper companion, ADR-0077, the read only observer, ADR-0078,
student initiated fill, and ADR-0079, the function level host check, and keeps ADR-0075, quiet
mode, as it is. Reviewed against rule 5, zero trust of external data, and rule 6 as the owner
amended it on 2026-11-23, which lets the observer and fill reach `#/registration` once an ADR
records a read only live inspection the owner approved. This is that record.

## Context

Regular registration opened on 2026-11-30 at 08:30 and closes on 2026-12-04 at 16:30. Until now
KCP stayed at L0 on `#/registration`: the helper showed the checklist and the student typed every
subject id by hand, while the same student had Add for me on pre registration a week before.

On 2026-11-30 the owner approved, after a read only live inspection that day, extending Add for me
to `#/registration` in one state only: before the student's first confirm, while the page shows
the host's RegisAddSubject card (page state REGIS). KCP must never act once the page shows the
registered summary (page state SUMMARY_REGIS, the RegisComplete component with its add, change,
and withdraw area and its queue panel), because there each add, change, withdrawal, or queue
cancellation is sent the moment it is confirmed and cannot be undone.

## The inspection

**What was read.** The live page was looked at in the REGIS state, read only: the route title,
the term subtitle, the stepper, the add card's heading, table headers, add row colour, credit
lines, and buttons with their colours, and the sections below the card. Nothing on the page was
pressed, typed, or selected, KCP sent nothing, and the student's id and name in the panel header
were neither recorded nor read. The app script the page loaded, `app.007fff85.js` beside
`chunk-vendors.7ab4925e.js`, was saved and read as text by four independent passes over a
formatted copy, with no request to any KMITL host and nothing of it run. Neither the script nor
any copy of the page is committed.

**The live page.** The route card is titled ลงทะเบียนเรียน ระดับปริญญาตรี with the term, 2 / 2569,
under it. The stepper reads เริ่มต้น, เลือกรายวิชา, and เสร็จสิ้น with the second step active. The
add card is headed รายการวิชาที่ต้องการลงทะเบียน with no (ล่วงหน้า) span, its table headers read
ลบ, รหัสวิชา, ชื่อวิชา, หน่วยกิต, กลุ่ม, the class and exam time, รับ, and ลง, its add row is the
pending colour, its credit lines give the range the student may take, 9 to 22 credits, and the
total chosen, 0, and it
ends with the green เพิ่ม and the deep orange ดำเนินการต่อ. Below them sit the subjects the student
is eligible for, the subjects in the queue with a button that lists the earlier queue, and the
curriculum pattern table, whose small arrow buttons copy a subject id into the add field.

**The script.** The `/registration` route renders Registration, whose RegistrationPanel holds the
shared stepper, the header row with the term, and RegisAddSubject in the REGIS state or
RegisComplete in the SUMMARY_REGIS state; the officer only RegisMD never renders for a student.
RegisAddSubject is a near copy of the pre registration add card: the same table and header
classes, the same subject id field, which sends the one eligibility read when it holds exactly 8
characters, the same section and practice selects, which check a clash locally and send nothing,
the same local Add, labelled เพิ่ม and Add, which only pushes onto the page's own list, the same
Continue, which only opens the confirm dialog, and the same grade not announced dialog with its
one acknowledgement, which only closes it. It differs in its heading, which has no span; its seat
cells, which read other fields; a cooperative course guard that can refuse a local add with a
toast in the same refusal grammar; rows that turn red after a submit failed; and its confirm
dialog, titled การลงทะเบียนปกติสามารถลงได้ครั้งเดียว in Thai and with the matching regular
registration sentence in English, whose confirm sends the one regular registration write with the
whole list.

RegisComplete shows the registered list under รายการวิชาที่ลงทะเบียน with no span, and, during the
add and change or withdraw periods, the add, change, and withdraw area and the queue panel. The
area's เพิ่ม, เปลี่ยน, and ถอน open its panel, its continue is light blue and reads Continuous in
English, and its confirm dialog, titled ยืนยันการทำรายการ and Confirmation, sends an add, a change,
or a withdrawal for one subject at once. The queue panel's ยกเลิกคิว opens a dialog whose confirm
cancels a queue place at once.

**Hazards.** The confirm of the add, change, and withdraw area carries the same classes as the
local Add, green and white text, so no control may ever be resolved by its class. The host's
period mixin reads the registration periods every 60 seconds, on a window focus, and on a
visibility change, and a changed answer, or a successful registration, can swap RegisAddSubject
for RegisComplete inside the same panel with no navigation.

## Decision

**Scope.** On `#/registration` the observer reads and fill acts only on the add card of the REGIS
state, through the same five allowlisted controls as on pre registration: the subject id field,
the section and practice selects with their options, the local Add, and the single
acknowledgement of the grade not announced dialog. Everything ADR-0078 forbids forever stays
forbidden: KCP never presses ดำเนินการต่อ, any confirm, ยืนยัน, ยกเลิกคิว, เปลี่ยน, ถอน, or anything
of the summary, and never calls a registration write endpoint.

**A build list of its own.** The observer and fill run on `#/registration` only on an exact pair of
script names in `REGISTRATION_TESTED_BUILDS` in `lib/regis/hostContract.ts`, today `app.007fff85.js`
beside `chunk-vendors.7ab4925e.js`, and only when the page's one app and one vendor script are that
pair. Any other build is untested there, with the untested build sentence. The host check never runs
on this page, so the build is never checking there, and a verdict the check gave on pre registration
in the same document does not carry over. (Superseded by the amendment of 2026-12-01, trust by the
registration features.) The gate takes the page it is asked about (`lib/regis/hostBuild.ts`), and an
observer turned off for an untested build on one page reads the next page anew. The same
`app.007fff85.js` reads as the recorded `app.a1e43722.js` part for part by
`scripts/host-fingerprint.mjs`, so it joins the pre registration list and recorded table too.

**Recognition.** The reader and every resolver take the page they read. On pre registration the
add card still needs the (ล่วงหน้า) span; on regular registration it needs a heading with no
element in it, so neither page's card reads as the other's. On regular registration anything of
the summary on the page, its registered heading, a button labelled เปลี่ยน, ถอน, Withdraw,
Continuous, ยกเลิกคิว, Cancel the queue, or the transactions label, a light blue darken 3 button,
or a second continue, makes the reading the summary alone, with the term the header shows: the
observer waits there, taking no strike, nothing in it is projected, and no resolver finds an add
card. The local Add is still resolved only by structure inside the recognised add card: the
first button of the block after its table, labelled Add, with the deep orange Continue after the
block, and now also with the subject id field in the add row of that card. The green confirm of
the summary can therefore never be taken for it, whatever classes it carries.

**The confirm dialog.** The regular registration confirm title and the title of the area's
confirm dialog join the confirm dialog labels in both languages, so a run stops the moment either
shows, as it does on pre registration.

**A swap under a run.** The engine ends a run at the first reading that finds the summary, as a
panel that left, and the actuator checks for the summary again in the same task as each event.

**The helper.** Add for me, Add all, the fill switch, and Check again show on both pages. On the
registered summary Add for me has a reason of its own, read before every reason but another page:
KCP does not add there, since each add or change there takes effect at once, and the student checks
the registered subjects in the page's own list. The checklist keeps the last statuses shown in this
visit there, as on a page that cannot be read, and shows no hand off line, so it never reads a
subject the student just registered as still to add. The other page sentence names both pages, the hand off line
names regular registration there, and the helper waits for the first reading and the page term
there as on pre registration. The term line says KCP does not read the page when the build was not
tested for that page or in a staff session.

**Quiet mode.** Unchanged. On `#/registration` KCP sends no request of its own, the host check
included, and the prepare action stays refused there. (Superseded by the amendment of 2026-12-01,
trust by the registration features. Prepare from the helper's own press runs there since ADR-0076,
amendment of 2026-12-01.) The only request a fill run causes is the page's own
eligibility read, as on pre registration, and the tripwire counts it the same way.

## Alternatives

- **Acting in the add, change, and withdraw area of the summary.** Rejected. Each confirm there is
  a write that takes effect at once and cannot be undone, the area has no local list to review
  before sending, and its confirm shares the local Add's classes.
- **The host check on `#/registration`.** Rejected. The fingerprint's parts cover the
  PreRegistration route and its components, not Registration, RegisAddSubject, or RegisComplete, so
  a match would say nothing about this page, and the request would break quiet mode on the busiest
  page of the term. Adding registration parts to the fingerprint is left for a later review.
  (Superseded by the amendment of 2026-12-01, trust by the registration features.)
- **The pre registration list on `#/registration`.** Rejected for the same reason: those builds
  were compared on the pre registration route only.
- **Recognising the add card by the stepper, by colour, or with the span optional.** Rejected. A
  heading rule per page keeps either page's markup from passing as the other's, and colour is
  shared with the summary's confirm.
- **Reading the summary's results into the checklist.** Not done. Nothing in it is needed to fill,
  its grammar differs from the pre registration result card, and it would widen what KCP reads on
  the page where every control writes.

## Consequences

- A student on regular registration before the first confirm gets Add for me and Add all on the
  tested build; the student still reviews the page's list and presses ดำเนินการต่อ and the confirm
  themselves.
- Once registered, the helper says why it does not add and points to the page's own registered
  list. The checklist keeps the statuses last shown in this visit, since the summary is not read;
  a summary opened in a new visit shows each subject as still to add, with the same reason beside
  Add for me.
- Any redeploy of the app script turns fill and the observer off on `#/registration` until a review
  adds the new pair to the list, since no check runs there. (Superseded by the amendment of
  2026-12-01, trust by the registration features.)
- The observer health is now kept per page for an untested build, so moving between the two pages
  inside one document reads each anew.

## Tests

Unit tests cover the gate per page (the tested pair, every other pair untested, never checking, a
verdict that does not carry, the latch, no companion page), the reader on the replica rendered as
the regular page (the add card, its dialogs, the summary with its term and each summary control
alone, each page's markup read as the other), the observer health and store on the summary, the
resolvers and the actuator on that page (the field, the selects, the Add, nothing on the summary in
either layout, the area's green confirm never taken for the Add, a handle gone stale once anything
of the summary shows), the engine filling there, stopping when the summary replaces the add card at
the wait, choose, and add steps, starting nothing on the summary, and stopping at the regular
confirm dialog, the run gate per route, the denylist labels of the summary and queue panel, the
block order, and the helper copy. The debug specs serve the tested regular build: Add for me fills
the add card and presses nothing else, the summary gets its reason, an untested build reads nothing,
and no request, the host check included, is sent in any case. (Superseded by the amendment of
2026-12-01, trust by the registration features.)

## Revisit triggers

The host redeploys its app or vendor script, the regular registration route changes its panels or
states, the owner asks for the add, change, and withdraw period, or the fingerprint gains parts for
the Registration route.

## Amendment, 2026-12-01: the redeploy app.5c472c25

The host redeployed its app script on 2026-12-01 at 04:14 GMT beside the same vendor script, so
both pages read the build as untested and Add for me turned itself off, as designed. The script was
saved once and compared with `app.007fff85.js` with its minified names normalised and by the host
check's parts. The redeploy added a print action to the student payment page, a department column
to a staff payment table, and a fallback for an empty or failed answer to the subject lookup that
only the RegisX pages call, and dropped a required rule from a staff configuration field.
`PreRegisAddSubject` and `RegisAddSubject` still call the unchanged lookup, and every component,
host label, and write endpoint reference KCP depends on reads the same. The pair joins both tested
lists, and its fingerprint joins `fingerprint/recorded.ts` as an entry of its own, since the five
parts that hold the shared API client class read differently for that one method.

## Amendment, 2026-12-01: trust by the registration features, not the build name

**Context.** The decision above trusts a build on `#/registration` only by its exact script names,
so every redeploy of the app script turns the observer and fill off on that page, including a
redeploy that changes only staff pages, as the redeploy of the same morning did. The owner ruled on
2026-12-01 not to block on the build name but to check the features KCP depends on there.

**Superseded.** This amendment replaces these statements above, each marked where it stands: that
the host check never runs on this page and the build is never checking there (A build list of its
own), that KCP sends no request of its own on `#/registration`, the host check included (Quiet
mode), the host check on `#/registration` as a rejected alternative, the consequence that any
redeploy turns fill off there, and the test that no request is sent there in any case.

**Decision.** The host check of ADR-0079 now runs on regular registration too, from a fingerprint
of that page's own parts:

- **The parts.** The Registration route, RegistrationPanel, RegisAddSubject with the grade not
  announced dialog inside it, RegisComplete, the AddChangeDelete area it renders, QueueTablePanel
  and QueueTable, which the add card and the summary render, and RegisMD, which the panel renders
  for the officer bypass, beside the parts both pages share: the header, the periods, the stepper,
  the flow chart, the pattern table, the subject dialog, the period check the route takes, the API
  client, every method that names a registration write endpoint, the store, the module setup with
  the route entries for `/registration`, and the labels. The labels part holds the value of every
  message key these parts name, which includes the regular registration confirm title, the title
  of the area's confirm dialog, and the summary controls the observer matches.
- **One verdict per page.** The worker fingerprints each page's parts on their own and compares
  each with the builds recorded for that page alone, so the verdict carries a result for pre
  registration and a result for regular registration. A build verified for one page is never
  trusted on the other. Checked against the saved bundles with `--prove`, an edit to a component
  only one page renders changes only that page's parts.
- **AddChangeDelete.** The host names two components AddChangeDelete, so the one the summary
  renders is found through the `components` option of RegisComplete, and its options must carry
  that name.
- **The API classes.** A part reads an API class with its constructor and only the methods it
  names, closed over the methods those name, and the request client class is a boundary like the
  store (`fingerprint/apiClasses.ts`). Read in full, the class every add card holds made eight
  registration parts read differently for the redeploy `app.5c472c25.js`, which changed only a
  lookup the RegisX pages call. A change to a method a page calls still changes that page's part;
  a change to a method no part names changes none, and `--prove` shows both on every saved bundle.
- **The route entries.** The setup reads every route entry the router may take for the page's
  path: one naming a page component, one whose path or alias is the path as the router compares
  it, without case and with no trailing slash, and one whose path or alias is not a fixed path or
  that has child routes, in table order. A new entry for `/registration` before or after the page's
  own, or an alias of it on another entry, is a change; a staff route added anywhere is not.
- **Recorded.** The fingerprint moves to version 6, and every saved bundle, the seven tested builds
  from `app.454d9e95.js` to `app.5c472c25.js`, was printed and proven again, so every entry of both
  pages is of version 6. `app.007fff85.js`, the saved `app.2ef67281.js`, and `app.5c472c25.js` read
  the same in every registration part and share one entry; on pre registration `app.5c472c25.js`
  joins the entry of `app.a1e43722.js`. The older builds were never tested on this page and have no
  registration entry. The worker's stored record moves to schema version 2, since a version 1
  entry kept one page alone, and a stored version 5 result is dropped and read again once.
  `REGISTRATION_TESTED_BUILDS` stays the fast path, which sends nothing.
- **The gate.** On `#/registration` the exact pair is tested at once. A pair beside a tested
  vendor script that is not that pair, one tested by name on pre registration included, is
  checking until the verdict for this build arrives, then tested only when the registration
  result is verified. Any other build is untested. The block order is unchanged: another page,
  then the registered summary, then checking or unavailable. A reply that is malformed, rejected,
  or later than 45 seconds reads as a check that could not run, so checking always ends untested.
- **The request.** The single host check request, a GET of the public app script once per build,
  kept in worker memory and storage, now also runs on `#/registration` (ADR-0075 amendment of the
  same date). A first read asks the browser cache first, since the name carries a hash of the
  content; a read an hour after a failed one asks the host past the cache, since the cache may
  hold the missing file or the page served in its place. Every other request KCP could start on
  its own there stays refused.

**Alternatives.** Keeping the exact name pair alone was rejected: it turns Add for me off on every
redeploy, the staff only ones included, for the whole time a review takes. Trusting the build by
DOM structure and labels alone, without the fingerprint, was rejected again: structure and labels
cannot see a host change in what a button means, such as an Add whose handler now sends a write.
Reading each API class in full was rejected: any change to any endpoint method, the staff ones
included, would still turn Add for me off on both pages.

**The quiet mode objection.** The decision above rejected the check here because the request would
break quiet mode on the busiest page of the term. That load does not reach the registration
service: the request is a GET of a static file from the host's script folder, never a registration
endpoint, made at most once per new build per browser and kept in storage, so a student who
returns or moves between the two pages sends nothing more. It is never sent for the exact
registration pair, nor beside a vendor script that was not tested, it makes one attempt with no
retry in the visit, and a failure waits an hour before a later visit tries again.

**Consequences.** A KMITL redeploy that leaves every registration part as recorded keeps Add for
me working on regular registration with one script read per new build per browser. A change to
any part of that page turns the observer and fill off there until a review records the build,
while pre registration follows its own result. The Revisit trigger above about registration parts
is met by this amendment.
