/**
 * Tool Call Extractor Module - Extract MCP tool calls from agent results
 * Max 200 lines per file rule
 */

import { processOutputToolCalls } from './tool-call-processor.js';

/**
 * Extract tool call information from agent result
 * Returns object with tool call details
 * @param {Object} result - Agent result object
 * @param {Object} mcpConfig - MCP server configuration (optional, defaults to GAP)
 */
export function extractToolCalls(result, mcpConfig = null) {
  // Default to GAP if no config provided
  const expectedToolNames = mcpConfig?.allowedTools || ['get_gap_weather_forecast'];
  const expectedServerLabel = mcpConfig?.serverLabel || 'gap_agriculture_mcp_server';
  let gapMcpCalled = false;
  let mcpDataRetrieved = false;
  let toolName = null;
  let serverLabel = null;
  let mcpResponse = null;
  let toolCallsCount = 0;
  
  const toolCallIdentifiers = new Set();
  const recordToolCall = (label, candidate = {}) => {
    const candidateIds = [
      candidate.id,
      candidate.call_id,
      candidate.callId,
      candidate.providerData?.call_id,
      candidate.providerData?.callId,
      candidate.providerData?.id,
      candidate.result?.id,
      candidate.function_call_id,
      candidate.metadata?.id
    ].filter(Boolean);
    const identifier = candidateIds.find(id => !toolCallIdentifiers.has(id))
      || `${label}_${toolCallIdentifiers.size + 1}`;
    if (!toolCallIdentifiers.has(identifier)) {
      toolCallIdentifiers.add(identifier);
      toolCallsCount = toolCallIdentifiers.size;
    }
    return identifier;
  };

  if (result.toolCalls && Array.isArray(result.toolCalls)) {
    for (const toolCall of result.toolCalls) {
      const callName = toolCall.name || toolCall.function?.name;
      if (expectedToolNames.includes(callName)) {
        recordToolCall('toolCalls', toolCall);
        gapMcpCalled = true;
        toolName = callName;
        serverLabel = expectedServerLabel;
        if (toolCall.result && !toolCall.result.isError) {
          mcpDataRetrieved = true;
          mcpResponse = JSON.stringify(toolCall.result);
        } else {
          mcpResponse = toolCall.result ? JSON.stringify(toolCall.result) : 'Tool call failed';
        }
      }
    }
  }
  
  if (result.output && Array.isArray(result.output)) {
    const toolCallResult = processOutputToolCalls(result.output, gapMcpCalled, recordToolCall, expectedToolNames, expectedServerLabel);
    if (toolCallResult.found) {
      gapMcpCalled = true;
      toolName = toolCallResult.toolName;
      serverLabel = toolCallResult.serverLabel;
      mcpDataRetrieved = toolCallResult.mcpDataRetrieved;
      mcpResponse = toolCallResult.mcpResponse;
    }
  }

  return {
    gapMcpCalled,
    mcpDataRetrieved,
    toolName,
    serverLabel,
    mcpResponse,
    toolCallsCount
  };
}

