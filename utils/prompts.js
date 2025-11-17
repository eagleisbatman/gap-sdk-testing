import { Agent } from '@openai/agents';
import { DEFAULT_FARMER_CONTEXT } from './config.js';
import { generateFarmerChatPrompt } from './prompt-template.js';

/**
 * Create FarmerChat agent with dynamic prompt and MCP tool
 */
export function createFarmerChatAgent(gapMcp, farmerContext = DEFAULT_FARMER_CONTEXT, language = 'en', mcpConfig = null) {
  const prompt = generateFarmerChatPrompt(farmerContext, language, mcpConfig);
  return new Agent({
    name: "FarmerChat",
    instructions: prompt,
    model: "gpt-4o",
    tools: [gapMcp],
    modelSettings: {
      store: false
    }
  });
}

// Re-export generateFarmerChatPrompt for backward compatibility
export { generateFarmerChatPrompt };
