# Enterprise Angular adoption plan

Accelerate should support two entry points for Angular teams. A new application can start with Angular CLI and add one Accelerate capability. An existing application can migrate a single page, component, or set of related imports while keeping its router, UI library, identity provider, and API contracts.

## 1. Define the pilot baseline

- Use the existing Angular 21 and 22 packed-consumer checks as the initial verification baseline. Distinguish tested versions, accepted peer ranges, and upstream support.
- Assess the canonical subpaths and preserve provider identity across related imports. Use the SDK catalog as the source of truth for legacy package names.
- Use a synthetic operations application and public fixtures for verification. Treat employer-specific design standards, infrastructure, procurement, and security approvals as pilot inputs.

## 2. Make adoption incremental

- Publish a quickstart for a fresh Angular CLI app and a migration guide for existing standalone, NgModule, and Nx apps. Cover coexistence with Material, Kendo, or an internal design system, scoped themes, and how to undo a pilot.
- Add a local migration command that previews mapped legacy imports by default. Require an explicit write option, keep package installation and removal under application-team control, and identify references that need manual review.
- Recommend a low-risk first slice such as structured logging or a read-only feature. Keep existing session ownership and server authorization in place.

## 3. Verify real consumers

- Extend the existing packed checks to exercise migration before an Angular production build on both matrix versions. Include a fresh standalone consumer and an existing NgModule-style consumer.
- Verify dry runs, exact import rewrites, single-file isolation, repeat runs, and safe handling of unsupported forms. Build through the same npm artifacts the consumer would install.
- Keep public release separate from repository verification. Verify version availability and registry mirroring before giving a pilot team an install version.

## 4. Qualify a production rollout

- Resolve the project license and dependency license inventory, private vulnerability reporting, SBOM and provenance evidence, supported versions and response ownership before requesting production approval.
- Have the pilot team validate relevant browser targets, accessibility, CSP, internal registry access, telemetry redaction, and recovery from a rollback. Record the evidence against the exact SDK versions.
- Let the pilot determine demand for styled Angular components, organization-specific adapters, and broader compatibility. The first delivery targets adoption tooling, integration guidance, and compatibility verification.

## Component and behavior replacement

- Inventory the selected page's controls, interaction contracts, and service dependencies. Replace matching presentation and behavior with Accelerate APIs while preserving the page's external contracts.
- Add Angular equivalents for the shared button, section card, and inline notice. Keep native button and section elements so existing form behavior, event handlers, and semantics carry over.
- Verify a scheduling-page example that uses the Accelerate table controller for loading and pagination. Translate the existing service's paging conventions in a feature-local adapter. Compile the migrated page from packed packages and verify the adapter contract.
- Document how to retain a vendor capability behind a feature-owned component or service until there is an equivalent with the behavior the page requires.
