# Contributing

`main` is what people install, so it only receives releases. All work goes to `dev` first.

## Making a change

1. Fork the repository and create a branch from `dev`.
2. Make the change and add tests for it.
3. Run the checks:

   ```bash
   npm ci
   npm run lint
   npm run test:coverage
   ```

4. Open a pull request with **`dev`** as the base branch. GitHub suggests `main`, so change it. Say what changed, why, and how you tested it.

A pull request can merge when the `test` check passes, every review thread is resolved, and @awestley has approved the latest commit. A new push needs a new approval. Pull requests into `dev` are squashed into one commit.

Workflow runs on an outside contributor's pull request wait for a maintainer to approve them, including after each push.

Report security problems privately, as described in [SECURITY.md](SECURITY.md).

## Releasing (maintainer)

1. Bump the version in `package.json` and `package-lock.json` through a pull request to `dev`.
2. Open a pull request from `dev` to `main` and merge it with a merge commit. Squashing would make the two branches diverge.
3. Tag the merge commit on `main` as `vX.Y.Z` and publish the GitHub release.

Dependabot opens security fixes against `main`. Change their base branch to `dev`, or, if the fix is urgent, merge into `main` with the owner bypass and then open a pull request to bring it back to `dev`. Release `dev` to `main` before changing the same lines again, or that release will conflict.
