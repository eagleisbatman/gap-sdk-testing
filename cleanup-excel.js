#!/usr/bin/env node
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const testResultsDir = path.join(__dirname, 'test-results');

console.log('Cleaning up Excel files in:', testResultsDir);

try {
  const files = fs.existsSync(testResultsDir)
    ? fs.readdirSync(testResultsDir).filter(f => f.endsWith('.xlsx'))
    : [];
  console.log(`Found ${files.length} Excel files to delete`);

  let deleted = 0;
  let errors = 0;

  for (const file of files) {
    try {
      const filePath = path.join(testResultsDir, file);
      fs.unlinkSync(filePath);
      deleted++;
      console.log(`✓ Deleted: ${file}`);
    } catch (error) {
      errors++;
      console.error(`✗ Error deleting ${file}:`, error.message);
    }
  }

  console.log('\nSummary:');
  console.log(`  Deleted: ${deleted} files`);
  console.log(`  Errors: ${errors} files`);

  const remaining = fs.existsSync(testResultsDir)
    ? fs.readdirSync(testResultsDir).filter(f => f.endsWith('.xlsx'))
    : [];
  console.log(`  Remaining: ${remaining.length} files`);

  if (remaining.length === 0) {
    console.log('\n✅ All Excel files cleaned up successfully!');
  } else {
    console.log('\n⚠️  Some files could not be deleted');
  }
} catch (error) {
  console.error('Fatal error:', error.message);
  process.exit(1);
}
