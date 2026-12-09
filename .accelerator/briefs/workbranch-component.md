# Workbranch component pilot

## Goal

Migrate one control on the Work Item Types screen to the Accelerator Button contract. Start with the Move up control in the field editor, which currently uses Workbranch's plain button styling. Confirm that the existing published SDK version exposes a suitable contract before editing.

## Scope

- Project root is `apps/project-tree`. The component entry point is `src/work-item-types.component.ts` and its template is `src/work-item-types.component.html`.
- Preserve the existing move handler, disabled boundary state, draft behavior, and save flow. Keep the control keyboard accessible and avoid form submission on activation.
- Use the Design MCP or reviewed local catalog to inspect the Button contract. Document any adapter needed to preserve behavior.

## Acceptance checks

- The control moves an eligible field exactly one position and is disabled for the first field.
- Keyboard users can identify and activate the enabled control. In a narrow viewport, its label remains visible and usable.
- The Workbranch test and build commands pass. Record separate manual check results for keyboard and narrow viewport behavior.
- Review the final diff against the agreed scope.

## Resume

The discovery run `f45dc7a7-b36a-425a-a460-0a2564e850a8` confirmed `src/work-item-types.component.ts`. A separate CLI process resumed the run and reused all three completed steps. The checked-in workflow reproduces the discovery evidence in a new checkout. Retain the run directory with the source worktree to inspect that specific run.

## Pilot outcome

The template uses the secondary Button style exposed by Workbranch's installed SDK theme. The existing native button type, disabled expression, and `moveField` binding carry the application behavior directly.

- Workbranch's 15 automated tests, TypeScript check, and production build passed.
- Chromium verified the first field's disabled control, keyboard focus and Space activation, a one-position reorder, and the updated field order after save and reload. The control stayed within the viewport at 375px and 1280px.
- The application diff is scoped to the Move up button in the Work Item Types template. The named checks ran the app's normal scripts in verification run `27d0339e-1c8e-429f-831a-a0cb4a1f75e2`. Use [the verification workflow](../workflows/workbranch-verify.yaml) to reproduce all three app checks.
