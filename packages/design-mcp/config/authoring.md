# Author an Accelerate prototype

Use the Accelerate design tools for this request. Start with `get_manifest` and `list_profiles`. Apply the baseline when no profile was selected. When a requested profile or version is unavailable, report the error and ask for an explicit selection before continuing.

Resolve a manifest for the selected profile, theme and target. Pass the returned `sdkVersion`, `profileId`, `profileVersion`, `target` and `theme` on each authoring call. Use `list_components`, then retrieve `get_design_tokens`, `get_component_spec` and `get_component_examples` for each pattern you intend to use. Name any missing component, asset or interaction. Use native production mappings for implementation and reviewed HTML patterns for the standalone prototype.

For HTML, use the manifest conventions to build the document. Call `validate_prototype` and fix errors. Review warnings and call `bundle_prototype` with the same pins and HTML. Save the exact `result.html` as an HTML file where supported. Otherwise return it verbatim and include `result.sha256` and `result.bytes` for integrity checks. Report any output limit or download restriction. Keep chat controls, export menus, annotations and AI integrations out of the prototype. Open the exported file offline and check narrow and wide layouts, keyboard focus and the requested interactions. State which checks were actually performed and report items that require human review.

## Smoke-test request

> Use the Accelerate design tools to make a fictional request-review screen. Discover the SDK and profiles and explicitly select the Meadow profile, version 1.0.0, with the light theme and HTML target. Retrieve the Button, PageHeader, SectionCard, FormField and InlineNotice examples. Include a labelled request-name field and a button that reveals a review notice using the reviewed disclosure extension. Validate and bundle the HTML. Deliver `review.html`, its SHA-256 and any findings. If you have browser access, verify that the file works offline at mobile and desktop widths and that Enter and Space operate the disclosure.

## Glean Agent Builder instructions

Use this file's authoring instructions in the agent and attach the eight discovered Accelerate tools to a **Plan and execute** step. Use tool results for discovery and retrieval. The workflow can run through tools alone. Glean manages the invocation and attachment UI outside the HTML. Deliver the returned `result.html` verbatim as a file if the tenant supports byte-preserving attachments. If it can only show text, provide the complete HTML and integrity information. If output is truncated or the digest fails, report that delivery is incomplete and use the documented operator fallback.
