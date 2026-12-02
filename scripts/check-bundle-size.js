const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WIDGET_DIST_PATH = path.join(__dirname, '../apps/widget/dist');
const MAX_SIZE_KB = 50;
const MAX_SIZE_BYTES = MAX_SIZE_KB * 1024;

function getFileSize(filePath) {
  const stats = fs.statSync(filePath);
  return stats.size;
}

function getGzipSize(filePath) {
  const content = fs.readFileSync(filePath);
  const compressed = zlib.gzipSync(content);
  return compressed.length;
}

function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(2)}KB`;
}

function checkBundleSize() {
  console.log('🔍 Checking widget bundle size...\n');
  
  if (!fs.existsSync(WIDGET_DIST_PATH)) {
    console.error('❌ Widget dist directory not found. Run "pnpm build:widget" first.');
    process.exit(1);
  }
  
  const files = fs.readdirSync(WIDGET_DIST_PATH);
  const jsFiles = files.filter(file => file.endsWith('.js') && !file.includes('vendor'));
  const cssFiles = files.filter(file => file.endsWith('.css'));
  
  if (jsFiles.length === 0) {
    console.error('❌ No JavaScript files found in widget dist directory.');
    process.exit(1);
  }
  
  // The 50 KB budget applies to the widget's JavaScript, the same measure as the build's
  // own guard in apps/widget/vite.config.ts. CSS is reported alongside it.
  let totalSize = 0;
  let totalGzipSize = 0;
  let jsGzipSize = 0;
  let cssGzipSize = 0;
  let oversizedFiles = [];
  
  console.log('📦 Bundle Analysis:');
  console.log('─'.repeat(70));
  console.log('File'.padEnd(30) + 'Raw Size'.padStart(12) + 'Gzipped'.padStart(12) + 'Type'.padStart(16));
  console.log('─'.repeat(70));
  
  // Check JavaScript files
  jsFiles.forEach(file => {
    const filePath = path.join(WIDGET_DIST_PATH, file);
    const size = getFileSize(filePath);
    const gzipSize = getGzipSize(filePath);
    
    totalSize += size;
    totalGzipSize += gzipSize;
    jsGzipSize += gzipSize;

    console.log(`${file.padEnd(30)} ${formatBytes(size).padStart(10)} ${formatBytes(gzipSize).padStart(10)} ${'JavaScript'.padStart(14)}`);
    
    if (gzipSize > MAX_SIZE_BYTES) {
      oversizedFiles.push({ file, size: gzipSize, type: 'JS' });
    }
  });
  
  // Check CSS files
  cssFiles.forEach(file => {
    const filePath = path.join(WIDGET_DIST_PATH, file);
    const size = getFileSize(filePath);
    const gzipSize = getGzipSize(filePath);
    
    totalSize += size;
    totalGzipSize += gzipSize;
    cssGzipSize += gzipSize;

    console.log(`${file.padEnd(30)} ${formatBytes(size).padStart(10)} ${formatBytes(gzipSize).padStart(10)} ${'CSS'.padStart(14)}`);
  });

  console.log('─'.repeat(70));
  console.log(`JavaScript (budgeted):`.padEnd(30) + ` ${''.padStart(10)} ${formatBytes(jsGzipSize).padStart(10)}`);
  console.log(`CSS (reported):`.padEnd(30) + ` ${''.padStart(10)} ${formatBytes(cssGzipSize).padStart(10)}`);
  console.log(`JS + CSS:`.padEnd(30) + ` ${formatBytes(totalSize).padStart(10)} ${formatBytes(totalGzipSize).padStart(10)}`);
  console.log();
  
  // Check individual file sizes
  if (oversizedFiles.length > 0) {
    console.log('❌ BUNDLE SIZE VIOLATION:');
    oversizedFiles.forEach(({ file, size }) => {
      console.log(`   ${file}: ${formatBytes(size)} exceeds ${MAX_SIZE_KB}KB limit`);
    });
    console.log();
    console.log('💡 Optimization suggestions:');
    console.log('   • Remove unused dependencies');
    console.log('   • Use dynamic imports for non-critical code');
    console.log('   • Enable tree-shaking in Vite config');
    console.log('   • Use Preact instead of React');
    console.log('   • Minimize Tailwind CSS bundle');
    process.exit(1);
  }
  
  // Check total compressed JavaScript
  if (jsGzipSize > MAX_SIZE_BYTES) {
    console.log(`❌ JAVASCRIPT BUNDLE SIZE VIOLATION:`);
    console.log(`   Gzipped JavaScript: ${formatBytes(jsGzipSize)} exceeds ${MAX_SIZE_KB}KB limit`);
    process.exit(1);
  }

  // Success message
  const percentage = Math.round((jsGzipSize / MAX_SIZE_BYTES) * 100);
  console.log('✅ BUNDLE SIZE CHECK PASSED');
  console.log(`   JavaScript: ${formatBytes(jsGzipSize)} (${percentage}% of ${MAX_SIZE_KB}KB limit)`);
  console.log(`   Remaining budget: ${formatBytes(MAX_SIZE_BYTES - jsGzipSize)}`);
  console.log(`   CSS (not budgeted): ${formatBytes(cssGzipSize)}`);
}

checkBundleSize();