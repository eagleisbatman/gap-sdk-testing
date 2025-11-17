/**
 * Batch Testing Script for GAP MCP Server using OpenAI SDK
 * 
 * This script replicates the Agent Builder configuration using OpenAI SDK directly:
 * - Exact prompt from Agent Builder (GAP MCP Only, Kenya/East Africa)
 * - Guardrails (Jailbreak, Moderation, PII detection)
 * - Hosted MCP server on Railway
 * - Chat history management
 * - Excel export with detailed results
 * 
 * Usage:
 *   node batch-test-sdk.js [--queries=5|10|100]
 * 
 * Environment Variables Required:
 *   - OPENAI_API_KEY
 *   - GAP_MCP_URL (optional, defaults to Railway URL)
 * 
 * Output:
 *   - Excel file: gap-sdk-test-results-YYYY-MM-DD-HHMMSS.xlsx in test-results/ folder
 *   - Console logs with detailed results
 */

import 'dotenv/config';
import { Agent, Runner, hostedMcpTool } from '@openai/agents';
import { OpenAI } from 'openai';
import path from 'path';
import { fileURLToPath } from 'url';
import fs from 'fs';
import dotenv from 'dotenv';

// Import modules
import { runGuardrails, guardrailsHasTripwire, getGuardrailSafeText, buildGuardrailFailOutput, GUARDRAIL_FAILED_AGENT_PROMPT } from './utils/guardrails.js';
import { extractMessagesFromOutput, applySlidingWindowToMessages, MAX_HISTORY_MESSAGES } from './utils/history-utils.js';
import { DEFAULT_FARMER_CONTEXT, KENYA_COORDINATES, getActiveMcpConfig, MCP_SERVER_TYPE } from './utils/config.js';
import { COMPREHENSIVE_QUERIES, SWAHILI_QUERIES } from './utils/queries.js';
import { createFarmerChatAgent } from './utils/prompts.js';
import { exportToExcel, printSummary } from './utils/excel-utils.js';
import { processQuery } from './utils/process-query.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// generateFarmerChatPrompt is now imported from utils/prompts.js

// Environment variables and MCP setup
const OPENAI_API_KEY = process.env.OPENAI_API_KEY;
const MCP_CONFIG = getActiveMcpConfig();
const MCP_URL = MCP_CONFIG.url;

// Initialize OpenAI client
const client = new OpenAI({
  apiKey: OPENAI_API_KEY
});

// Guardrail Failed Agent
const guardrailFailedAgent = new Agent({
  name: "Guardrail Failed Agent",
  instructions: GUARDRAIL_FAILED_AGENT_PROMPT,
  model: {
    provider: "openai",
    name: "gpt-4o",
    args: {
      temperature: 0.7
    }
  }
});

/**
 * Main execution
 */
async function main() {
  // Immediate output to verify script is running
  console.log('='.repeat(70));
  console.log('GAP MCP Server Batch Testing Script (OpenAI SDK)');
  console.log('='.repeat(70));
  console.log('Script started at:', new Date().toISOString());
  
  // Farmer context - can be customized via environment variables or defaults
  const farmerContext = {
    name: process.env.FARMER_NAME || DEFAULT_FARMER_CONTEXT.name,
    fullName: process.env.FARMER_FULL_NAME || DEFAULT_FARMER_CONTEXT.fullName,
    location: process.env.FARMER_LOCATION || DEFAULT_FARMER_CONTEXT.location,
    farmSize: process.env.FARMER_FARM_SIZE || DEFAULT_FARMER_CONTEXT.farmSize,
    primaryCrops: process.env.FARMER_CROPS ? process.env.FARMER_CROPS.split(',').map(c => c.trim()) : DEFAULT_FARMER_CONTEXT.primaryCrops,
    experience: process.env.FARMER_EXPERIENCE || DEFAULT_FARMER_CONTEXT.experience,
    language: process.env.FARMER_LANGUAGE || DEFAULT_FARMER_CONTEXT.language
  };
  
  // Clean up old Excel files before starting
  try {
    const testResultsDir = path.join(__dirname, 'test-results');
    const oldFiles = fs.readdirSync(testResultsDir).filter(f => f.endsWith('.xlsx'));
    if (oldFiles.length > 0) {
      console.log(`Cleaning up ${oldFiles.length} old Excel files...`);
      oldFiles.forEach(file => {
        try {
          fs.unlinkSync(path.join(testResultsDir, file));
        } catch (e) {
          console.warn(`Warning: Could not delete ${file}:`, e.message);
        }
      });
      console.log(`✅ Cleaned up ${oldFiles.length} old Excel files`);
    }
  } catch (e) {
    console.warn('Warning: Could not clean up old files:', e.message);
  }
  
  if (!OPENAI_API_KEY) {
    console.error('❌ ERROR: OPENAI_API_KEY environment variable is not set');
    console.error('Please set OPENAI_API_KEY in your .env file or environment');
    process.exit(1);
  }
  
  console.log('✅ OpenAI API Key found');

  // Determine number of queries
  const args = process.argv.slice(2);
  let numQueries = 5; // Default to 5 for testing
  
  // Parse --queries argument
  const queriesArg = args.find(arg => arg.startsWith('--queries='));
  if (queriesArg) {
    const value = queriesArg.split('=')[1];
    if (value === 'all') {
      numQueries = COMPREHENSIVE_QUERIES.length;
    } else {
      const parsed = parseInt(value, 10);
      if (!isNaN(parsed) && parsed > 0) {
        numQueries = parsed;
      }
    }
  }

  // Select query set based on requested number
  let queries;
  if (numQueries <= 10) {
    queries = COMPREHENSIVE_QUERIES.slice(0, numQueries);
  } else if (numQueries <= COMPREHENSIVE_QUERIES.length) {
    queries = COMPREHENSIVE_QUERIES.slice(0, numQueries);
  } else {
    queries = COMPREHENSIVE_QUERIES;
    console.log(`⚠️  Requested ${numQueries} queries, but only ${COMPREHENSIVE_QUERIES.length} available. Using all ${COMPREHENSIVE_QUERIES.length} queries.`);
  }

  // Select Swahili queries (same number as English)
  const swahiliQueries = SWAHILI_QUERIES.slice(0, queries.length);

  console.log(`\nConfiguration:`);
  console.log(`  - Farmer: ${farmerContext.fullName} (${farmerContext.location})`);
  console.log(`  - Farm Size: ${farmerContext.farmSize}`);
  console.log(`  - Primary Crops: ${Array.isArray(farmerContext.primaryCrops) ? farmerContext.primaryCrops.join(', ') : farmerContext.primaryCrops}`);
  console.log(`  - English Queries: ${queries.length}`);
  console.log(`  - Swahili Queries: ${swahiliQueries.length}`);
  console.log(`  - Coordinates: ${KENYA_COORDINATES.latitude}, ${KENYA_COORDINATES.longitude} (Nairobi, Kenya)`);
  console.log(`  - Location Type: ${KENYA_COORDINATES.locationType}`);
  console.log(`  - OpenAI API Key: ${OPENAI_API_KEY ? '✅ Set' : '❌ Missing'}`);
  console.log(`  - MCP Server Type: ${MCP_SERVER_TYPE}`);
  console.log(`  - MCP Server URL: ${MCP_URL}`);
  console.log(`  - MCP Server Label: ${MCP_CONFIG.serverLabel}`);
  console.log(`  - MCP Tool Name: ${MCP_CONFIG.toolName}`);
  console.log(`  - Guardrails: ✅ Enabled (Jailbreak, Moderation, PII)`);
  console.log(`  - Chat History: ✅ Enabled (Sliding window: max ${MAX_HISTORY_MESSAGES} messages = ~${Math.floor(MAX_HISTORY_MESSAGES / 2)} recent queries)`);

  console.log(`\nStarting batch processing (English queries first)...\n`);

  // Process English queries
  const englishResults = [];
  let englishHistory = [];
  
  for (let i = 0; i < queries.length; i++) {
    // Log history BEFORE processing query
    if (i === 0 || i === 1 || i === 2) {
      console.log(`\n[MAIN LOOP] Before query ${i + 1}: englishHistory.length = ${englishHistory.length}`);
      if (englishHistory.length > 0) {
        console.log(`[MAIN LOOP] Last message in history: ${englishHistory[englishHistory.length - 1].role}`);
      }
    }
    
    const result = await processQuery(queries[i], i + 1, queries.length, englishHistory, 'kenya', farmerContext, client, guardrailFailedAgent, MCP_URL, MCP_CONFIG);
    englishResults.push(result);
    
    // Log history AFTER processing query
    if (i === 0 || i === 1 || i === 2) {
      console.log(`[MAIN LOOP] After query ${i + 1}: result.conversationHistory exists = ${!!result.conversationHistory}`);
      if (result.conversationHistory) {
        console.log(`[MAIN LOOP] result.conversationHistory.length = ${result.conversationHistory.length}`);
      }
    }
    
    if (result.conversationHistory) {
      englishHistory = result.conversationHistory;
      
      // Log history update immediately
      if (i === 0 || i === 1 || i === 2) {
        console.log(`[MAIN LOOP] Updated englishHistory.length = ${englishHistory.length}`);
      }
      
      // Log history growth every 10 queries
      if ((i + 1) % 10 === 0) {
        const historyStatus = englishHistory.length >= MAX_HISTORY_MESSAGES 
          ? `(at max ${MAX_HISTORY_MESSAGES}, sliding window active)` 
          : `(growing, max ${MAX_HISTORY_MESSAGES})`;
        console.log(`\n[Progress] English query ${i + 1}/${queries.length} - History length: ${englishHistory.length} messages ${historyStatus}\n`);
      }
    } else {
      // CRITICAL: Log if history is missing
      console.error(`[MAIN LOOP] ⚠️  Query ${i + 1} returned NO conversationHistory!`);
    }
    
    if (i < queries.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  console.log(`\n✅ English queries completed. Starting Swahili queries...\n`);

  // Process Swahili queries
  const swahiliResults = [];
  let swahiliHistory = [];
  
  for (let i = 0; i < swahiliQueries.length; i++) {
    // Log history BEFORE processing query
    if (i === 0 || i === 1 || i === 2) {
      console.log(`\n[MAIN LOOP] Before Swahili query ${i + 1}: swahiliHistory.length = ${swahiliHistory.length}`);
      if (swahiliHistory.length > 0) {
        console.log(`[MAIN LOOP] Last message in history: ${swahiliHistory[swahiliHistory.length - 1].role}`);
      }
    }
    
    const result = await processQuery(swahiliQueries[i], i + 1, swahiliQueries.length, swahiliHistory, 'kenya', farmerContext, client, guardrailFailedAgent, MCP_URL, MCP_CONFIG);
    swahiliResults.push(result);
    
    // Log history AFTER processing query
    if (i === 0 || i === 1 || i === 2) {
      console.log(`[MAIN LOOP] After Swahili query ${i + 1}: result.conversationHistory exists = ${!!result.conversationHistory}`);
      if (result.conversationHistory) {
        console.log(`[MAIN LOOP] result.conversationHistory.length = ${result.conversationHistory.length}`);
      }
    }
    
    if (result.conversationHistory) {
      swahiliHistory = result.conversationHistory;
      
      // Log history update immediately
      if (i === 0 || i === 1 || i === 2) {
        console.log(`[MAIN LOOP] Updated swahiliHistory.length = ${swahiliHistory.length}`);
      }
      
      // Log history growth every 10 queries
      if ((i + 1) % 10 === 0) {
        const historyStatus = swahiliHistory.length >= MAX_HISTORY_MESSAGES 
          ? `(at max ${MAX_HISTORY_MESSAGES}, sliding window active)` 
          : `(growing, max ${MAX_HISTORY_MESSAGES})`;
        console.log(`\n[Progress] Swahili query ${i + 1}/${swahiliQueries.length} - History length: ${swahiliHistory.length} messages ${historyStatus}\n`);
      }
    } else {
      // CRITICAL: Log if history is missing
      console.error(`[MAIN LOOP] ⚠️  Query ${i + 1} returned NO conversationHistory!`);
    }
    
    if (i < swahiliQueries.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
  }

  // Generate summary
  console.log('\n' + '='.repeat(70));
  console.log('Test Summary');
  console.log('='.repeat(70));
  
  printSummary(englishResults, 'English');
  printSummary(swahiliResults, 'Swahili');

  // Export to Excel
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, -5);
  const filename = `gap-sdk-test-results-${timestamp}.xlsx`;
  const filePath = exportToExcel(englishResults, swahiliResults, filename, farmerContext);

  console.log(`\n✓ Excel file saved: ${filePath}`);
  console.log('\n' + '='.repeat(70));
  console.log('✅ Batch testing complete!');
  console.log(`📁 Results saved to: ${filePath}`);
  console.log(`📄 Filename: ${filename}`);
  console.log('='.repeat(70));
}

// Run main function
main().catch(error => {
  console.error('Fatal error:', error);
  process.exit(1);
});
