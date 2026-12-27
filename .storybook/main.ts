// Development only. The extension itself has no build step and ships none of this.
export default {
  stories: ['../stories/**/*.stories.ts'],
  addons: ['@storybook/addon-a11y'],
  framework: '@storybook/html-vite',
  staticDirs: [
    { from: '../extension', to: '/ext' },
    { from: '../tests/browser/fixtures', to: '/saved' },
    { from: '../stories/pages', to: '/pages' },
    { from: '../node_modules/@primer', to: '/primer' }
  ],
  core: { disableTelemetry: true }
};
