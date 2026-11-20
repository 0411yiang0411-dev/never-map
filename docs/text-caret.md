# Double-click text caret

Double-click editing native text (including shape-bound text) now collapses the
initial select-all to the clicked glyph position after the native editor mounts.
An ephemeral DOM mirror copies the textarea's computed styles and transforms;
the browser resolves the real glyph boundary, including wrapping and alignment.
The mirror is removed immediately and never persists or changes scene content.
Rich-note editing receives the click point and places a collapsed DOM range once
its positioned editor is mounted. Explicit selection and formatting still work.

2026-11-20 desktop browser checks against the built editor on localhost:
- `abcdefghij`: double-click at offset 4, inserted X -> `abcdXefghij`.
- Shape-bound Chinese multiline text: second-line click inserted a test marker
  within that line, preserving both preceding and following text.
- Reopened rich text: selection empty and anchor/focus both 6; inserted marker
  at that position without replacing the content.
- Production build and 77 existing automated checks pass. No physical Pad test.

Test screenshot: `.cache/text-caret/click-position.png` (synthetic test content).
Both public entries must receive the same build. Native App uses that shared
frontend, so no APK change is required.
