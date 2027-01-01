import type { Published } from './service.ts';
import { tarballWith } from './tarball.ts';

/** A version with its Swift package, such as the service publishes it. */
export const publishSwift = (
  version: string,
  sources: Record<string, string> = { 'Button.swift': version },
): Published => ({
  version,
  files: {
    'swift.json': JSON.stringify({
      version,
      platform: 'swift',
      minimumIos: '18.0',
      components: [
        { name: 'button', form: 'style', product: 'PixyUI' },
        { name: 'phone-field', form: 'view', product: 'PixyUIPhone' },
      ],
    }),
    [`packages/pixy-ui-swift-${version}.tgz`]: tarballWith([
      { name: 'package/Package.swift', content: '// swift-tools-version: 6.2\n' },
      ...Object.entries(sources).map(([file, content]) => ({ name: `package/Sources/PixyUI/${file}`, content })),
    ]),
  },
});
