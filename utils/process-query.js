/**
 * Process Query Module - Main orchestration for processing queries
 * Max 200 lines per file rule
 */

import { Runner, hostedMcpTool } from '@openai/agents';
import { classifyIntent, detectLanguage } from '../intent-classifier.js';
import { runGuardrails } from './guardrails.js';
import { DEFAULT_FARMER_CONTEXT, KENYA_COORDINATES } from './config.js';
import { createFarmerChatAgent } from './prompts.js';
import { handleGuardrails } from './guardrail-handler.js';
import { extractToolCalls } from './tool-call-extractor.js';
import { updateConversationHistory, prepareConversationHistory } from './history-manager.js';
import { buildSuccessResult, buildErrorResult } from './result-builder.js';

/**
 * Process a single query with guardrails and agent
 */
export async function processQuery(query, index, total, conversationHistory = [], country = 'kenya', farmerContext = DEFAULT_FARMER_CONTEXT, client, guardrailFailedAgent, MCP_URL, MCP_CONFIG) {
  const startTime = Date.now();
  console.log(`\n[${index}/${total}] Processing query: "${query}"`);

  try {
    const intentResult = classifyIntent(query, country);
    const detectedLanguage = detectLanguage(query);
    console.log(`  [Step 0] Intent: ${intentResult.intent || 'none'}, Tool: ${intentResult.tool || 'none'}, Language: ${detectedLanguage}, Confidence: ${intentResult.confidence}`);
    
    const guardrailsResult = await runGuardrails(query, client);
    const guardrailResult = await handleGuardrails(query, guardrailsResult, startTime, guardrailFailedAgent, conversationHistory);
    if (guardrailResult) {
      return guardrailResult;
    }

    const mcpTool = hostedMcpTool({
      serverLabel: MCP_CONFIG.serverLabel,
      serverUrl: MCP_URL,
      allowedTools: MCP_CONFIG.allowedTools,
      requireApproval: 'never',
      serverDescription: MCP_CONFIG.description,
      headers: {
        'X-Farm-Latitude': KENYA_COORDINATES.latitude.toString(),
        'X-Farm-Longitude': KENYA_COORDINATES.longitude.toString(),
        'X-Location-Type': KENYA_COORDINATES.locationType
      }
    });

    const agent = createFarmerChatAgent(mcpTool, farmerContext, detectedLanguage, MCP_CONFIG);
    const runner = new Runner({
      traceMetadata: {
        __trace_source__: "gap-sdk-testing",
        workflow_id: "local-testing"
      }
    });

    const { historyMessages } = prepareConversationHistory(conversationHistory, query, detectedLanguage);
    const result = await runner.run(agent, historyMessages);

    const finalOutput = result.finalOutput || "No response generated";
    const toolCallInfo = extractToolCalls(result, MCP_CONFIG);
    const updatedHistory = updateConversationHistory(result, conversationHistory, query, finalOutput);

    const processingTime = Date.now() - startTime;
    console.log(`  ✅ Query ${index}/${total} completed in ${(processingTime / 1000).toFixed(2)}s`);
    console.log(`  📊 MCP Called: ${toolCallInfo.gapMcpCalled ? 'YES ✅' : 'NO ❌'}`);
    if (toolCallInfo.gapMcpCalled) {
      console.log(`  📊 MCP Data Retrieved: ${toolCallInfo.mcpDataRetrieved ? 'YES ✅' : 'NO ❌'}`);
    }

    // Build and return success result
    return buildSuccessResult(
      query,
      finalOutput,
      intentResult,
      detectedLanguage,
      country,
      toolCallInfo,
      processingTime,
      updatedHistory
    );

  } catch (error) {
    console.error(`  ❌ Error processing query ${index}/${total}:`, error);
    return buildErrorResult(query, error, startTime, conversationHistory);
  }
}
