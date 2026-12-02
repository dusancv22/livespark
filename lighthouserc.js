module.exports = {
  ci: {
    collect: {
      url: [
        'http://localhost:3000', // Dashboard
        'http://localhost:3001', // Widget
      ],
      startServerCommand: 'pnpm dev',
      startServerReadyPattern: 'ready',
      numberOfRuns: 3,
    },
    assert: {
      assertions: {
        'categories:performance': ['error', { minScore: 0.8 }],
        'categories:accessibility': ['error', { minScore: 0.9 }],
        'categories:best-practices': ['error', { minScore: 0.8 }],
        'categories:seo': ['error', { minScore: 0.8 }],
        'resource-summary:script:size': ['error', { maxNumericValue: 51200 }], // 50KB for widget
        'first-contentful-paint': ['error', { maxNumericValue: 2000 }],
        'interactive': ['error', { maxNumericValue: 3000 }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1 }],
      },
    },
    upload: {
      target: 'temporary-public-storage',
    },
  },
};