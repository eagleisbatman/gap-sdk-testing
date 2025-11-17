/**
 * Guardrail Handler Module - Handle guardrail checks and blocked requests
 * Max 200 lines per file rule
 */

import { Runner } from '@openai/agents';
import { guardrailsHasTripwire, getGuardrailSafeText, buildGuardrailFailOutput } from './guardrails.js';

/**
 * Handle guardrail check and return early if triggered
 * Returns null if guardrails passed, or result object if blocked
 */
export async function handleGuardrails(query, guardrailsResult, startTime, guardrailFailedAgent, conversationHistory) {
  const guardrailsHastripwire = guardrailsHasTripwire(guardrailsResult);
  const guardrailsAnonymizedtext = getGuardrailSafeText(guardrailsResult, query);
  
  // Log guardrail details for verification
  if (guardrailsHastripwire) {
    const guardrailDetails = buildGuardrailFailOutput(guardrailsResult ?? []);
    console.log(`  [Step 1] ⚠️  Guardrails triggered:`, JSON.stringify(guardrailDetails, null, 2));
  } else {
    console.log(`  [Step 1] ✅ Guardrails passed - no issues detected`);
  }

  if (guardrailsHastripwire) {
    console.log(`  ⚠️  Guardrails triggered`);
    const guardrailOutput = buildGuardrailFailOutput(guardrailsResult ?? []);

    // Use guardrail failed agent
    const runner = new Runner({
      traceMetadata: {
        __trace_source__: "gap-sdk-testing",
        workflow_id: "local-testing"
      }
    });

    const guardrailFailedAgentResult = await runner.run(
      guardrailFailedAgent,
      [{ role: "user", content: [{ type: "input_text", text: guardrailsAnonymizedtext }] }]
    );

    const processingTime = Date.now() - startTime;
    const processingTimeSeconds = (processingTime / 1000).toFixed(2);
    
    return {
      query,
      response: guardrailFailedAgentResult.finalOutput ?? "Guardrail triggered - request blocked",
      gapMcpCalled: false,
      mcpDataRetrieved: false,
      toolName: null,
      serverLabel: null,
      mcpResponse: 'N/A',
      details: 'Guardrails triggered',
      processingTimeMs: processingTime,
      processingTimeSeconds: parseFloat(processingTimeSeconds),
      toolCallsCount: 0,
      timestamp: new Date().toISOString(),
      status: 'guardrail_blocked',
      guardrailDetails: guardrailOutput,
      conversationHistory: conversationHistory
    };
  }

  return null; // Guardrails passed, continue processing
}

