#!/usr/bin/env node

/**
 * Bundle Size Report Generator
 * 
 * Generates detailed bundle size reports with historical tracking,
 * optimization suggestions, and alerts.
 */

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const WIDGET_DIST_PATH = path.join(__dirname, '../apps/widget/dist');
const REPORT_DIR = path.join(__dirname, '../reports');
const HISTORY_FILE = path.join(REPORT_DIR, 'bundle-size-history.json');
const MAX_SIZE_KB = 50;
const WARNING_SIZE_KB = 40;
const MAX_SIZE_BYTES = MAX_SIZE_KB * 1024;
const WARNING_SIZE_BYTES = WARNING_SIZE_KB * 1024;

// Ensure reports directory exists
if (!fs.existsSync(REPORT_DIR)) {
  fs.mkdirSync(REPORT_DIR, { recursive: true });
}

/**
 * Analyzes a single file and returns size information
 */
function analyzeFile(filePath) {
  const stats = fs.statSync(filePath);
  const content = fs.readFileSync(filePath);
  const gzipSize = zlib.gzipSync(content).length;
  const brotliSize = zlib.brotliCompressSync(content).length;
  
  return {
    path: filePath,
    name: path.basename(filePath),
    rawSize: stats.size,
    gzipSize,
    brotliSize,
    compressionRatio: Math.round((1 - (gzipSize / stats.size)) * 100)
  };
}

/**
 * Gets all relevant files from the dist directory
 */
function getDistFiles() {
  if (!fs.existsSync(WIDGET_DIST_PATH)) {
    throw new Error(`Widget dist directory not found at ${WIDGET_DIST_PATH}`);
  }
  
  const files = fs.readdirSync(WIDGET_DIST_PATH);
  const relevantFiles = files.filter(file => {
    // Skip compressed files and stats files (they're not part of the actual widget bundle)
    if (file.endsWith('.gz') || file.endsWith('.br') || file.includes('stats.html')) {
      return false;
    }
    
    // Only include essential widget files
    return file.endsWith('.js') || file.endsWith('.css') || file === 'index.html';
  });
  
  return relevantFiles.map(file => 
    analyzeFile(path.join(WIDGET_DIST_PATH, file))
  );
}

/**
 * Loads bundle size history
 */
function loadHistory() {
  if (!fs.existsSync(HISTORY_FILE)) {
    return [];
  }
  
  try {
    return JSON.parse(fs.readFileSync(HISTORY_FILE, 'utf8'));
  } catch (error) {
    console.warn('Warning: Could not load bundle size history:', error.message);
    return [];
  }
}

/**
 * Saves current bundle size to history
 */
function saveToHistory(bundleData) {
  const history = loadHistory();
  
  const entry = {
    timestamp: new Date().toISOString(),
    commit: process.env.GITHUB_SHA || 'local',
    branch: process.env.GITHUB_REF_NAME || 'local',
    files: bundleData.files.map(f => ({
      name: f.name,
      rawSize: f.rawSize,
      gzipSize: f.gzipSize,
      brotliSize: f.brotliSize
    })),
    totalGzipSize: bundleData.totalGzipSize,
    totalRawSize: bundleData.totalRawSize
  };
  
  history.push(entry);
  
  // Keep only last 100 entries
  if (history.length > 100) {
    history.splice(0, history.length - 100);
  }
  
  fs.writeFileSync(HISTORY_FILE, JSON.stringify(history, null, 2));
  return entry;
}

/**
 * Analyzes bundle size trends
 */
function analyzeTrends(history) {
  if (history.length < 2) {
    return null;
  }
  
  const recent = history.slice(-10); // Last 10 builds
  const sizes = recent.map(entry => entry.totalGzipSize);
  
  // Calculate trend
  const firstSize = sizes[0];
  const lastSize = sizes[sizes.length - 1];
  const trend = lastSize - firstSize;
  const trendPercentage = Math.round((trend / firstSize) * 100);
  
  // Calculate average growth per build
  let totalGrowth = 0;
  for (let i = 1; i < sizes.length; i++) {
    totalGrowth += sizes[i] - sizes[i - 1];
  }
  const avgGrowthPerBuild = totalGrowth / (sizes.length - 1);
  
  return {
    trend,
    trendPercentage,
    avgGrowthPerBuild,
    dataPoints: sizes.length,
    isGrowing: trend > 0,
    projectedSize: lastSize + (avgGrowthPerBuild * 5) // 5 builds ahead
  };
}

/**
 * Generates optimization suggestions
 */
function generateOptimizationSuggestions(bundleData, trends) {
  const suggestions = [];
  
  // Size-based suggestions
  if (bundleData.totalGzipSize > WARNING_SIZE_BYTES) {
    suggestions.push({
      type: 'critical',
      title: 'Bundle size approaching/exceeding limit',
      description: 'Immediate action required to reduce bundle size',
      actions: [
        'Remove unused dependencies',
        'Use dynamic imports for non-critical features',
        'Enable advanced tree-shaking',
        'Consider code splitting'
      ]
    });
  }
  
  // Individual file analysis
  const largeFiles = bundleData.files.filter(f => f.gzipSize > 30 * 1024); // >30KB
  if (largeFiles.length > 0) {
    suggestions.push({
      type: 'warning',
      title: 'Large individual files detected',
      description: `${largeFiles.length} files are unusually large`,
      actions: largeFiles.map(f => `Optimize ${f.name} (${(f.gzipSize/1024).toFixed(2)}KB)`)
    });
  }
  
  // Compression efficiency
  const poorCompression = bundleData.files.filter(f => f.compressionRatio < 60);
  if (poorCompression.length > 0) {
    suggestions.push({
      type: 'info',
      title: 'Poor compression efficiency',
      description: 'Some files are not compressing well',
      actions: [
        'Check for binary content in JS files',
        'Remove debug code and comments',
        'Minify more aggressively'
      ]
    });
  }
  
  // Trend-based suggestions
  if (trends && trends.isGrowing && trends.trendPercentage > 10) {
    suggestions.push({
      type: 'warning',
      title: 'Bundle size growing rapidly',
      description: `Size increased by ${trends.trendPercentage}% over last ${trends.dataPoints} builds`,
      actions: [
        'Review recent changes for unnecessary additions',
        'Set up more frequent size monitoring',
        'Consider implementing size budgets per feature'
      ]
    });
  }
  
  return suggestions;
}

/**
 * Formats bytes to human readable format
 */
function formatBytes(bytes) {
  return `${(bytes / 1024).toFixed(2)}KB`;
}

/**
 * Generates the main report
 */
function generateReport() {
  console.log('🔍 Analyzing widget bundle...\n');
  
  const files = getDistFiles();
  const bundleData = {
    files,
    totalRawSize: files.reduce((sum, f) => sum + f.rawSize, 0),
    totalGzipSize: files.reduce((sum, f) => sum + f.gzipSize, 0),
    totalBrotliSize: files.reduce((sum, f) => sum + f.brotliSize, 0)
  };
  
  // Save to history
  const currentEntry = saveToHistory(bundleData);
  const history = loadHistory();
  const trends = analyzeTrends(history);
  
  // Generate suggestions
  const suggestions = generateOptimizationSuggestions(bundleData, trends);
  
  // Print header
  console.log('📦 LIVESPARK WIDGET BUNDLE REPORT');
  console.log('═'.repeat(80));
  
  // Current status
  const percentage = Math.round((bundleData.totalGzipSize / MAX_SIZE_BYTES) * 100);
  const status = bundleData.totalGzipSize > MAX_SIZE_BYTES ? '❌ EXCEEDS LIMIT' :
                bundleData.totalGzipSize > WARNING_SIZE_BYTES ? '⚠️  APPROACHING LIMIT' : '✅ WITHIN LIMITS';
  
  console.log(`Status: ${status}`);
  console.log(`Current Size: ${formatBytes(bundleData.totalGzipSize)} (${percentage}% of ${MAX_SIZE_KB}KB limit)`);
  console.log(`Remaining Budget: ${formatBytes(MAX_SIZE_BYTES - bundleData.totalGzipSize)}`);
  
  if (trends) {
    const trendIcon = trends.isGrowing ? '📈' : '📉';
    console.log(`Trend (last ${trends.dataPoints} builds): ${trendIcon} ${trends.trendPercentage > 0 ? '+' : ''}${trends.trendPercentage}%`);
  }
  
  console.log('');
  
  // File breakdown
  console.log('📊 FILE BREAKDOWN');
  console.log('─'.repeat(80));
  console.log('File'.padEnd(25) + 'Raw Size'.padStart(12) + 'Gzipped'.padStart(12) + 'Brotli'.padStart(12) + 'Compression'.padStart(12));
  console.log('─'.repeat(80));
  
  files.sort((a, b) => b.gzipSize - a.gzipSize).forEach(file => {
    console.log(
      file.name.padEnd(25) +
      formatBytes(file.rawSize).padStart(10) +
      formatBytes(file.gzipSize).padStart(10) +
      formatBytes(file.brotliSize).padStart(10) +
      `${file.compressionRatio}%`.padStart(10)
    );
  });
  
  console.log('─'.repeat(80));
  console.log(
    'TOTAL'.padEnd(25) +
    formatBytes(bundleData.totalRawSize).padStart(10) +
    formatBytes(bundleData.totalGzipSize).padStart(10) +
    formatBytes(bundleData.totalBrotliSize).padStart(10) +
    `${Math.round((1 - (bundleData.totalGzipSize / bundleData.totalRawSize)) * 100)}%`.padStart(10)
  );
  
  console.log('');
  
  // Optimization suggestions
  if (suggestions.length > 0) {
    console.log('💡 OPTIMIZATION SUGGESTIONS');
    console.log('─'.repeat(80));
    
    suggestions.forEach((suggestion, index) => {
      const icon = suggestion.type === 'critical' ? '🚨' :
                  suggestion.type === 'warning' ? '⚠️' : 'ℹ️';
      
      console.log(`${icon} ${suggestion.title}`);
      console.log(`   ${suggestion.description}`);
      suggestion.actions.forEach(action => {
        console.log(`   • ${action}`);
      });
      
      if (index < suggestions.length - 1) console.log('');
    });
    
    console.log('');
  }
  
  // Historical comparison
  if (history.length > 1) {
    console.log('📈 HISTORICAL COMPARISON');
    console.log('─'.repeat(80));
    
    const recentHistory = history.slice(-5).reverse();
    recentHistory.forEach((entry, index) => {
      const date = new Date(entry.timestamp).toLocaleDateString();
      const size = formatBytes(entry.totalGzipSize);
      const isCurrent = index === 0;
      const prefix = isCurrent ? '→' : ' ';
      
      console.log(`${prefix} ${date.padEnd(12)} ${size.padStart(10)} ${entry.branch || 'unknown'}`);
    });
    
    console.log('');
  }
  
  // Summary
  console.log('📋 SUMMARY');
  console.log('─'.repeat(80));
  console.log(`• Bundle contains ${files.length} files`);
  console.log(`• Total size: ${formatBytes(bundleData.totalGzipSize)} (${percentage}% of limit)`);
  console.log(`• Compression efficiency: ${Math.round((1 - (bundleData.totalGzipSize / bundleData.totalRawSize)) * 100)}%`);
  
  if (trends) {
    console.log(`• Size trend: ${trends.isGrowing ? 'Growing' : 'Shrinking'} (${trends.trendPercentage}% over last ${trends.dataPoints} builds)`);
    
    if (trends.projectedSize > MAX_SIZE_BYTES) {
      console.log(`• ⚠️  Projected to exceed limit in ~5 builds (${formatBytes(trends.projectedSize)})`);
    }
  }
  
  console.log(`• Suggestions: ${suggestions.length} optimization${suggestions.length !== 1 ? 's' : ''} available`);
  
  // Return exit code
  return bundleData.totalGzipSize > MAX_SIZE_BYTES ? 1 : 0;
}

// Run the report
if (require.main === module) {
  try {
    const exitCode = generateReport();
    process.exit(exitCode);
  } catch (error) {
    console.error('❌ Bundle analysis failed:', error.message);
    process.exit(1);
  }
}

module.exports = {
  generateReport,
  analyzeFile,
  getDistFiles,
  loadHistory,
  saveToHistory
};