import { defineConfig } from 'vite';
import preact from '@preact/preset-vite';
import { resolve } from 'path';
import { visualizer } from 'rollup-plugin-visualizer';
import viteCompression from 'vite-plugin-compression';
import { Plugin } from 'rollup';
import { statSync, readFileSync } from 'fs';
import { gzipSync } from 'zlib';

// Bundle size monitoring plugin
function bundleSizeMonitor(): Plugin {
  return {
    name: 'bundle-size-monitor',
    writeBundle(options, bundle) {
      const MAX_SIZE_KB = 50;
      const WARNING_SIZE_KB = 40;
      const MAX_SIZE_BYTES = MAX_SIZE_KB * 1024;
      const WARNING_SIZE_BYTES = WARNING_SIZE_KB * 1024;

      console.log('\n📦 Bundle Size Analysis:');
      console.log('─'.repeat(60));

      let totalGzipSize = 0;
      let hasWarning = false;
      let hasError = false;

      for (const [fileName, chunk] of Object.entries(bundle)) {
        if (chunk.type === 'chunk' && fileName.endsWith('.js')) {
          // Calculate gzipped size
          const code = typeof chunk.code === 'string' ? chunk.code : '';
          const gzipSize = gzipSync(Buffer.from(code)).length;
          totalGzipSize += gzipSize;

          const sizeKB = (gzipSize / 1024).toFixed(2);
          const status = gzipSize > MAX_SIZE_BYTES ? '❌' : 
                        gzipSize > WARNING_SIZE_BYTES ? '⚠️' : '✅';

          console.log(`${status} ${fileName}: ${sizeKB}KB (gzipped)`);

          if (gzipSize > MAX_SIZE_BYTES) {
            hasError = true;
          } else if (gzipSize > WARNING_SIZE_BYTES) {
            hasWarning = true;
          }
        }
      }

      console.log('─'.repeat(60));
      const totalKB = (totalGzipSize / 1024).toFixed(2);
      const percentage = Math.round((totalGzipSize / MAX_SIZE_BYTES) * 100);
      
      if (totalGzipSize > MAX_SIZE_BYTES) {
        console.log(`❌ TOTAL: ${totalKB}KB (${percentage}% - EXCEEDS LIMIT!)`);
        hasError = true;
      } else if (totalGzipSize > WARNING_SIZE_BYTES) {
        console.log(`⚠️  TOTAL: ${totalKB}KB (${percentage}% - approaching limit)`);
        hasWarning = true;
      } else {
        console.log(`✅ TOTAL: ${totalKB}KB (${percentage}% of ${MAX_SIZE_KB}KB limit)`);
      }

      if (hasError) {
        console.log('\n🚨 Bundle size exceeds 50KB limit!');
        console.log('💡 Optimization suggestions:');
        console.log('   • Remove unused dependencies');
        console.log('   • Use dynamic imports');
        console.log('   • Enable tree-shaking');
        console.log('   • Check for duplicate code');
        // Don't fail the build in development, just warn
        if (process.env.NODE_ENV === 'production') {
          throw new Error('Bundle size exceeds limit!');
        }
      } else if (hasWarning) {
        console.log('\n⚠️  Bundle size approaching limit - consider optimizing');
      }

      console.log(`📊 Remaining budget: ${((MAX_SIZE_BYTES - totalGzipSize) / 1024).toFixed(2)}KB\n`);
    }
  };
}

export default defineConfig({
  plugins: [
    preact(),
    // Bundle size monitoring (runs during build)
    bundleSizeMonitor(),
    // Gzip compression for production
    viteCompression({
      algorithm: 'gzip',
      ext: '.gz',
      threshold: 1024, // Only compress files larger than 1KB
    }),
    // Brotli compression for production
    viteCompression({
      algorithm: 'brotliCompress',
      ext: '.br',
      threshold: 1024,
    }),
    // Bundle analyzer (generate stats.json)
    visualizer({
      filename: 'dist/stats.html',
      open: false,
      gzipSize: true,
      brotliSize: true,
      template: 'treemap', // Better visualization
    }),
  ],
  
  // Optimize for small bundle size
  build: {
    target: 'es2018',
    minify: 'terser',
    cssMinify: true,
    outDir: 'dist',
    // The widget is one script on third-party pages; the modulepreload polyfill only adds bytes
    modulePreload: { polyfill: false },

    rollupOptions: {
      treeshake: {
        preset: 'recommended',
      },
      output: {
        entryFileNames: 'widget.js',
        // Every visitor needs the lazily imported services anyway, so ship them inside
        // widget.js instead of extra chunks with their own loader overhead
        inlineDynamicImports: true,
        chunkFileNames: 'chunk.[hash].js',
        assetFileNames: (assetInfo) => {
          if (assetInfo.name?.endsWith('.css')) {
            return 'widget.css';
          }
          return 'assets/[name].[hash].[ext]';
        },
        manualChunks: undefined, // Let Vite handle chunking automatically
      },
    },
    
    // Simplified terser options 
    terserOptions: {
      compress: {
        drop_console: true,
      },
      mangle: true,
    },
    
    chunkSizeWarningLimit: 40, // Warn at 40KB to give buffer before 50KB limit
    
    // Additional size optimizations
    reportCompressedSize: true,
    sourcemap: false, // Disable sourcemaps in production to reduce size
  },
  
  // Resolve configuration for monorepo
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
      // Preact aliases to avoid accidental React imports
      'react': 'preact/compat',
      'react-dom': 'preact/compat',
    },
  },
  
  // Development server
  server: {
    port: 4005,
    host: true,
    cors: true,
  },
  
  // Define globals
  define: {
    'process.env.NODE_ENV': JSON.stringify(process.env.NODE_ENV || 'development'),
  },
  
  // CSS configuration - PostCSS is configured via postcss.config.js
});