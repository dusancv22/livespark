/**
 * Test render helper for Preact components that use hooks.
 *
 * Use this `render` instead of the one from @testing-library/preact. Everything else
 * (screen, waitFor, fireEvent, within, ...) is re-exported unchanged.
 *
 * Why: on Windows, when the working directory's drive letter is lower case (`c:\...`, which
 * is what VS Code terminals and some shells give you), Vitest loads `preact` twice: once as
 * `c:/...` for our source files and once as `C:/...` for the externalised
 * @testing-library/preact (pnpm's junctions resolve to the upper-case path). preact/hooks then
 * registers on a different Preact instance from the one doing the render, and every hook call
 * throws "Cannot read properties of undefined (reading '__H')". Rendering with `render`/`act`
 * imported from 'preact' here keeps the components on the same instance as their hooks in
 * every environment. DOM queries and user-event only touch the DOM, so they're unaffected.
 *
 * The proper fix is `server: { deps: { inline: ['@testing-library/preact'] } }` in the root
 * vitest.config.ts; once that is in place this helper is optional.
 */
import { afterEach } from 'vitest';
import { render as preactRender, type ComponentChild } from 'preact';
import { act } from 'preact/test-utils';

export * from '@testing-library/preact';
export { act };

const mountedContainers = new Set<HTMLElement>();

const unmountContainer = (container: HTMLElement) => {
  act(() => {
    preactRender(null, container);
  });
  container.remove();
  mountedContainers.delete(container);
};

/**
 * Renders `ui` into a fresh container appended to document.body. The initial render and its
 * effects are flushed before this returns. Containers are unmounted after each test.
 */
export function render(ui: ComponentChild) {
  const container = document.body.appendChild(document.createElement('div'));
  mountedContainers.add(container);

  act(() => {
    preactRender(ui, container);
  });

  return {
    container,
    rerender: (nextUi: ComponentChild) => {
      act(() => {
        preactRender(nextUi, container);
      });
    },
    unmount: () => unmountContainer(container),
  };
}

afterEach(() => {
  mountedContainers.forEach(unmountContainer);
});
