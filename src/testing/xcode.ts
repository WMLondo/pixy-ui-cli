type Target = {
  name: string;
  /** The end of its product type: `application`, `bundle.unit-test`. */
  type?: string;
  settings?: Record<string, string>;
};

type Options = {
  targets?: ReadonlyArray<Target>;
  /** `synchronized` is what Xcode makes since its version 16. `groups` lists every file, as before it. */
  folders?: 'synchronized' | 'groups';
  /** The version of Xcode that wrote it, such as `2730`. */
  xcode?: string;
  /** Settings of the project, which its targets take. */
  settings?: Record<string, string>;
  /** Another package of the app, in its own folder, that the first target already links. */
  localPackage?: string;
  /** Without it, the target has no list, as an old project. */
  hasProductLists?: boolean;
};

const id = (kind: number, index: number): string =>
  `B${String(kind).padStart(3, '0')}${String(index).padStart(20, '0')}`;

const section = (name: string, objects: ReadonlyArray<string>): string =>
  objects.length === 0 ? '' : `/* Begin ${name} section */\n${objects.join('')}/* End ${name} section */\n`;

const list = (key: string, items: ReadonlyArray<string>): string =>
  `\t\t\t${key} = (\n${items.map((item) => `\t\t\t\t${item},\n`).join('')}\t\t\t);\n`;

const configuration = (own: string, name: string, settings: Record<string, string>): string =>
  `\t\t${own} /* ${name} */ = {\n\t\t\tisa = XCBuildConfiguration;\n\t\t\tbuildSettings = {\n${Object.entries(settings)
    .map(([key, value]) => `\t\t\t\t${key} = ${value};\n`)
    .join('')}\t\t\t};\n\t\t\tname = ${name};\n\t\t};\n`;

const configurationList = (own: string, owner: string, first: string, second: string): string =>
  `\t\t${own} /* Build configuration list for ${owner} */ = {\n\t\t\tisa = XCConfigurationList;\n${list(
    'buildConfigurations',
    [`${first} /* Debug */`, `${second} /* Release */`],
  )}\t\t\tdefaultConfigurationIsVisible = 0;\n\t\t\tdefaultConfigurationName = Release;\n\t\t};\n`;

const phase = (own: string, isa: string, name: string, files: ReadonlyArray<string>): string =>
  `\t\t${own} /* ${name} */ = {\n\t\t\tisa = ${isa};\n\t\t\tbuildActionMask = 2147483647;\n${list('files', files)}\t\t\trunOnlyForDeploymentPostprocessing = 0;\n\t\t};\n`;

/** The text of a `project.pbxproj`, with the order, the comments and the tabs of Xcode. */
export const xcodeProject = ({
  targets = [{ name: 'MyApp' }],
  folders = 'synchronized',
  xcode = '2730',
  settings = { IPHONEOS_DEPLOYMENT_TARGET: '18.0', SDKROOT: 'iphoneos' },
  localPackage,
  hasProductLists = true,
}: Options = {}): string => {
  const isSynchronized = folders === 'synchronized';
  const linked = localPackage === undefined ? [] : [`${id(10, 0)} /* ${localPackage} */`];
  const buildFiles = [
    ...(isSynchronized
      ? []
      : targets.map(
          (_, index) =>
            `\t\t${id(1, index)} /* App${index}.swift in Sources */ = {isa = PBXBuildFile; fileRef = ${id(2, index)} /* App${index}.swift */; };\n`,
        )),
    ...linked.map(
      (product) =>
        `\t\t${id(1, 99)} /* ${localPackage} in Frameworks */ = {isa = PBXBuildFile; productRef = ${product}; };\n`,
    ),
  ];
  const sections = [
    section('PBXBuildFile', buildFiles),
    section('PBXFileReference', [
      ...(isSynchronized
        ? []
        : targets.map(
            (_, index) =>
              `\t\t${id(2, index)} /* App${index}.swift */ = {isa = PBXFileReference; lastKnownFileType = sourcecode.swift; path = App${index}.swift; sourceTree = "<group>"; };\n`,
          )),
      ...targets.map(
        ({ name }, index) =>
          `\t\t${id(3, index)} /* ${name}.app */ = {isa = PBXFileReference; explicitFileType = wrapper.application; includeInIndex = 0; path = ${name}.app; sourceTree = BUILT_PRODUCTS_DIR; };\n`,
      ),
    ]),
    section(
      'PBXFileSystemSynchronizedRootGroup',
      isSynchronized
        ? targets.map(
            ({ name }, index) =>
              `\t\t${id(4, index)} /* ${name} */ = {\n\t\t\tisa = PBXFileSystemSynchronizedRootGroup;\n\t\t\tpath = ${name};\n\t\t\tsourceTree = "<group>";\n\t\t};\n`,
          )
        : [],
    ),
    section(
      'PBXFrameworksBuildPhase',
      targets.map((_, index) =>
        phase(
          id(5, index),
          'PBXFrameworksBuildPhase',
          'Frameworks',
          index === 0 ? linked.map(() => `${id(1, 99)} /* ${localPackage} in Frameworks */`) : [],
        ),
      ),
    ),
    section('PBXGroup', [
      `\t\t${id(6, 0)} = {\n\t\t\tisa = PBXGroup;\n${list('children', [
        ...targets.map(({ name }, index) =>
          isSynchronized ? `${id(4, index)} /* ${name} */` : `${id(2, index)} /* App${index}.swift */`,
        ),
        `${id(6, 1)} /* Products */`,
      ])}\t\t\tsourceTree = "<group>";\n\t\t};\n`,
      `\t\t${id(6, 1)} /* Products */ = {\n\t\t\tisa = PBXGroup;\n${list(
        'children',
        targets.map(({ name }, index) => `${id(3, index)} /* ${name}.app */`),
      )}\t\t\tname = Products;\n\t\t\tsourceTree = "<group>";\n\t\t};\n`,
    ]),
    section(
      'PBXNativeTarget',
      targets.map(
        ({ name, type = 'application' }, index) =>
          `\t\t${id(7, index)} /* ${name} */ = {\n\t\t\tisa = PBXNativeTarget;\n\t\t\tbuildConfigurationList = ${id(9, index + 1)} /* Build configuration list for PBXNativeTarget "${name}" */;\n${list(
            'buildPhases',
            [`${id(8, index)} /* Sources */`, `${id(5, index)} /* Frameworks */`],
          )}${list('buildRules', [])}${list('dependencies', [])}${
            isSynchronized ? list('fileSystemSynchronizedGroups', [`${id(4, index)} /* ${name} */`]) : ''
          }\t\t\tname = ${name};\n${
            hasProductLists ? list('packageProductDependencies', index === 0 ? linked : []) : ''
          }\t\t\tproductName = ${name};\n\t\t\tproductReference = ${id(3, index)} /* ${name}.app */;\n\t\t\tproductType = "com.apple.product-type.${type}";\n\t\t};\n`,
      ),
    ),
    section('PBXProject', [
      `\t\t${id(0, 1)} /* Project object */ = {\n\t\t\tisa = PBXProject;\n\t\t\tattributes = {\n\t\t\t\tBuildIndependentTargetsInParallel = 1;\n\t\t\t\tLastSwiftUpdateCheck = ${xcode};\n\t\t\t\tLastUpgradeCheck = ${xcode};\n\t\t\t};\n\t\t\tbuildConfigurationList = ${id(9, 0)} /* Build configuration list for PBXProject "MyApp" */;\n\t\t\tdevelopmentRegion = en;\n\t\t\thasScannedForEncodings = 0;\n${list('knownRegions', ['en', 'Base'])}\t\t\tmainGroup = ${id(6, 0)};\n\t\t\tminimizedProjectReferenceProxies = 1;\n${
        localPackage === undefined
          ? ''
          : list('packageReferences', [`${id(11, 0)} /* XCLocalSwiftPackageReference "${localPackage}" */`])
      }\t\t\tpreferredProjectObjectVersion = ${isSynchronized ? 77 : 56};\n\t\t\tproductRefGroup = ${id(6, 1)} /* Products */;\n\t\t\tprojectDirPath = "";\n\t\t\tprojectRoot = "";\n${list(
        'targets',
        targets.map(({ name }, index) => `${id(7, index)} /* ${name} */`),
      )}\t\t};\n`,
    ]),
    section(
      'PBXSourcesBuildPhase',
      targets.map((_, index) =>
        phase(
          id(8, index),
          'PBXSourcesBuildPhase',
          'Sources',
          isSynchronized ? [] : [`${id(1, index)} /* App${index}.swift in Sources */`],
        ),
      ),
    ),
    section('XCBuildConfiguration', [
      configuration(id(12, 0), 'Debug', settings),
      configuration(id(13, 0), 'Release', settings),
      ...targets.flatMap(({ name, settings: own = {} }, index) => {
        const all = {
          GENERATE_INFOPLIST_FILE: 'YES',
          PRODUCT_BUNDLE_IDENTIFIER: `com.example.${name}`,
          PRODUCT_NAME: '"$(TARGET_NAME)"',
          SWIFT_VERSION: '6.0',
          ...own,
        };
        return [configuration(id(12, index + 1), 'Debug', all), configuration(id(13, index + 1), 'Release', all)];
      }),
    ]),
    section('XCConfigurationList', [
      configurationList(id(9, 0), 'PBXProject "MyApp"', id(12, 0), id(13, 0)),
      ...targets.map(({ name }, index) =>
        configurationList(id(9, index + 1), `PBXNativeTarget "${name}"`, id(12, index + 1), id(13, index + 1)),
      ),
    ]),
    section(
      'XCLocalSwiftPackageReference',
      localPackage === undefined
        ? []
        : [
            `\t\t${id(11, 0)} /* XCLocalSwiftPackageReference "${localPackage}" */ = {\n\t\t\tisa = XCLocalSwiftPackageReference;\n\t\t\trelativePath = ${localPackage};\n\t\t};\n`,
          ],
    ),
    section(
      'XCSwiftPackageProductDependency',
      linked.map(
        (product) =>
          `\t\t${product} = {\n\t\t\tisa = XCSwiftPackageProductDependency;\n\t\t\tproductName = ${localPackage};\n\t\t};\n`,
      ),
    ),
  ].filter((text) => text !== '');
  return `// !$*UTF8*$!\n{\n\tarchiveVersion = 1;\n\tclasses = {\n\t};\n\tobjectVersion = ${isSynchronized ? 77 : 56};\n\tobjects = {\n\n${sections.join('\n')}\t};\n\trootObject = ${id(0, 1)} /* Project object */;\n}\n`;
};
