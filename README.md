# pixy-ui

The command of pixy-ui. It signs in to the documentation service of the owner and installs the library in an app. This
package has no component, style or token: without an account it downloads nothing.

## Requirements

- Node.js 22 or later.
- An account in the pixy-ui service.
- An app of Expo, Next.js, or React with Vite, or an app of SwiftUI for iOS 18 or later. Run the commands in its folder, where its
  `package.json` or its `.xcodeproj` is.

## Quick start

```sh
npx pixy-ui login
npx pixy-ui init
npx pixy-ui add button
```

`login` opens the browser to approve this computer. `init` asks for the [mode](#modes) and sets up the styles of the app.
`add` copies a component into it, in the mode `copy`.

## Modes

`init` asks how to install the library. The answer is kept in `pixy-ui.json`.

| Mode      | What the app gets                              | Components come with | New versions come with |
| --------- | ---------------------------------------------- | -------------------- | ---------------------- |
| `copy`    | The source, which you can change               | `add`                | `update`               |
| `package` | The compiled packages, which you do not change | `init`               | `install`              |

### Copy

The code goes into `src/components/pixy`, or into `components/pixy` if the app has no `src/`. Components are copied with
everything that they use, and the packages that they need are installed.

`update` does not write over a file that you changed. If the library changed it too, the new one is written next to it
with the `.new` extension, for you to merge.

### Package

The packages are saved in `.pixy-ui/` and installed from there. Commit that folder with your app: CI installs from it,
without a token.

## SwiftUI

```sh
npx pixy-ui init
```

In an app with an `.xcodeproj`, `init` saves the Swift package `PixyUI` in `.pixy-ui/PixyUI/` and links it to the target of the app. It
only adds lines to `project.pbxproj`. Then `import PixyUI` works, also in CI: commit `.pixy-ui/` with the app. `install` brings another
version. There are no modes, and `add` and `update` are not for Swift.

| Option             | What it does                                                          |
| ------------------ | --------------------------------------------------------------------- |
| `--project <name>` | The `.xcodeproj`, when there are several                              |
| `--target <name>`  | The target of the app, when there are several                         |
| `--no-link`        | Does not change the project, and says how to link the package by hand |
| `--dry-run`        | Says what would happen                                                |

With XcodeGen, Tuist or a `Package.swift`, and in Linux and Windows, it saves the package and says the steps to link it.

## Commands

| Command                      | What it does                                                                       |
| ---------------------------- | ---------------------------------------------------------------------------------- |
| `login`                      | Opens the browser to approve this computer                                         |
| `logout`                     | Revokes the token of this computer                                                 |
| `status`                     | Says who is signed in, and the mode and version of the app                         |
| `init`                       | Sets up tokens and styles in the app                                               |
| `add <component…>`           | Copies components into the app (mode `copy`)                                       |
| `update [component…]`        | Brings the newest version without writing over changes                             |
| `list`                       | Lists what there is for the app, and what is installed                             |
| `install [version]`          | Adds the packages to the app, or changes their version (mode `package`, and Swift) |
| `skill add migrate`          | Adds the skill with which an agent migrates to pixy-ui                             |
| `skill add design-workspace` | Adds the skills with which an agent designs an app in Figma, and builds it         |

| Option              | Commands                                                 | What it does                      |
| ------------------- | -------------------------------------------------------- | --------------------------------- |
| `--version <x.y.z>` | `init`, `add`, `skill`                                   | Uses a published version          |
| `--mode <mode>`     | `init`                                                   | `copy` or `package`               |
| `--all`             | `add`                                                    | Adds every component              |
| `--dry-run`         | `add`, `update`, `install`, `skill`, and `init` in Swift | Says what would happen            |
| `-y`, `--yes`       | `init`                                                   | Takes the default answer: `copy`  |
| `-h`, `--help`      | All                                                      | Shows the help                    |
| `-v`, `--version`   | Alone                                                    | Shows the version of this program |

A component can be written as `alert-dialog` or `AlertDialog`. The app has one version for all its components, so
`add --version` with another one moves all of them.

If a command fails while it changes the app, the files that it changed are put back as they were.

## Migrate from another library

```sh
npx pixy-ui skill add migrate
```

It writes the skill `migrate-to-pixy-ui` in `.claude/skills/`, and in `.agents/skills/` if the app has a `.agents`
folder. With it, the agent of the app moves it from shadcn/ui or HeroUI (React and Next.js), or from HeroUI Native
(Expo). Running it again does not write over a file that you changed.

## Design an app

```sh
npx pixy-ui skill add design-workspace
```

It writes a set of 13 skills, each one in its folder of `.claude/skills/`. They go from the research to the code: `moodboard-research`,
`response-questions`, `wireframes`, `visual-style-pass`, `redesign-visual`, `refining`, `page`, `page-refining`, `flow`, `flow-refining`,
`variable`, `component` and `design-to-code`. They need the MCP servers of Figma and Mobbin. The folder does not need an app yet.

## Setup of the app

- **Next.js and Vite**: adds the styles to the CSS entry, and the Inter font. It needs Tailwind CSS 4: if the app does not
  have it, `init` says what to add.
- **Expo**: adds the styles, sets up Metro for Uniwind and puts the app inside `UIProvider`. It needs a development build:
  Expo Go does not work.

What `init` cannot change safely, it leaves as it is and says how to do it by hand.

## CI, Docker and EAS

`login` needs a person at a terminal. Without one, set a download token, which you create in the page "Access tokens" of
the service.

| Variable        | What it does                                                                               |
| --------------- | ------------------------------------------------------------------------------------------ |
| `PIXY_UI_TOKEN` | A download token. It wins over `login`                                                     |
| `PIXY_UI_URL`   | Another service, instead of `https://ui.pixydev.net`. `https` only, or `http` on localhost |

Without a terminal, `init` needs `--mode` or `--yes`. In a Swift app, it needs `--project` or `--target` if there are several.

## Files and security

| File                                 | What it has                                   |
| ------------------------------------ | --------------------------------------------- |
| `pixy-ui.json`, in the app           | Platform, mode and version. Never a token     |
| `~/.config/pixy-ui/credentials.json` | The token of `login`. Only its owner reads it |
| `~/.cache/pixy-ui/<version>/`        | The downloads of each version                 |

`XDG_CONFIG_HOME` moves the credentials. A token is only sent to the service that it is for, and downloads are checked
against the SHA-256 of their manifest.

## Work on it

The tests run the TypeScript source directly, which needs Node.js 22.18 or later.

```sh
pnpm install
pnpm run check-types
pnpm run lint
pnpm run format:check
pnpm run test
pnpm run build
node dist/bin.js --help
```

| Path            | What is there                                            |
| --------------- | -------------------------------------------------------- |
| `src/bin.ts`    | The entry of the program                                 |
| `src/commands/` | One file for each command                                |
| `src/setup/`    | The changes that `init` makes in web and native apps     |
| `src/testing/`  | Fake system, service, app and packages for the tests     |
| `src/system.ts` | What the commands touch outside: processes, network, etc |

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
