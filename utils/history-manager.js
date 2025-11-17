/**
 * History Manager Module - Manage conversation history extraction and updates
 * Max 200 lines per file rule
 */

import { extractMessagesFromOutput, applySlidingWindowToMessages, MAX_HISTORY_MESSAGES } from './history-utils.js';

/**
 * Update conversation history from agent result
 * Returns updated history array
 */
export function updateConversationHistory(result, conversationHistory, query, finalOutput) {
  const currentMessage = {
    role: "user",
    content: [{ type: "input_text", text: query }]
  };
  
  let updatedHistory = [];
  
  if (result.output && Array.isArray(result.output)) {
    const extractedMessages = extractMessagesFromOutput(result.output);
    updatedHistory = [...conversationHistory];
    
    const hasCurrentUserMessage = extractedMessages.some(m => 
      m.role === 'user' && 
      m.content?.[0]?.text === query
    );
    if (!hasCurrentUserMessage) {
      updatedHistory.push(currentMessage);
    }
    
    for (const msg of extractedMessages) {
      const isDuplicate = updatedHistory.some(existing => 
        existing.role === msg.role &&
        existing.content?.[0]?.text === msg.content?.[0]?.text
      );
      if (!isDuplicate) {
        updatedHistory.push(msg);
      }
    }
    
    updatedHistory = applySlidingWindowToMessages(updatedHistory);
  } else {
    updatedHistory = [...conversationHistory];
    updatedHistory.push(currentMessage);
    updatedHistory.push({
      role: "assistant",
      content: [{ type: "output_text", text: finalOutput }]
    });
    updatedHistory = applySlidingWindowToMessages(updatedHistory);
  }

  return updatedHistory;
}

/**
 * Prepare conversation history for agent run
 * Returns array of messages including current query
 * @param {Array} conversationHistory - Previous conversation history
 * @param {string} query - Current user query
 * @param {string} detectedLanguage - Detected language of current query ('en' or 'sw')
 */
export function prepareConversationHistory(conversationHistory, query, detectedLanguage = 'en') {
  const historyMessages = conversationHistory.length > 0 ? [...conversationHistory] : [];
  const currentMessage = {
    role: "user",
    content: [{ type: "input_text", text: query }]
  };
  historyMessages.push(currentMessage);
  return { historyMessages, currentMessage };
}

