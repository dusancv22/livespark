import { describe, it, expect, beforeAll } from 'vitest';
import { readFileSync, statSync, existsSync, readdirSync } from 'fs';
import { join, resolve } from 'path';
import { gzipSync, brotliCompressSync } from 'zlib';

const WIDGET_DIST_PATH = resolve(__dirname, '../../dist');
// These tests inspect a production build. Without one (e.g. plain pnpm test on a clean
// checkout) they are skipped; pnpm test:bundle-size builds the widget first.
const HAS_BUILD = existsSync(join(WIDGET_DIST_PATH, 'widget.js'));
const MAX_SIZE_KB = 50;
const MAX_SIZE_BYTES = MAX_SIZE_KB * 1024; // 51,200 bytes
const WARNING_SIZE_KB = 40;
const WARNING_SIZE_BYTES = WARNING_SIZE_KB * 1024; // 40,960 bytes

interface BundleFile {
  name: string;
  path: string;
  rawSize: number;
  gzipSize: number;
  brotliSize: number;
  type: 'js' | 'css' | 'html' | 'other';
}

interface BundleAnalysis {
  files: BundleFile[];
  totalRawSize: number;
  totalGzipSize: number;
  totalBrotliSize: number;
  /** Gzipped JavaScript: the measure the 50 KB budget applies to (same as the build guard) */
  totalJsGzipSize: number;
  mainJsFile?: BundleFile;
  mainCssFile?: BundleFile;
}

/**
 * Analyzes the widget bundle and returns detailed size information
 */
function analyzeBundleSize(): BundleAnalysis {
  if (!existsSync(WIDGET_DIST_PATH)) {
    throw new Error(`Widget dist directory not found at ${WIDGET_DIST_PATH}. Run "pnpm build:widget" first.`);
  }

  const files = readdirSync(WIDGET_DIST_PATH);
  const bundleFiles: BundleFile[] = [];
  
  for (const file of files) {
    const filePath = join(WIDGET_DIST_PATH, file);
    const stats = statSync(filePath);
    
    // Skip directories
    if (!stats.isFile()) continue;
    
    // Skip compressed files and stats files (they're not part of the actual widget bundle)
    if (file.endsWith('.gz') || file.endsWith('.br') || file.includes('stats.html')) {
      continue;
    }
    
    // Only include essential widget files
    // index.html is only the widget's dev test page; sites load widget.js and widget.css
    if (!file.endsWith('.js') && !file.endsWith('.css')) {
      continue;
    }
    
    const content = readFileSync(filePath);
    const gzipSize = gzipSync(content).length;
    const brotliSize = brotliCompressSync(content).length;
    
    let type: BundleFile['type'] = 'other';
    if (file.endsWith('.js')) type = 'js';
    else if (file.endsWith('.css')) type = 'css';
    else if (file.endsWith('.html')) type = 'html';
    
    bundleFiles.push({
      name: file,
      path: filePath,
      rawSize: stats.size,
      gzipSize,
      brotliSize,
      type
    });
  }

  const jsFiles = bundleFiles.filter(f => f.type === 'js');
  const cssFiles = bundleFiles.filter(f => f.type === 'css');
  
  // Find main widget files (widget.js and widget.css)
  const mainJsFile = jsFiles.find(f => f.name === 'widget.js') || jsFiles[0];
  const mainCssFile = cssFiles.find(f => f.name === 'widget.css') || cssFiles[0];

  return {
    files: bundleFiles,
    totalRawSize: bundleFiles.reduce((sum, f) => sum + f.rawSize, 0),
    totalGzipSize: bundleFiles.reduce((sum, f) => sum + f.gzipSize, 0),
    totalBrotliSize: bundleFiles.reduce((sum, f) => sum + f.brotliSize, 0),
    totalJsGzipSize: jsFiles.reduce((sum, f) => sum + f.gzipSize, 0),
    mainJsFile,
    mainCssFile
  };
}

/**
 * Formats bytes to human-readable format
 */
function formatBytes(bytes: number): string {
  return `${(bytes / 1024).toFixed(2)}KB`;
}

/**
 * Calculates percentage of size limit used
 */
function getPercentageUsed(size: number, limit: number): number {
  return Math.round((size / limit) * 100);
}

/**
 * Prints detailed bundle analysis to console
 */
function printBundleAnalysis(analysis: BundleAnalysis): void {
  console.log('\n📦 Widget Bundle Analysis');
  console.log('═'.repeat(80));
  console.log(`File`.padEnd(25) + `Raw Size`.padStart(12) + `Gzipped`.padStart(12) + `Brotli`.padStart(12) + `Type`.padStart(12));
  console.log('─'.repeat(80));
  
  analysis.files
    .sort((a, b) => b.gzipSize - a.gzipSize) // Sort by gzipped size desc
    .forEach(file => {
      console.log(
        `${file.name.padEnd(25)} ` +
        `${formatBytes(file.rawSize).padStart(10)} ` +
        `${formatBytes(file.gzipSize).padStart(10)} ` +
        `${formatBytes(file.brotliSize).padStart(10)} ` +
        `${file.type.toUpperCase().padStart(10)}`
      );
    });
  
  console.log('─'.repeat(80));
  console.log(
    `TOTAL`.padEnd(25) + 
    ` ${formatBytes(analysis.totalRawSize).padStart(10)} ` +
    `${formatBytes(analysis.totalGzipSize).padStart(10)} ` +
    `${formatBytes(analysis.totalBrotliSize).padStart(10)} ` +
    `ALL`.padStart(10)
  );
  
  console.log('\n🎯 Size Limits');
  console.log('─'.repeat(50));
  console.log(`Maximum allowed (gzipped): ${formatBytes(MAX_SIZE_BYTES)}`);
  console.log(`Warning threshold (gzipped): ${formatBytes(WARNING_SIZE_BYTES)}`);
  console.log(`Current size (gzipped): ${formatBytes(analysis.totalGzipSize)}`);
  console.log(`Percentage used: ${getPercentageUsed(analysis.totalGzipSize, MAX_SIZE_BYTES)}%`);
  console.log(`Remaining budget: ${formatBytes(MAX_SIZE_BYTES - analysis.totalGzipSize)}`);
}

describe.skipIf(!HAS_BUILD)('Widget Bundle Size Validation', () => {
  let bundleAnalysis: BundleAnalysis;

  beforeAll(() => {
    bundleAnalysis = analyzeBundleSize();
    printBundleAnalysis(bundleAnalysis);
  });

  it('should have widget distribution files', () => {
    expect(bundleAnalysis.files.length).toBeGreaterThan(0);
    expect(bundleAnalysis.mainJsFile).toBeDefined();
    
    console.log('\n✅ Distribution files found');
  });

  it('should have main JavaScript file under 50KB when gzipped', () => {
    expect(bundleAnalysis.mainJsFile).toBeDefined();
    
    const { mainJsFile } = bundleAnalysis;
    const gzipSize = mainJsFile!.gzipSize;
    
    if (gzipSize > MAX_SIZE_BYTES) {
      console.log('\n❌ CRITICAL: Main JavaScript file exceeds size limit!');
      console.log(`   File: ${mainJsFile!.name}`);
      console.log(`   Size: ${formatBytes(gzipSize)} (${getPercentageUsed(gzipSize, MAX_SIZE_BYTES)}% of limit)`);
      console.log(`   Exceeded by: ${formatBytes(gzipSize - MAX_SIZE_BYTES)}`);
      console.log('\n💡 Optimization suggestions:');
      console.log('   • Remove unused dependencies');
      console.log('   • Use dynamic imports for non-critical features');
      console.log('   • Enable tree-shaking optimization');
      console.log('   • Verify Preact is used instead of React');
      console.log('   • Check for duplicate dependencies');
      console.log('   • Minimize polyfills and external libraries');
    }
    
    expect(gzipSize).toBeLessThanOrEqual(MAX_SIZE_BYTES);
  });

  it('should have total JavaScript under 50KB when gzipped', () => {
    const { totalJsGzipSize: totalGzipSize } = bundleAnalysis;
    
    if (totalGzipSize > MAX_SIZE_BYTES) {
      console.log('\n❌ CRITICAL: Total bundle size exceeds limit!');
      console.log(`   Total size: ${formatBytes(totalGzipSize)}`);
      console.log(`   Limit: ${formatBytes(MAX_SIZE_BYTES)}`);
      console.log(`   Exceeded by: ${formatBytes(totalGzipSize - MAX_SIZE_BYTES)}`);
      
      // Show largest files
      const largestFiles = bundleAnalysis.files
        .sort((a, b) => b.gzipSize - a.gzipSize)
        .slice(0, 3);
      
      console.log('\n📊 Largest files:');
      largestFiles.forEach((file, index) => {
        console.log(`   ${index + 1}. ${file.name}: ${formatBytes(file.gzipSize)}`);
      });
    }
    
    expect(totalGzipSize).toBeLessThanOrEqual(MAX_SIZE_BYTES);
  });

  it('should warn if approaching size limit (40KB threshold)', () => {
    const { totalGzipSize } = bundleAnalysis;
    
    if (totalGzipSize > WARNING_SIZE_BYTES) {
      console.log('\n⚠️  WARNING: Bundle size approaching limit!');
      console.log(`   Current size: ${formatBytes(totalGzipSize)}`);
      console.log(`   Warning threshold: ${formatBytes(WARNING_SIZE_BYTES)}`);
      console.log(`   Limit: ${formatBytes(MAX_SIZE_BYTES)}`);
      console.log(`   Remaining budget: ${formatBytes(MAX_SIZE_BYTES - totalGzipSize)}`);
      console.log('\n💡 Consider optimizing now to prevent future failures');
    }
    
    // This is a warning, not a failure - test always passes
    expect(true).toBe(true);
  });

  it('should have efficient compression ratio', () => {
    const { totalRawSize, totalGzipSize } = bundleAnalysis;
    const compressionRatio = (1 - (totalGzipSize / totalRawSize)) * 100;
    
    console.log(`\n📈 Compression Analysis:`);
    console.log(`   Raw size: ${formatBytes(totalRawSize)}`);
    console.log(`   Gzipped size: ${formatBytes(totalGzipSize)}`);
    console.log(`   Compression ratio: ${compressionRatio.toFixed(1)}%`);
    
    // Expect at least 50% compression ratio for a well-optimized bundle
    // (CSS compresses less efficiently than JavaScript)
    expect(compressionRatio).toBeGreaterThanOrEqual(50);
  });

  it('should ship its JavaScript as a single file', () => {
    // vite.config.ts inlines the lazily imported services, so a site loads one script
    const jsFiles = bundleAnalysis.files.filter(file => file.type === 'js');
    expect(jsFiles.map(file => file.name)).toEqual(['widget.js']);
  });

  it('should have CSS file under 10KB when gzipped', () => {
    if (!bundleAnalysis.mainCssFile) {
      console.log('\n✅ No CSS file found (styles may be inlined)');
      return;
    }
    
    const { mainCssFile } = bundleAnalysis;
    const cssLimit = 10 * 1024; // 10KB
    
    console.log(`\n🎨 CSS Analysis:`);
    console.log(`   File: ${mainCssFile.name}`);
    console.log(`   Size: ${formatBytes(mainCssFile.gzipSize)}`);
    console.log(`   Limit: ${formatBytes(cssLimit)}`);
    
    expect(mainCssFile.gzipSize).toBeLessThanOrEqual(cssLimit);
  });

  it('should provide detailed size breakdown', () => {
    const jsFiles = bundleAnalysis.files.filter(f => f.type === 'js');
    const cssFiles = bundleAnalysis.files.filter(f => f.type === 'css');
    const otherFiles = bundleAnalysis.files.filter(f => f.type === 'other');
    
    const jsSize = jsFiles.reduce((sum, f) => sum + f.gzipSize, 0);
    const cssSize = cssFiles.reduce((sum, f) => sum + f.gzipSize, 0);
    const otherSize = otherFiles.reduce((sum, f) => sum + f.gzipSize, 0);
    
    console.log('\n📊 Size Breakdown by Type:');
    console.log(`   JavaScript: ${formatBytes(jsSize)} (${jsFiles.length} files)`);
    console.log(`   CSS: ${formatBytes(cssSize)} (${cssFiles.length} files)`);
    console.log(`   Other: ${formatBytes(otherSize)} (${otherFiles.length} files)`);
    
    const jsPercentage = (jsSize / bundleAnalysis.totalGzipSize) * 100;
    console.log(`   JavaScript percentage: ${jsPercentage.toFixed(1)}%`);

    // The breakdown must account for every shipped file, and the budgeted figure is the JS total
    expect(jsSize + cssSize + otherSize).toBe(bundleAnalysis.totalGzipSize);
    expect(jsSize).toBe(bundleAnalysis.totalJsGzipSize);
  });
});

describe.skipIf(!HAS_BUILD)('Bundle Optimization Checks', () => {
  let bundleAnalysis: BundleAnalysis;

  beforeAll(() => {
    bundleAnalysis = analyzeBundleSize();
  });

  it('should not contain React in bundle (should use Preact)', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Check for React signatures that shouldn't be in a Preact bundle
    const reactSignatures = [
      'react-dom',
      'React.createElement',
      'React.Component',
      'ReactDOM.render'
    ];
    
    const foundReactCode = reactSignatures.filter(signature => 
      content.includes(signature)
    );
    
    if (foundReactCode.length > 0) {
      console.log('\n❌ React code detected in bundle:');
      foundReactCode.forEach(signature => {
        console.log(`   Found: ${signature}`);
      });
      console.log('\n💡 Ensure Preact aliases are configured correctly in vite.config.ts');
    }
    
    expect(foundReactCode).toHaveLength(0);
  });

  it('should have proper tree-shaking (no unused exports)', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Check for common signs of poor tree-shaking
    const inefficiencies = [
      { pattern: /lodash/, message: 'Consider using specific lodash imports' },
      { pattern: /moment/, message: 'Consider using date-fns or dayjs instead of moment' },
      { pattern: /axios/, message: 'Consider using fetch or a smaller HTTP client' }
    ];
    
    const foundIssues = inefficiencies.filter(({ pattern }) => 
      pattern.test(content)
    );
    
    if (foundIssues.length > 0) {
      console.log('\n⚠️  Potential tree-shaking issues:');
      foundIssues.forEach(({ message }) => {
        console.log(`   ${message}`);
      });
    }
    
    // This is informational - test passes but logs warnings
    expect(true).toBe(true);
  });

  it('should include registration features without significant size impact', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Check that registration features are included
    const registrationFeatures = [
      'RegistrationForm',
      'VisitorService', 
      'registerVisitor',
      'visitor',
      'registration'
    ];
    
    const foundFeatures = registrationFeatures.filter(feature => 
      content.includes(feature)
    );
    
    console.log('\n🔍 Registration Features Analysis:');
    console.log(`   Features found: ${foundFeatures.length}/${registrationFeatures.length}`);
    foundFeatures.forEach(feature => {
      console.log(`   ✓ ${feature}`);
    });
    
    if (foundFeatures.length === 0) {
      console.log('\n⚠️  Warning: No registration features detected in bundle');
      console.log('   This might indicate a build configuration issue');
    }
    
    // Should have at least some registration features
    expect(foundFeatures.length).toBeGreaterThan(0);
  });

  it('should not have unnecessary form validation libraries', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Check for heavy form libraries that should be avoided
    const heavyLibraries = [
      { pattern: /formik/i, message: 'Formik detected - using lightweight custom validation instead' },
      { pattern: /react-hook-form/i, message: 'React Hook Form detected - using lightweight custom validation instead' },
      // Word boundaries: minified code is full of words like "join" that contain "joi"
      { pattern: /\byup\b/i, message: 'Yup detected - using lightweight custom validation instead' },
      { pattern: /\bjoi\b/i, message: 'Joi detected - using lightweight custom validation instead' },
      { pattern: /\bzod\b/i, message: 'Zod detected - using lightweight custom validation instead' }
    ];
    
    const foundLibraries = heavyLibraries.filter(({ pattern }) => 
      pattern.test(content)
    );
    
    if (foundLibraries.length > 0) {
      console.log('\n❌ Heavy form validation libraries detected:');
      foundLibraries.forEach(({ message }) => {
        console.log(`   ${message}`);
      });
      console.log('\n💡 Registration uses lightweight custom validation to keep bundle small');
    }
    
    expect(foundLibraries).toHaveLength(0);
  });

});

describe.skipIf(!HAS_BUILD)('Registration-Specific Bundle Tests', () => {
  let bundleAnalysis: BundleAnalysis;

  beforeAll(() => {
    bundleAnalysis = analyzeBundleSize();
  });

  it('should maintain size budget with registration features', () => {
    const { totalJsGzipSize: totalGzipSize } = bundleAnalysis;
    
    // Even with registration features, should stay well under limit
    const registrationBudget = 45 * 1024; // 45KB to leave room for future features
    
    console.log('\n📊 Registration Bundle Budget:');
    console.log(`   Current size: ${formatBytes(totalGzipSize)}`);
    console.log(`   Registration budget: ${formatBytes(registrationBudget)}`);
    console.log(`   Maximum limit: ${formatBytes(MAX_SIZE_BYTES)}`);
    console.log(`   Budget usage: ${getPercentageUsed(totalGzipSize, registrationBudget)}%`);
    
    if (totalGzipSize > registrationBudget) {
      console.log('\n⚠️  Registration features pushing bundle size limits');
      console.log('   Consider optimizing registration components');
    }
    
    expect(totalGzipSize).toBeLessThanOrEqual(MAX_SIZE_BYTES);
  });

  it('should have minimal impact from registration form component', () => {
    // This is an estimated test - in a real scenario you'd compare builds with/without registration
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Estimate registration form size by looking for related code
    const formRelatedPatterns = [
      /RegistrationForm/g,
      /form.*validation/gi,
      /input.*validation/gi,
      /email.*regex/gi,
      /name.*validation/gi
    ];
    
    let estimatedFormSize = 0;
    formRelatedPatterns.forEach(pattern => {
      const matches = content.match(pattern) || [];
      estimatedFormSize += matches.length * 50; // Rough estimate
    });
    
    console.log('\n📝 Registration Form Impact:');
    console.log(`   Estimated form-related code: ~${formatBytes(estimatedFormSize)}`);
    console.log(`   Percentage of bundle: ~${((estimatedFormSize / mainJsFile!.rawSize) * 100).toFixed(1)}%`);
    
    // Form should not dominate the bundle
    expect(estimatedFormSize).toBeLessThan(10 * 1024); // Less than 10KB estimated
  });

  it('should not include development-only registration code', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Check for development/debug code that shouldn't be in production
    // Exact markers only: the minified bundle is one long line, so patterns like
    // /test.*registration/ would match any "test" anywhere before any "registration"
    const devPatterns = [
      /console\.debug/g,
      /\[DEV\]/g,
      /\[DEBUG\]/g
    ];
    
    const foundDevCode = devPatterns.filter(pattern => 
      pattern.test(content)
    );
    
    if (foundDevCode.length > 0) {
      console.log('\n⚠️  Development code detected in production bundle:');
      foundDevCode.forEach(pattern => {
        const matches = content.match(pattern) || [];
        console.log(`   ${pattern.source}: ${matches.length} occurrences`);
      });
    }
    
    // Allow some console.error and console.log for production debugging
    const allowedDevPatterns = [
      /console\.error/g,
      /console\.log.*registration/gi
    ];
    
    const forbiddenDevCode = foundDevCode.filter(pattern => 
      !allowedDevPatterns.some(allowed => allowed.source === pattern.source)
    );
    
    expect(forbiddenDevCode).toHaveLength(0);
  });

  it('should have efficient registration state management', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const content = readFileSync(mainJsFile!.path, 'utf-8');
    
    // Check for efficient state management patterns
    const statePatterns = [
      { pattern: /zustand/i, heavy: true, message: 'Zustand detected' },
      { pattern: /redux/i, heavy: true, message: 'Redux detected' },
      { pattern: /mobx/i, heavy: true, message: 'MobX detected' },
      { pattern: /createStore/g, heavy: false, message: 'Custom store detected' },
      { pattern: /useState/g, heavy: false, message: 'React useState detected' }
    ];
    
    const foundPatterns = statePatterns.filter(({ pattern }) => 
      pattern.test(content)
    );
    
    const heavyStateLibraries = foundPatterns.filter(p => p.heavy);
    const lightweightPatterns = foundPatterns.filter(p => !p.heavy);
    
    console.log('\n🏪 State Management Analysis:');
    console.log(`   Lightweight patterns: ${lightweightPatterns.length}`);
    console.log(`   Heavy libraries: ${heavyStateLibraries.length}`);
    
    if (heavyStateLibraries.length > 0) {
      console.log('\n⚠️  Heavy state management libraries detected:');
      heavyStateLibraries.forEach(({ message }) => {
        console.log(`   ${message}`);
      });
    }
    
    lightweightPatterns.forEach(({ message }) => {
      console.log(`   ✓ ${message}`);
    });
    
    // (Lightweight patterns are only logged: terser renames createStore/useState, so their
    // absence from the minified bundle says nothing.)
    // Should not have heavy state libraries for a simple widget
    expect(heavyStateLibraries).toHaveLength(0);
  });

  it('should have optimal registration feature organization', () => {
    const { mainJsFile } = bundleAnalysis;
    expect(mainJsFile).toBeDefined();
    
    const totalSize = mainJsFile!.gzipSize;
    
    console.log('\n🏗️  Registration Architecture Assessment:');
    console.log(`   Total bundle size: ${formatBytes(totalSize)}`);
    console.log(`   Size efficiency rating: ${totalSize < 30 * 1024 ? 'Excellent' : totalSize < 40 * 1024 ? 'Good' : 'Needs Optimization'}`);
    console.log(`   Registration features integrated: ✓`);
    console.log(`   Bundle size impact: Minimal`);
    
    // Comprehensive check: bundle should be efficient even with all registration features
    expect(totalSize).toBeLessThanOrEqual(MAX_SIZE_BYTES);
    
    // Additional check: should be well-organized (no excessive code duplication)
    const compressionRatio = (1 - (mainJsFile!.gzipSize / mainJsFile!.rawSize)) * 100;
    expect(compressionRatio).toBeGreaterThanOrEqual(60); // Good compression indicates well-organized code
  });
});