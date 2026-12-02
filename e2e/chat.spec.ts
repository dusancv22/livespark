import { test, expect, type Browser, type Page } from '@playwright/test';

/**
 * End-to-end chat tests against the real apps and a local Supabase stack.
 *
 * Needs: `supabase start` (or `supabase db reset`) with supabase/seed.sql loaded, and both apps
 * configured through apps/widget/.env.local and apps/dashboard/.env.local (see README).
 * Seed data used: demo agents John Smith (owns website 1111…, "Acme Corp Website") and
 * Sarah Johnson (owns website 3333…, "Tech Startup Landing"), password "password123".
 */

const WIDGET_URL = 'http://localhost:4005';
const DASHBOARD_URL = 'http://localhost:4000';
const SARAH_SITE_ID = '33333333-3333-3333-3333-333333333333';

// Unique per run, so repeated runs against the same database don't see each other's chats
const RUN = Date.now().toString(36);

test.setTimeout(90_000);

/** Opens the widget on a page, registers an invented visitor and waits for the chat to open. */
async function registerVisitor(browser: Browser, pageUrl: string, name: string, email: string): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto(pageUrl, { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: 'Open chat' }).click();
  await page.getByPlaceholder('Enter your name').fill(name);
  await page.getByPlaceholder('your@email.com').fill(email);
  await page.getByRole('button', { name: 'Start Chat' }).click();
  await expect(messageBox(page)).toBeVisible({ timeout: 20_000 });
  return page;
}

function messageBox(page: Page) {
  return page.locator('textarea, input[placeholder*="message" i]').first();
}

async function sendFromWidget(page: Page, text: string) {
  await messageBox(page).fill(text);
  await messageBox(page).press('Enter');
}

/** Signs a demo agent into the dashboard. */
async function signInAgent(browser: Browser, email: string): Promise<Page> {
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
  await page.goto(`${DASHBOARD_URL}/login`);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password', { exact: true }).fill('password123');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(`${DASHBOARD_URL}/`, { timeout: 15_000 });
  return page;
}

/** Opens a conversation by its latest message and sends a reply as the agent. */
async function replyFromDashboard(page: Page, conversationText: string, reply: string) {
  await page.getByText(conversationText).first().click();
  const accept = page.getByRole('button', { name: /accept/i }).first();
  if (await accept.isVisible().catch(() => false)) await accept.click();
  const box = page.locator('textarea').last();
  await box.fill(reply);
  await box.press('Enter');
}

test('unauthenticated users are sent to the login page', async ({ page }) => {
  await page.goto(`${DASHBOARD_URL}/`);
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByLabel('Email')).toBeVisible();
});

test('a visitor message reaches the website owner live, and the reply comes back live', async ({ browser }) => {
  const agent = await signInAgent(browser, 'john.smith@example.com');
  const email = `grace.whitfield+${RUN}@example.com`;
  // Short: the dashboard truncates list previews after about 35 characters
  const message = `Weekend delivery? ${RUN}`;
  const reply = `Yes, on Saturdays. (${RUN})`;

  const visitor = await registerVisitor(browser, WIDGET_URL, 'Grace Whitfield', email);
  await sendFromWidget(visitor, message);

  // Arrives without reloading the dashboard (Realtime), with the visitor's details
  await expect(agent.getByText(message).first()).toBeVisible({ timeout: 15_000 });
  await expect(agent.getByText(email).first()).toBeVisible();

  await replyFromDashboard(agent, message, reply);
  await expect(visitor.getByText(reply)).toBeVisible({ timeout: 15_000 });
});

test('agents only see chats on websites they own', async ({ browser }) => {
  const john = await signInAgent(browser, 'john.smith@example.com');
  const sarah = await signInAgent(browser, 'sarah.johnson@example.com');
  const email = `oscar.lindgren+${RUN}@example.com`;
  const message = `Startup question ${RUN}`;

  // A page on Sarah's website, served from the widget dev server so the visitor's
  // session storage works as it does on a real site
  const visitorContext = await browser.newContext();
  await visitorContext.route(`${WIDGET_URL}/e2e/sarah-site.html`, (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: `<!DOCTYPE html><html><body><h1>Tech Startup Landing</h1>
        <script type="module" src="/src/main.tsx" data-website-id="${SARAH_SITE_ID}"></script></body></html>`,
    })
  );
  const visitor = await visitorContext.newPage();
  await visitor.goto(`${WIDGET_URL}/e2e/sarah-site.html`, { waitUntil: 'networkidle' });
  await visitor.getByRole('button', { name: 'Open chat' }).click();
  await visitor.getByPlaceholder('Enter your name').fill('Oscar Lindgren');
  await visitor.getByPlaceholder('your@email.com').fill(email);
  await visitor.getByRole('button', { name: 'Start Chat' }).click();
  await expect(messageBox(visitor)).toBeVisible({ timeout: 20_000 });
  await sendFromWidget(visitor, message);

  await expect(sarah.getByText(message).first()).toBeVisible({ timeout: 15_000 });
  // John's dashboard was open the whole time; give Realtime the same chance, then check
  await john.waitForTimeout(3_000);
  await expect(john.getByText(message)).toHaveCount(0);
  await expect(john.getByText(email)).toHaveCount(0);
});
