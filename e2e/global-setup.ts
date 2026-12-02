import { chromium, FullConfig } from '@playwright/test';

async function globalSetup(config: FullConfig) {
  // Set up test database and environment
  console.log('Setting up E2E test environment...');

  // Initialize test data if needed
  // This could include:
  // - Setting up test database
  // - Creating test users
  // - Setting up mock data
  // - Starting additional services

  // For now, we'll do basic setup
  const browser = await chromium.launch();
  const page = await browser.newPage();
  
  try {
    // Check if services are running
    await page.goto('http://localhost:4000', { waitUntil: 'networkidle' });
    console.log('Dashboard service is running');
    
    await page.goto('http://localhost:4005', { waitUntil: 'networkidle' });
    console.log('Widget service is running');
    
  } catch (error) {
    console.error('Failed to verify services are running:', error);
    throw error;
  } finally {
    await browser.close();
  }

  console.log('E2E test environment setup complete');
}

export default globalSetup;