# pixy-ui

The command of pixy-ui. It signs in to the documentation service of the owner and installs the library in an app. This package has no
component, style or token: without an account it downloads nothing.

## Use it

It needs Node.js 22 or later.

```sh
npx pixy-ui login
npx pixy-ui init
npx pixy-ui add button
```

`npx pixy-ui --help` lists every command.

## Work on it

```sh
pnpm install
pnpm run check-types
pnpm run lint
pnpm run test
pnpm run build
node dist/bin.js --help
```

## Publish it

1. Set the new `version` in `package.json`. npm does not take the same version twice.
2. See what goes in the package: only `dist/`, `package.json`, `README.md` and `LICENSE`.

   ```sh
   pnpm run build
   npm pack --dry-run
   ```

3. Publish. It first checks the types, the lint and the tests, and builds.

   ```sh
   npm login
   npm publish
   ```

## License

See [LICENSE](LICENSE).
