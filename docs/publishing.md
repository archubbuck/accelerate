# Publishing Accelerator SDK to npm

The 14 canonical package families in [the consolidation catalog](../registry/consolidation.json) publish under `@acceleratorsdk`. The older workspace modules still supply compiled code for these families.

## Bootstrap the new scope

1. Verify that the release account can publish to the `acceleratorsdk` organization. Configure the repository's existing `NPM_TOKEN` secret with a token authorized for first-time publishing in that scope.
2. Run **Bootstrap npm packages (one-time token)** from `main` and enter `BOOTSTRAP`. The workflow builds and checks all 14 canonical archives, then publishes any missing versions.
3. Verify that each `@acceleratorsdk` package has the expected version on npm's `latest` tag. The release plan is available with `node tools/registry/release.mjs plan` after building.
4. Update the standalone demo dependencies, imports and lockfiles after the replacements are public. The demos install published artifacts and can continue using their existing releases during the cutover.

## Configure trusted publishing

Set a trusted publisher on each new package for GitHub Actions with repository `archubbuck/accelerate`, workflow filename `publish.yml`, and direct publishing enabled. Leave the environment blank. See the [registry's trusted publishing commands](../registry/README.md#trusted-publisher-migration) and [npm's trusted publishing documentation](https://docs.npmjs.com/trusted-publishers).

After bootstrapping, run the regular **Publish npm packages** workflow for the next new versions. Verify the releases before retiring the bootstrap credential.

## Deprecate old packages

Run `node tools/registry/deprecate-legacy.mjs` to review the proposed messages. The script covers the former canonical packages and the originally consolidated packages.

From a checkout with dependencies installed, use an npm account with deprecation access to `@accelerate` and run:

```sh
node tools/registry/deprecate-legacy.mjs --apply
```

The script checks all 14 replacement versions on npm's `latest` tag before any write, then skips old names that are unpublished. npm deprecation adds a migration warning and keeps published versions installable. Check the old package pages or `npm view <package> deprecated` to verify the messages.
