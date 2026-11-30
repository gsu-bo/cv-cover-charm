<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.
<!-- LOVABLE:END -->

## DOCX verification

- Verify DOCX changes with automated checks and a LibreOffice save/reopen cycle when editing or pagination matters. A passing LibreOffice check is sufficient for release.
- Ask for manual Word Desktop verification only if the user requests it or if a concrete Word-specific issue still needs reproduction. Describe the exact issue and what the manual check would establish.

## Task execution

- Continue in-scope work through implementation, verification, and routine recovery without asking the user to send another continuation command.
- Use progress updates while work runs. End with the verified result or the concrete blocker that requires the user's input.
