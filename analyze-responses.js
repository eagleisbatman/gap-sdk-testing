import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import XLSX from 'xlsx';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const resultsDir = path.join(__dirname, 'test-results');

function resolveWorkbookPath() {
  if (process.argv[2]) {
    const explicitPath = path.resolve(process.cwd(), process.argv[2]);
    if (!fs.existsSync(explicitPath)) {
      throw new Error(`Provided file does not exist: ${explicitPath}`);
    }
    return explicitPath;
  }

  if (!fs.existsSync(resultsDir)) {
    throw new Error(`Result directory missing: ${resultsDir}`);
  }

  const excelFiles = fs.readdirSync(resultsDir)
    .filter(name => name.endsWith('.xlsx') && !name.startsWith('~$'))
    .map(name => ({
      name,
      path: path.join(resultsDir, name),
      mtime: fs.statSync(path.join(resultsDir, name)).mtimeMs
    }))
    .sort((a, b) => b.mtime - a.mtime);

  if (excelFiles.length === 0) {
    throw new Error(`No Excel files found in ${resultsDir}`);
  }

  return excelFiles[0].path;
}

function loadSheet(workbook, sheetNames) {
  for (const name of sheetNames) {
    if (workbook.Sheets[name]) {
      return XLSX.utils.sheet_to_json(workbook.Sheets[name]);
    }
  }
  throw new Error(`Could not find any of the expected sheets: ${sheetNames.join(', ')}`);
}

function printHeader(title) {
  console.log(`\n=== ${title.toUpperCase()} ===`);
}

function analyzeGreetingPatterns(data, farmerName) {
  const greetingRegex = new RegExp(`^\s*(hi|hey)\s+${farmerName}`, 'i');
  let hiCount = 0;
  let consecutivePairs = 0;

  for (let i = 0; i < data.length; i++) {
    const current = data[i].Response || '';
    if (greetingRegex.test(current)) {
      hiCount++;
      const prev = data[i - 1]?.Response || '';
      if (i > 0 && greetingRegex.test(prev)) {
        consecutivePairs++;
      }
    }
  }

  console.log(`Responses starting with greeting: ${hiCount}/${data.length}`);
  console.log(`Consecutive greeting repetitions: ${consecutivePairs}`);
}

function analyzeSignatures(data, farmerName) {
  const signatureRegex = new RegExp(`${farmerName}\s*$`, 'i');
  const issues = data.filter(row => signatureRegex.test((row.Response || '').trim()));
  if (issues.length) {
    console.log(`⚠️  Responses ending with name (${issues.length}):`);
    issues.slice(0, 5).forEach(row => {
      console.log(`  • #${row['Query #']}: ${row.Response}`);
    });
  } else {
    console.log('✅ No signature misuse detected');
  }
}

function analyzeDuplicates(data) {
  const map = new Map();
  for (const row of data) {
    const normalized = (row.Response || '').trim().toLowerCase();
    if (!map.has(normalized)) {
      map.set(normalized, []);
    }
    map.get(normalized).push(row['Query #']);
  }

  const duplicates = Array.from(map.entries()).filter(([_, ids]) => ids.length > 1);
  if (duplicates.length) {
    console.log(`⚠️  Found ${duplicates.length} repeated response variants.`);
    duplicates.slice(0, 5).forEach(([text, ids]) => {
      console.log(`  • Queries ${ids.join(', ')} share: ${text.slice(0, 120)}${text.length > 120 ? '…' : ''}`);
    });
  } else {
    console.log('✅ No duplicate responses detected');
  }
}

function inspectSample(data, count = 5) {
  console.log(`\nSample (${count}) responses:`);
  data.slice(0, count).forEach(row => {
    console.log(`  #${row['Query #']}: ${row.Query}`);
    console.log(`    ${row.Response}`);
  });
}

function analyzeSheet(data, label, farmerName = 'Kamau') {
  printHeader(`${label} responses`);
  console.log(`Total rows: ${data.length}`);
  analyzeGreetingPatterns(data, farmerName);
  analyzeSignatures(data, farmerName);
  analyzeDuplicates(data);
  inspectSample(data);
}

try {
  const workbookPath = resolveWorkbookPath();
  console.log(`Analyzing workbook: ${workbookPath}`);
  const workbook = XLSX.readFile(workbookPath);

  const englishData = loadSheet(workbook, ['English Results', 'English']);
  analyzeSheet(englishData, 'English');

  if (workbook.Sheets['Swahili Results'] || workbook.Sheets['Swahili']) {
    const swahiliData = loadSheet(workbook, ['Swahili Results', 'Swahili']);
    analyzeSheet(swahiliData, 'Swahili', 'Kamau');
  }
} catch (error) {
  console.error('Analysis failed:', error.message);
  process.exit(1);
}
