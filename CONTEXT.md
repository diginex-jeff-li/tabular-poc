# Bulk Invite

Admins invite many users at once by building an invite draft in the grid (typed, pasted, imported from Excel, or edited by an AI agent) and sending it when every row is ready.

## Language

**Invite draft**:
The set of rows on the bulk invite page that have not been sent yet.
_Avoid_: batch, upload, sheet

**Invite template**:
The columns and rules every invite row follows; the grid, the Excel template, header matching and the agent's rules are all built from it.
_Avoid_: schema, form, column config

**Draft row**:
One row of the invite draft; each cell holds any text, and the row has exactly the template's columns.
_Avoid_: raw row, staging row

**Ready row**:
A draft row that passes every send check: format, a role and groups the inviter may assign, unique email in the draft, and no existing account or pending invitation (the server's answer for the email). The server checks every row again at send, as the signed-in profile, and refuses the whole send if any row fails.
_Avoid_: valid row, clean row

**Invitation**:
What a send stores on the server for each ready row: the email, names, role and groups, who invited, and the status `PENDING`. A send stores all of its rows or none. No email is sent. Sent rows leave the invite draft (a row edited while the send was in flight stays, as a change still to send). An email with a pending invitation can't be invited again.
_Avoid_: invite, sent email

**Needs review**:
A draft row whose text could not be sorted into columns without guessing, so a person or the agent must decide.
_Avoid_: ambiguous, flagged

**Agent proposed**:
A needs-review row the agent has resolved; it blocks sending until a person confirms or edits it.
_Avoid_: AI-fixed, auto-resolved

**Unmapped table**:
A pasted or imported table held outside the invite draft because its columns could not be matched to the template's columns.
_Avoid_: staging, raw paste

**Column mapping**:
Which column of a pasted or imported table fills which template column, or is ignored.
_Avoid_: header map, field map

**Vocabulary**:
The role and group names an invite draft works with, loaded from the server for the signed-in profile. It holds two lists: the known names (every role and group that exists), which decide how a pasted line splits into columns, and the assignable choices (what this inviter may grant), which the grid's choices, the Excel template, the agent tools and the ready-row check offer and enforce. A known name that is not assignable makes its row not ready; it is never dropped.
_Avoid_: options, lookup lists, enums
