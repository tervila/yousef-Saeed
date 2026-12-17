/**
 * Protocol-level mock of the Gemini Live API WebSocket, used by the offline
 * integration tests (tools/test-live-agent.ts).
 *
 * It implements exactly the JSON messages the @google/genai Live client sends
 * and expects (setup / setupComplete / clientContent / realtimeInput /
 * toolCall / toolResponse / serverContent / goAway / sessionResumptionUpdate),
 * so the real Dr. Dawa server, the real SDK, the real pharmacy tools and the
 * real 27,617-record Egyptian database are exercised end-to-end without a
 * Gemini API key or internet access.
 *
 * This is a test harness only. It is never used by the production server.
 */

import http from 'http';
import { WebSocketServer, type WebSocket } from 'ws';

export interface MockConnection {
  id: number;
  url: string;
  setup: any;
  messages: any[];
  clientTexts: string[];
  audioChunks: Array<{ data: string; mimeType: string }>;
  toolResponses: any[];
  toolCallIds: string[];
  closed: boolean;
  closeCode?: number;
}

export interface MockGeminiState {
  connections: MockConnection[];
  greetingNudges: number;
  toolResponses: any[];
  toolCalls: any[];
  resumptionHandles: string[];
}

export interface MockGeminiServer {
  port: number;
  state: MockGeminiState;
  close: () => Promise<void>;
}

function pcmToneBase64(frequency = 520, durationMs = 200, sampleRate = 24000): string {
  const sampleCount = Math.round((sampleRate * durationMs) / 1000);
  const buffer = Buffer.alloc(sampleCount * 2);
  for (let i = 0; i < sampleCount; i += 1) {
    const sample = Math.round(11000 * Math.sin((2 * Math.PI * frequency * i) / sampleRate));
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, sample)), i * 2);
  }
  return buffer.toString('base64');
}

function send(ws: WebSocket, payload: unknown): void {
  if (ws.readyState !== ws.OPEN) return;
  ws.send(JSON.stringify(payload));
}

function sendModelTurn(
  ws: WebSocket,
  options: { transcript?: string; frequency?: number; durationMs?: number } = {}
): void {
  send(ws, {
    serverContent: {
      modelTurn: {
        role: 'model',
        parts: [
          {
            inlineData: {
              data: pcmToneBase64(options.frequency ?? 520, options.durationMs ?? 200),
              mimeType: 'audio/pcm;rate=24000'
            }
          }
        ]
      },
      ...(options.transcript ? { outputTranscription: { text: options.transcript, languageCode: 'ar-EG' } } : {}),
      turnComplete: true
    }
  });
}

export async function startMockGeminiLive(port = 3100): Promise<MockGeminiServer> {
  const state: MockGeminiState = {
    connections: [],
    greetingNudges: 0,
    toolResponses: [],
    toolCalls: [],
    resumptionHandles: []
  };

  let nextConnectionId = 1;
  let nextToolCallId = 1;
  let resumeHandleCounter = 1;

  const server = http.createServer((_req, res) => {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'text/plain');
    res.end('mock gemini live');
  });

  const wss = new WebSocketServer({ server });

  wss.on('connection', (ws, request) => {
    const connection: MockConnection = {
      id: nextConnectionId++,
      url: request.url || '',
      setup: null,
      messages: [],
      clientTexts: [],
      audioChunks: [],
      toolResponses: [],
      toolCallIds: [],
      closed: false
    };
    state.connections.push(connection);

    console.log(`[mock-gemini] connection #${connection.id} ${connection.url}`);

    ws.on('message', (raw) => {
      let message: any;
      try {
        message = JSON.parse(raw.toString());
      } catch {
        return;
      }
      connection.messages.push(message);

      // --- SDK handshake ------------------------------------------------
      if (message.setup) {
        connection.setup = message.setup;
        send(ws, { setupComplete: { sessionId: `mock-session-${connection.id}` } });
        // Real Live sessions periodically publish resumption handles; emulate
        // that so rotation/resumption can be verified.
        setTimeout(() => {
          const initialHandle = `resume-initial-${connection.id}`;
          state.resumptionHandles.push(initialHandle);
          send(ws, {
            sessionResumptionUpdate: {
              newHandle: initialHandle,
              resumable: true
            }
          });
        }, 30);
        return;
      }

      // --- audio uplink -------------------------------------------------
      if (message.realtimeInput?.audio) {
        connection.audioChunks.push(message.realtimeInput.audio);
        return;
      }

      if (message.realtimeInput?.audioStreamEnd) return;

      // --- client text --------------------------------------------------
      if (message.clientContent) {
        const turns = message.clientContent.turns || [];
        const text = turns
          .flatMap((turn: any) => turn.parts || [])
          .map((part: any) => part.text || '')
          .join('\n')
          .trim();
        if (!text) return;
        connection.clientTexts.push(text);

        // The Dr. Dawa agent sends an internal (non-spoken) greeting nudge.
        if (text.includes('تعليمات تشغيل داخلية')) {
          state.greetingNudges += 1;
          sendModelTurn(ws, {
            transcript: 'أهلاً بيك، أنا دكتور دواء. عامل إيه؟ اتفضل، سامعك.',
            frequency: 520,
            durationMs: 240
          });
          return;
        }

        if (text === 'INTERRUPT' || text.includes('INTERRUPT')) {
          send(ws, {
            serverContent: {
              modelTurn: {
                parts: [
                  {
                    inlineData: { data: pcmToneBase64(440, 300), mimeType: 'audio/pcm;rate=24000' }
                  }
                ]
              }
            }
          });
          setTimeout(() => {
            send(ws, { serverContent: { interrupted: true, turnComplete: true } });
          }, 60);
          return;
        }

        if (text.includes('GOAWAY')) {
          const handle = `resume-away-${connection.id}-${resumeHandleCounter++}`;
          state.resumptionHandles.push(handle);
          // Send handle + goAway in the SAME server message, like a real
          // graceful shutdown can, so the agent must persist the handle first.
          send(ws, {
            sessionResumptionUpdate: { newHandle: handle, resumable: true },
            goAway: { timeLeft: '0s' }
          });
          setTimeout(() => {
            try {
              ws.close(1000, 'go away');
            } catch {
              /* ignore */
            }
          }, 120);
          return;
        }

        if (text.includes('CLOSE')) {
          setTimeout(() => {
            try {
              ws.close(1011, 'mock failure');
            } catch {
              /* ignore */
            }
          }, 40);
          return;
        }

        const transcriptMatch = text.match(/^TRANSCRIPT\s+([\s\S]+)$/);
        if (transcriptMatch) {
          send(ws, {
            serverContent: {
              inputTranscription: { text: transcriptMatch[1], languageCode: 'ar-EG' },
              turnComplete: true
            }
          });
          return;
        }

        const toolMatch = text.match(/^(?:TOOL|CANCELTOOL)\s+([\s\S]+)$/);
        if (toolMatch) {
          let request: { name: string; args?: Record<string, unknown> };
          try {
            request = JSON.parse(toolMatch[1]);
          } catch {
            sendModelTurn(ws, { transcript: 'طلب الاختبار غير صالح' });
            return;
          }

          const id = `mock-call-${nextToolCallId++}`;
          connection.toolCallIds.push(id);
          state.toolCalls.push({ connectionId: connection.id, id, name: request.name, args: request.args });

          if (text.startsWith('CANCELTOOL')) {
            // Same-frame cancellation: the agent must not execute or answer it.
            send(ws, {
              toolCall: {
                functionCalls: [{ id, name: request.name, args: request.args || {} }]
              },
              toolCallCancellation: { ids: [id] }
            });
          } else {
            send(ws, {
              toolCall: {
                functionCalls: [{ id, name: request.name, args: request.args || {} }]
              }
            });
          }
          return;
        }

        // Generic user text: answer with a short spoken turn.
        sendModelTurn(ws, {
          transcript: `سامعك يا فندم، بتقول: ${text.slice(0, 60)}`,
          frequency: 600
        });
        return;
      }

      // --- function results --------------------------------------------
      if (message.toolResponse?.functionResponses) {
        const responses = message.toolResponse.functionResponses;
        connection.toolResponses.push(...responses);
        state.toolResponses.push(...responses);
        const names = responses.map((response: any) => response.name).join(', ');
        sendModelTurn(ws, {
          transcript: `تم تنفيذ ${names} من قاعدة البيانات المصرية.`,
          frequency: 700,
          durationMs: 160
        });
      }
    });

    ws.on('close', (code) => {
      connection.closed = true;
      connection.closeCode = code;
      console.log(`[mock-gemini] connection #${connection.id} closed (${code})`);
    });

    ws.on('error', () => {
      /* ignore */
    });
  });

  await new Promise<void>((resolve) => server.listen(port, '0.0.0.0', resolve));
  console.log(`[mock-gemini] listening on ws://127.0.0.1:${port}`);

  return {
    port,
    state,
    close: async () => {
      for (const client of wss.clients) {
        try {
          client.terminate();
        } catch {
          /* ignore */
        }
      }
      await new Promise<void>((resolve) => wss.close(() => resolve()));
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  };
}
