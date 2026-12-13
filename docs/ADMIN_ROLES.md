# Administrative roles: who can be made an Admin or Moderator

CampusCart decides who can be given the Admin or Moderator role internally. No e-mail
confirmation, OTP, Gmail check or outside verification service is used.

## The rule

An account can be given a role when all of these are true. The API checks them in
`assignStaffRole` (`server/lib/staff.ts`).

1. **An Admin grants it.** Only a signed-in Admin who is not banned can call
   `POST /api/admin/roles` or `POST /api/admin/users/:id/role`. Both routes sit behind
   `requireAdmin`. Moderators, sellers and buyers get 403, so nobody can verify or
   promote themselves.
2. **It is someone else's account.** An Admin can't change their own role
   (403 `SELF_ASSIGN`).
3. **The account already exists.** The Admin finds it by name or e-mail
   (`GET /api/admin/roles/candidates?q=`) and picks it by its id. Nothing is created
   (404 `NO_BUYER_ACCOUNT`), so a typo can't make a new account and duplicates can't
   happen.
4. **It is a real CampusCart sign-in.** The user has a sign-in record in the
   `account` collection, either an e-mail/password or a linked Google login. Accounts
   added any other way don't qualify.
5. **It is not banned.**

Whether the e-mail is confirmed (`emailVerified`) does not matter any more. Accounts
registered by hand with an e-mail and password can be made Admin or Moderator straight
away.

The search results show the Admin each account's name, e-mail, join date, sign-in
methods, store, current role and whether it is banned. The Admin can then make sure it
is the right person before confirming. No other private fields, such as student IDs,
phone numbers or passwords, are returned.

Every grant and removal is written to `staff_roles` (with who granted it) and
`admin_audit`, in the same transaction as the role change.

## After assignment

The same transaction stores one notification, with the id `staff-role-<userId>`, so
it is never duplicated. The user sees:

- the role on their Profile page, and
- a pop-up with **Switch to Admin/Moderator** or **Dismiss**.

The pop-up stays, across refreshes and devices, until it is read or dismissed
(`GET /api/account/role-notices`, `POST /api/account/role-notices/:id/read`). It
disappears if the role is removed first.

## Security implications

- **Trust moves to the Admin.** Nothing proves the address belongs to the person, so
  the Admin must recognise the account before granting a role. The details in the
  search results are there for that check.
- **No self-service path.** Roles are only ever written by the role routes above.
  Better Auth's own `/api/auth/admin/*` endpoints are closed (`server/app.ts`), `role`
  isn't a sign-up or profile input, and `/update-user` refuses the account-type field.
- **The first Admin still needs a confirmed address.** The bootstrap that grants Admin
  automatically to addresses in `ADMIN_EMAILS` still requires `emailVerified`.
  Otherwise anyone could register that address first and become Admin with no Admin
  involved. Use `npm run make-admin` for an account whose address isn't confirmed.
- **Moderators are limited by the API.** Every Admin-only route (Users, Administrative
  Roles, Popular Searches, Payments) returns 403 to a Moderator, whatever the browser
  shows.
