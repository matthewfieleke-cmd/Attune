import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  ATTUNE_GEMINI_MODEL,
  runPrivateVaultCoach,
  runRitualAssistant,
  runSafetyAndSummaryCurator,
  runSharedThreadMediator,
  runVoiceIntakeTurn,
  sanitizeApprovedManualsForMediator,
  sanitizeApprovedTurnsForMediator,
} from './server/geminiPipelines';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '15mb' }));

  // Health & Adapter Config Endpoint (never exposes secrets)
  app.get('/api/config', (_req, res) => {
    const hasGeminiKey = Boolean(
      process.env.GEMINI_API_KEY &&
        process.env.GEMINI_API_KEY.trim() !== '' &&
        process.env.GEMINI_API_KEY.trim() !== 'MY_GEMINI_API_KEY'
    );
    res.json({
      model: ATTUNE_GEMINI_MODEL,
      storageAdapter: 'FirestoreVaultRepository',
      neonConfigured: false,
      geminiConfigured: hasGeminiKey,
    });
  });

  // =========================================================================
  // AIR-GAPPED GEMINI PIPELINE ROUTES (Server-Side SDK Only)
  // =========================================================================

  // Pipeline 1: Voice/Text Intake (Reads ONLY active user's onboarding transcript)
  app.post('/api/ai/intake', async (req, res) => {
    try {
      const {
        userName,
        currentDirectness,
        transcript,
        latestUserText,
        audioBase64,
        audioMimeType,
      } = req.body ?? {};

      if (typeof userName !== 'string' || !userName.trim()) {
        return res.status(400).json({ error: 'userName is required.' });
      }
      if (!latestUserText && !audioBase64) {
        return res
          .status(400)
          .json({ error: 'Provide either a text message or voice recording.' });
      }

      const result = await runVoiceIntakeTurn({
        userName: userName.slice(0, 80),
        currentDirectness: Number(currentDirectness) || 3,
        transcript: Array.isArray(transcript) ? transcript.slice(-14) : [],
        latestUserText:
          typeof latestUserText === 'string'
            ? latestUserText.slice(0, 4000)
            : undefined,
        audioBase64:
          typeof audioBase64 === 'string' ? audioBase64 : undefined,
        audioMimeType:
          typeof audioMimeType === 'string' ? audioMimeType : undefined,
      });

      return res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Intake pipeline failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Pipeline 2: Private Vault Coach (Reads ONLY currentUser vault + overridden log + approved shared turns)
  app.post('/api/ai/private-coach', async (req, res) => {
    try {
      const {
        currentUser,
        ownVaultItems,
        ownOverriddenTraits,
        approvedSharedContext,
        recentPrivateMessages,
        userMessage,
        mode,
        triggeredOverriddenTrait,
      } = req.body ?? {};

      if (!currentUser?.id || typeof userMessage !== 'string' || !userMessage.trim()) {
        return res
          .status(400)
          .json({ error: 'currentUser and userMessage are required.' });
      }

      // Firewall guard: drop any vault item whose ownerId does not match currentUser.id
      const scopedVault = Array.isArray(ownVaultItems)
        ? ownVaultItems.filter((item) => item?.ownerId === currentUser.id)
        : [];
      const scopedOverridden = Array.isArray(ownOverriddenTraits)
        ? ownOverriddenTraits.filter((item) => item?.ownerId === currentUser.id)
        : [];

      const result = await runPrivateVaultCoach({
        currentUser,
        ownVaultItems: scopedVault,
        ownOverriddenTraits: scopedOverridden,
        approvedSharedContext: Array.isArray(approvedSharedContext)
          ? approvedSharedContext.slice(-12)
          : [],
        recentPrivateMessages: Array.isArray(recentPrivateMessages)
          ? recentPrivateMessages.slice(-10)
          : [],
        userMessage: userMessage.slice(0, 5000),
        mode: mode === 'SOFTEN_REPLY' ? 'SOFTEN_REPLY' : 'GENERAL_COACH',
        triggeredOverriddenTrait:
          triggeredOverriddenTrait?.ownerId === currentUser.id
            ? triggeredOverriddenTrait
            : null,
      });

      return res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Private coach pipeline failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Pipeline 3: Safety & Summary Curator (Reads ONLY single speaking author's raw vent + own profile)
  app.post('/api/ai/curate', async (req, res) => {
    try {
      const {
        author,
        authorVaultItems,
        authorOverriddenTraits,
        threadTitle,
        inputModality,
        arousalLevel,
        rawTranscript,
        audioBase64,
        audioMimeType,
        refinementInstruction,
        triggeredOverriddenTrait,
      } = req.body ?? {};

      if (!author?.id || (!rawTranscript && !audioBase64)) {
        return res.status(400).json({
          error: 'author and either rawTranscript or voice audio are required.',
        });
      }

      const scopedVault = Array.isArray(authorVaultItems)
        ? authorVaultItems.filter((i) => i?.ownerId === author.id)
        : [];
      const scopedOverridden = Array.isArray(authorOverriddenTraits)
        ? authorOverriddenTraits.filter((i) => i?.ownerId === author.id)
        : [];

      const result = await runSafetyAndSummaryCurator({
        author,
        authorVaultItems: scopedVault,
        authorOverriddenTraits: scopedOverridden,
        threadTitle:
          typeof threadTitle === 'string' && threadTitle.trim()
            ? threadTitle.slice(0, 140)
            : 'Shared Conversation',
        inputModality:
          inputModality === 'VOICE' || inputModality === 'CHIPS'
            ? inputModality
            : 'TEXT',
        arousalLevel: Math.max(1, Math.min(10, Number(arousalLevel) || 5)),
        rawTranscript:
          typeof rawTranscript === 'string' ? rawTranscript.slice(0, 6000) : '',
        audioBase64:
          typeof audioBase64 === 'string' ? audioBase64 : undefined,
        audioMimeType:
          typeof audioMimeType === 'string' ? audioMimeType : undefined,
        refinementInstruction:
          typeof refinementInstruction === 'string'
            ? refinementInstruction.slice(0, 600)
            : undefined,
        triggeredOverriddenTrait:
          triggeredOverriddenTrait?.ownerId === author.id
            ? triggeredOverriddenTrait
            : null,
      });

      return res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Safety curation pipeline failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Pipeline 4: Shared Thread Mediator (Reads ONLY author-signed turns & owner-approved manual cards)
  app.post('/api/ai/mediate', async (req, res) => {
    try {
      const {
        action,
        threadTitle,
        partnerAName,
        partnerBName,
        isPerpetualIbctMode,
        perpetualReason,
        turns,
        manualCards,
        userNamesById,
        empathySubmission,
      } = req.body ?? {};

      const validAction =
        action === 'VERIFY_EMPATHY' || action === 'GENERATE_BRIDGE_SCRIPT'
          ? action
          : 'ANALYZE_THREAD';

      const namesMap =
        userNamesById && typeof userNamesById === 'object' ? userNamesById : {};

      // Enforce firewall at API boundary: strip any unapproved turns/cards
      const sanitizedTurns = sanitizeApprovedTurnsForMediator(
        Array.isArray(turns) ? turns : [],
        namesMap
      );
      const sanitizedManuals = sanitizeApprovedManualsForMediator(
        Array.isArray(manualCards) ? manualCards : [],
        namesMap
      );

      const result = await runSharedThreadMediator({
        action: validAction,
        threadTitle:
          typeof threadTitle === 'string' ? threadTitle.slice(0, 140) : 'Thread',
        partnerAName:
          typeof partnerAName === 'string' ? partnerAName.slice(0, 60) : 'Partner A',
        partnerBName:
          typeof partnerBName === 'string' ? partnerBName.slice(0, 60) : 'Partner B',
        isPerpetualIbctMode: Boolean(isPerpetualIbctMode),
        perpetualReason:
          typeof perpetualReason === 'string' ? perpetualReason : null,
        approvedTurns: sanitizedTurns,
        approvedManualCards: sanitizedManuals,
        empathySubmission: empathySubmission ?? undefined,
      });

      return res.json(result);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Shared mediator pipeline failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Calm-Week Positive Toolkit Assistant
  app.post('/api/ai/ritual', async (req, res) => {
    try {
      const { action, rawNote, pulseScores, approvedManualCards } = req.body ?? {};
      if (
        action !== 'POLISH_APPRECIATION' &&
        action !== 'SUMMARIZE_PULSE' &&
        action !== 'GENERATE_CURIOSITY'
      ) {
        return res.status(400).json({ error: 'Invalid ritual action.' });
      }
      const result = await runRitualAssistant({
        action,
        rawNote: typeof rawNote === 'string' ? rawNote.slice(0, 1200) : undefined,
        pulseScores,
        approvedManualCards: Array.isArray(approvedManualCards)
          ? approvedManualCards
          : undefined,
      });
      return res.json(result);
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Ritual assistant failed.';
      return res.status(500).json({ error: message });
    }
  });

  // =========================================================================
  // VITE DEV MIDDLEWARE / PRODUCTION STATIC ASSETS
  // =========================================================================

  if (!IS_PRODUCTION) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Attune server running on http://localhost:${PORT} (Model: ${ATTUNE_GEMINI_MODEL}, Storage: FirestoreVaultRepository)`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start Attune server:', err);
  process.exit(1);
});
