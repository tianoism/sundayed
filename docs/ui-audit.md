# Sundayed UI audit

## Scope

Reviewed the demo captures in `.audit/screenshots/` and the corresponding React/CSS implementation. The capture set contains 170 viewport screenshots: 17 states at 360, 768, 1366 and 1920px in light and dark themes, plus the 17 states at 1366px in Large text in both themes. This is a visual/code review, not an automated contrast or accessibility conformance report.

## Findings

1. **Structure row controls overlap names and each other.** Page: Structure. Viewport/theme: 360px, light and dark (`structure-add-menu--structure--*-standard--360.png`). The ministry label, Add control, reorder icons and open menu compete for the same narrow row; the menu also visually intrudes on the next row. Severity: **High**. Suggested fix: give the row a mobile two-line layout with a dedicated actions row and anchor menus to that row without covering neighboring controls.

2. **Structure menu and tree hierarchy are difficult to scan on phones.** Page: Structure. Viewport/theme: 360px, both themes. Deeply indented items and the open menu use much of the available width, leaving little room for labels and badges. Severity: **Medium**. Suggested fix: cap mobile indentation and place badges/actions on a consistent secondary line while preserving the guide line.

3. **CSV preview columns become narrow and wrap cell contents word by word.** Page: Volunteers, CSV preview. Viewport/theme: 360px, light (`volunteers-csv-preview--volunteers--light-standard--360.png`). Emails and names break into many short fragments and the table is hard to compare by row. Severity: **High**. Suggested fix: keep a readable minimum table width inside a labeled horizontal-scroll region, or switch preview rows to stacked cards on narrow screens.

4. **Volunteer editor dark theme has severe foreground/background mismatches.** Page: Volunteers, add/edit dialog. Viewport/theme: 360px and 1366px, dark (`volunteer-add-dialog--volunteers--dark-standard-*`). Several headings, labels and tag options are pale on near-white surfaces, while inputs are dark; parts of the form are effectively unreadable. Severity: **High**. Suggested fix: define the dialog surface, field, label, option and muted-text colors together from theme variables, then measure text contrast.

5. **Backup card dark theme has pale text on a white card.** Page: Backup. Viewport/theme: 1366px, dark (`backup--backup--dark-standard--1366.png`). The card switches to white but its title and description remain near-white, producing poor contrast. Severity: **High**. Suggested fix: either use the dark surface throughout or apply explicit dark foreground colors to every descendant in the light card.

6. **Team scope selectors are nearly invisible in dark mode.** Page: Team. Viewport/theme: 1366px, dark (`team-invite-form--team--dark-standard--1366.png`). Scope pills use very light text on pale backgrounds, unlike the surrounding dark member rows. Severity: **High**. Suggested fix: theme the scope control and its text as a matched pair, including disabled and selected states.

7. **Dark event details action button has weak text contrast.** Page: Schedule, event details panel. Viewport/theme: 1366px, dark (`event-details-panel--schedule--dark-standard--1366.png`). The primary “Assign volunteers” label is a pale green on a mid-green button and is less legible than the surrounding panel text. Severity: **Medium**. Suggested fix: choose a foreground/background token pair that meets AA for normal-size button text.

8. **Dark-mode surfaces are not consistently themed across controls.** Pages: Schedule image, Team, Volunteers, Backup. Viewport/theme: 360px and 1366px, dark. Native selects and buttons vary between dark, white and pale surfaces; the Backup and volunteer dialog show the largest mismatches. Severity: **High**. Suggested fix: audit all input/select/button/dialog descendants against the theme surface tokens, including hover, disabled and selected states.

9. **Scrollable surfaces use inconsistent scrollbar treatment.** Pages: Structure, Team scope checklist, Volunteers tag list, Schedule image preview. Viewport/theme: 360px and 768px, dark. Scrollable panels retain browser-default scrollbars, which can be hard to distinguish against dark surfaces and do not match the light preview frame. Severity: **Low**. Suggested fix: set a restrained theme-aware scrollbar color where supported and retain visible native scrolling affordances.

10. **Several calendar and image controls miss the 40px target guideline.** Pages: Schedule and Schedule image. Viewport/theme: 360px, both themes. Calendar previous/next buttons are about 29px high; image preview action buttons are about 31px and mode checkboxes are similarly compact (see the small-screen captures and corresponding rules in `src/styles.css`). Severity: **Medium**. Suggested fix: increase hit areas to at least 40px while keeping the visual glyph compact.

11. **The 360px Schedule header is crowded beside its action buttons.** Page: Schedule. Viewport/theme: 360px, light and dark. The title and description share a narrow column with Schedule image, Duplicate and Create event controls; the controls stack tightly and consume much of the initial viewport. Severity: **Medium**. Suggested fix: place secondary actions in a compact menu or a full-width action row below the heading.

12. **Focus indicators may be low contrast in dark mode.** Pages: global, especially Structure menus, Display menu and event controls. Viewport/theme: dark, all sizes (code review of the shared `:focus-visible` outline). A fixed green outline is reused against multiple dark/green surfaces; some controls also define their own focus treatment. Severity: **Medium**. Suggested fix: use a theme-specific focus token and verify every control background, then test the complete keyboard path through dialogs and menus.

13. **Large-text views can create denser dialogs and more scrolling than the standard captures.** Pages: Team, Volunteers and Schedule dialogs. Viewport/theme: 1366px, Large, both themes (`*--*-large--1366.png`). Scaling works, but long checklists, CSV previews and forms require substantial vertical scrolling; key actions may fall below the initial viewport. Severity: **Medium**. Suggested fix: keep dialog actions sticky and let the dialog body scroll independently, while preserving focus order.

14. **Event-type suggestion popup needs additional dark and viewport-edge review.** Page: Schedule, create/edit event. Viewport/theme: dark and 360px (code review; the capture opens the form but not the option list). The custom popup is positioned within a form panel, but the screenshot set does not show its active, keyboard-highlighted or viewport-edge states. Severity: **Medium**. Suggested fix: add focused visual/keyboard checks for arrow navigation, Escape, high-contrast active options and constrained popup height before calling this interaction fully audited.

15. **Some labels and page section headings use inconsistent capitalization.** Pages: Structure, Team and Schedule. Viewport/theme: all sizes/themes. All-caps eyebrow labels such as “YOUR CHURCH”, title case section labels such as “Church structure”, and sentence-case action labels appear together; the hierarchy is understandable but not fully consistent. Severity: **Low**. Suggested fix: define a short casing convention for eyebrows, page headings, section headings and actions, then apply it uniformly.

## Shared UI pieces to consider extracting

- Button variants and icon-only action buttons, including loading/disabled states and accessible names.
- Dialog/sheet shell with focus trapping, Escape handling, backdrop, close control and sticky actions.
- Labeled form field with helper, inline validation/error and required marker.
- Empty, loading and retryable error states.
- Confirmation panel for destructive actions.
- Responsive data table/card presentation and horizontally scrollable table wrapper.
- Status/role badges, tag chips and ministry/branch/role level badges.
- Page heading/action layout and section card shell.
- Themed searchable/select control and checkbox-list rows.

## Verification limits

Captures use seeded in-memory demo data, not a connected church account. The screenshots cover the requested route states and sizes, but do not establish database behavior, real content edge cases, or measured WCAG AA contrast. The event-type suggestion popup's open/keyboard states and transient loading/error states were not captured as separate screenshots.
