# Git blame

Shows who last changed the line your cursor is on, at the end of that line in
the file viewer:

> Asha, 3 months ago · fix the retry loop

Hover it for the whole commit: author, email, date, full message, a link to
the commit, and the pull request it came in with.

- **Toggle**: the command palette's *Git Blame: Toggle line blame*, or the
  setting under the extension in Settings → Extensions.
- **Pull requests** are found with your GitHub CLI login once you rest on a
  line. Turn *Find the pull request* off to skip it.
- The app's own blame (**Show Blame** in a file's menu) takes the line's place
  while it is on.
- The note hides while a file has unsaved edits, and comes back on save.
