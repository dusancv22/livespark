#!/bin/bash

# Pre-commit hook for widget bundle size checking
# This script runs before each commit to ensure the widget stays under 50KB

set -e  # Exit on any error

# Colors for output
RED='\033[0;31m'
YELLOW='\033[1;33m'
GREEN='\033[0;32m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

# Configuration
MAX_SIZE_KB=50
WARNING_SIZE_KB=40
MAX_SIZE_BYTES=$((MAX_SIZE_KB * 1024))
WARNING_SIZE_BYTES=$((WARNING_SIZE_KB * 1024))

echo -e "${BLUE}🔍 Pre-commit: Checking widget bundle size...${NC}"

# Check if widget files were modified
if ! git diff --cached --name-only | grep -E "^apps/widget/" > /dev/null; then
    echo -e "${GREEN}✅ No widget files modified, skipping bundle size check${NC}"
    exit 0
fi

echo -e "${BLUE}📦 Widget files modified, running bundle size check...${NC}"

# Navigate to project root
cd "$(git rev-parse --show-toplevel)"

# Clean and build widget
echo -e "${BLUE}🧹 Cleaning previous build...${NC}"
pnpm --filter widget clean > /dev/null 2>&1 || true

echo -e "${BLUE}🔨 Building widget...${NC}"
if ! pnpm build:widget > build.log 2>&1; then
    echo -e "${RED}❌ Widget build failed!${NC}"
    echo "Build output:"
    cat build.log
    rm -f build.log
    exit 1
fi

# Check if build output exists
WIDGET_JS="apps/widget/dist/widget.js"
if [ ! -f "$WIDGET_JS" ]; then
    echo -e "${RED}❌ Widget build output not found at $WIDGET_JS${NC}"
    rm -f build.log
    exit 1
fi

# Calculate bundle size
BUNDLE_SIZE_BYTES=$(node -e "
const fs = require('fs');
const zlib = require('zlib');
try {
    const content = fs.readFileSync('$WIDGET_JS');
    const gzipSize = zlib.gzipSync(content).length;
    console.log(gzipSize);
} catch (error) {
    console.error('Error reading bundle:', error.message);
    process.exit(1);
}
")

BUNDLE_SIZE_KB=$(echo "scale=2; $BUNDLE_SIZE_BYTES / 1024" | bc)
PERCENTAGE=$(echo "scale=0; $BUNDLE_SIZE_BYTES * 100 / $MAX_SIZE_BYTES" | bc)

echo -e "${BLUE}📊 Bundle Analysis:${NC}"
echo "────────────────────────────────────"
echo "Widget size (gzipped): ${BUNDLE_SIZE_KB}KB"
echo "Size limit: ${MAX_SIZE_KB}KB"
echo "Usage: ${PERCENTAGE}% of limit"
echo "Remaining budget: $(echo "scale=2; ($MAX_SIZE_BYTES - $BUNDLE_SIZE_BYTES) / 1024" | bc)KB"

# Check if size exceeds limit
if [ "$BUNDLE_SIZE_BYTES" -gt "$MAX_SIZE_BYTES" ]; then
    EXCEEDED_BY=$(echo "scale=2; ($BUNDLE_SIZE_BYTES - $MAX_SIZE_BYTES) / 1024" | bc)
    echo "────────────────────────────────────"
    echo -e "${RED}❌ COMMIT BLOCKED: Bundle size exceeds limit!${NC}"
    echo -e "${RED}Size: ${BUNDLE_SIZE_KB}KB${NC}"
    echo -e "${RED}Limit: ${MAX_SIZE_KB}KB${NC}"
    echo -e "${RED}Exceeded by: ${EXCEEDED_BY}KB${NC}"
    echo ""
    echo -e "${YELLOW}💡 Optimization suggestions:${NC}"
    echo "   • Remove unused dependencies"
    echo "   • Use dynamic imports for non-critical code"
    echo "   • Enable tree-shaking optimization"
    echo "   • Check for duplicate dependencies"
    echo "   • Verify Preact is used instead of React"
    echo "   • Minimize polyfills and external libraries"
    echo ""
    echo "Run 'pnpm analyze:widget' to see detailed bundle breakdown"
    
    rm -f build.log
    exit 1
fi

# Warning if approaching limit
if [ "$BUNDLE_SIZE_BYTES" -gt "$WARNING_SIZE_BYTES" ]; then
    echo "────────────────────────────────────"
    echo -e "${YELLOW}⚠️  WARNING: Bundle size approaching limit!${NC}"
    echo -e "${YELLOW}Current: ${BUNDLE_SIZE_KB}KB${NC}"
    echo -e "${YELLOW}Warning threshold: ${WARNING_SIZE_KB}KB${NC}"
    echo -e "${YELLOW}Consider optimizing to prevent future failures${NC}"
fi

# Success
echo "────────────────────────────────────"
echo -e "${GREEN}✅ Bundle size check passed!${NC}"
echo -e "${GREEN}Widget bundle: ${BUNDLE_SIZE_KB}KB (${PERCENTAGE}% of limit)${NC}"

# Clean up
rm -f build.log

exit 0