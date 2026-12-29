# Design

## Decisions

1. **Evidence on the page, not cookies.** Which cookie means "signed in" differs per website and an
   expired session keeps its cookies. The page is read in an isolated JavaScript world: a visible
   sign-out control; exactly one visible password field; a sign-in address reached by redirect; a
   visible control labelled "Log in"/"Sign in" (common languages, whole label); a large embedded
   sign-in page. No website-specific rules.
2. **Findings must hold** for 1–5 seconds (weaker evidence longer), because pages redirect and
   replace loading screens. No evidence on the account's own website counts as "did not ask to sign
   in"; after an HTTP error, a forced stop (20 s) or on another website it is "could not be checked".
3. **The open page of an awake account is used** when it is on the account's website: some websites
   disconnect a page when the account opens a second one. Otherwise the home page loads in a hidden
   window in the account's session, which is destroyed afterwards; sleeping accounts stay asleep.
4. **Hidden pages get nothing**: no permissions or questions, downloads, popups, dialogs, sound,
   passkeys (`WebAuth` disabled: a Windows dialog could open) or links to other applications.
5. **Three at a time**, 30 seconds at most per account; Stop keeps the results found so far.
6. **Deleting an account or clearing its data** first ends its check: a waiting account is never
   opened later (that would create its data folder again). Results are dropped when the account's
   address changes.
7. **Open** selects the account; if its active tab is on another website, its home page opens in a new tab.

## Risks / Trade-offs

- [A website that shows no sign-in request on its home page while signed out is only counted] →
  wording "did not ask to sign in"; the user can set another website address for the account.
- [An open page may not have noticed yet that its login expired] → reloading it could lose what the
  user typed; accepted.
- [Sign-in forms in small or unlabelled frames, and labels in other languages, are not recognised] → accepted.
