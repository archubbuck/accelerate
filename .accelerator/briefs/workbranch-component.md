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

Record the workflow digest and link the branch or review diff here when the pilot runs. The initial workflow plan covers project and source discovery. Implementation and verification evidence are pending.
