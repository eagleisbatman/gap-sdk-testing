/**
 * Tool Call Processor Module - Process tool calls from result.output array
 * Max 200 lines per file rule
 */

/**
 * Process tool calls from result.output array
 * @param {Array} output - Result output array
 * @param {boolean} alreadyFound - Whether tool call already found
 * @param {Function} recordToolCall - Function to record tool calls
 * @param {Array} expectedToolNames - Array of expected tool names to match
 * @param {string} expectedServerLabel - Expected server label
 */
export function processOutputToolCalls(output, alreadyFound, recordToolCall, expectedToolNames = ['get_gap_weather_forecast'], expectedServerLabel = 'gap_agriculture_mcp_server') {
  let gapMcpCalled = alreadyFound;
  let mcpDataRetrieved = false;
  let toolName = null;
  let serverLabel = null;
  let mcpResponse = null;
  
  for (const item of output) {
    // Check for mcp_call wrapper (SDK wraps tool calls in mcp_call)
    if (item.type === 'hosted_tool_call' && item.name === 'mcp_call') {
      const mcpCallResult = processMcpCall(item, recordToolCall, expectedToolNames, expectedServerLabel);
      if (mcpCallResult.found) {
        return mcpCallResult;
      }
    }
    
    if (item.type === 'hosted_tool_call' && expectedToolNames.includes(item.name)) {
      recordToolCall('hosted_tool_call', item);
      gapMcpCalled = true;
      toolName = item.name;
      serverLabel = expectedServerLabel;
      if (item.result && !item.result.isError && item.status === 'completed') {
        mcpDataRetrieved = true;
        mcpResponse = JSON.stringify(item.result);
      } else {
        mcpResponse = item.result ? JSON.stringify(item.result) : 'Tool call in progress or failed';
      }
      return { found: true, toolName, serverLabel, mcpDataRetrieved, mcpResponse };
    }
    
    if (item.type === 'tool_call' || (item.role === 'assistant' && item.tool_calls)) {
      const toolCalls = item.tool_calls || (item.tool_call ? [item.tool_call] : []);
      for (const toolCall of toolCalls) {
        const toolName_check = toolCall.function?.name || toolCall.name;
        if (expectedToolNames.includes(toolName_check)) {
          recordToolCall('legacy_tool_call', toolCall);
          gapMcpCalled = true;
          toolName = toolName_check;
          serverLabel = expectedServerLabel;
          return { found: true, toolName, serverLabel, mcpDataRetrieved: false, mcpResponse: null };
        }
      }
    }
  }
  
  return { found: false };
}

/**
 * Process mcp_call wrapper item
 * @param {Object} item - MCP call item
 * @param {Function} recordToolCall - Function to record tool calls
 * @param {Array} expectedToolNames - Array of expected tool names to match
 * @param {string} expectedServerLabel - Expected server label
 */
function processMcpCall(item, recordToolCall, expectedToolNames = ['get_gap_weather_forecast'], expectedServerLabel = 'gap_agriculture_mcp_server') {
  let toolName_found = null;
  
  if (item.providerData?.name) {
    toolName_found = item.providerData.name;
  } else if (item.providerData) {
    toolName_found = item.providerData.tool_name || 
                   item.providerData.function?.name ||
                   item.providerData.tool?.name ||
                   item.providerData.params?.name;
  }
  
  if (!toolName_found && (item.arguments || item.input)) {
    const args = item.arguments || item.input;
    toolName_found = args?.name || args?.tool_name || args?.function?.name;
  }
  
  if (expectedToolNames.includes(toolName_found) || 
      (item.status === 'completed' && !toolName_found)) {
    
    if (!toolName_found && item.status === 'completed') {
      toolName_found = expectedToolNames[0];
    }
    
    if (expectedToolNames.includes(toolName_found)) {
      recordToolCall('mcp_call', item);
      const toolName = toolName_found;
      const serverLabel = expectedServerLabel;
      let mcpDataRetrieved = false;
      let mcpResponse = null;
      
      if (item.status === 'completed' && item.output) {
        try {
          const outputData = JSON.parse(item.output);
          if (outputData.forecast && Array.isArray(outputData.forecast)) {
            mcpDataRetrieved = true;
            mcpResponse = item.output;
          } else {
            mcpResponse = item.output;
          }
        } catch (parseError) {
          mcpResponse = item.output;
        }
      } else if (item.status === 'completed' && item.result && !item.result.isError) {
        mcpDataRetrieved = true;
        mcpResponse = JSON.stringify(item.result);
      } else {
        mcpResponse = item.output || (item.result ? JSON.stringify(item.result) : 'Tool call in progress or failed');
      }
      
      return { found: true, toolName, serverLabel, mcpDataRetrieved, mcpResponse };
    }
  }
  
  return { found: false };
}

