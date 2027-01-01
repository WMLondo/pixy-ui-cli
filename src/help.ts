export const HELP = `pixy-ui installs the pixy-ui library in an app of Next.js, React, Expo or SwiftUI.

Usage: pixy-ui <command> [options]

  login                Open the browser to approve this computer
  logout               Revoke the token of this computer
  status               Who is signed in, and the mode and version of this app
  init                 Set up tokens and styles in this app
  add <component…>     Copy components into the app (mode copy)
  update [component…]  Bring the newest version without writing over your changes (mode copy)
  list                 What there is for this app, and what is installed
  install [version]    Add the packages to the app, or change their version (mode package, and Swift)
  skill add migrate    Add the skill with which your agent migrates from shadcn/ui or HeroUI
  skill add design-workspace
                       Add the skills with which your agent designs an app in Figma, and builds it

Options
  --version <x.y.z>    init, add, skill: a published version
  --mode <mode>        init: copy or package
  --all                add: every component
  --dry-run            add, update, install, skill, and init in Swift: say what would happen
  --project <name>     init, in Swift: the .xcodeproj, when there are several
  --target <name>      init, in Swift: the target of the app, when there are several
  --no-link            init, in Swift: do not change the project, and say how to link it by hand
  -y, --yes            answer the questions with their defaults
  -h, --help           this help
  -v, --version        the version of this program

Variables
  PIXY_UI_TOKEN        A download token, for CI, Docker and EAS. It wins over \`login\`
  PIXY_UI_URL          Another service`;
