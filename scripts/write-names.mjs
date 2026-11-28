// The host's registration writes, and the methods and dialogs that lead to them. KCP never
// registers on the student's behalf and never needs these names, so the source scan and
// the web build guard both treat any match as a defect, in the style of the debug canary
// check. One list serves both, so the two checks cannot drift apart.
export const WRITE_NAMES = Object.freeze([
  'regis-pre-regis',
  'regis-add',
  'regis-change',
  'regis-withdraw',
  'regis-maintain-and-drop',
  'cancel-queue',
  'function=regis',
  'regisPreRegis',
  'submit_2',
  'confirm_pre_regis_dialog',
  'confirm_regis_dialog',
]);
