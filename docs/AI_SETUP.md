# CareBridge AI — Setup & Safety Guide

CareBridge AI explains laboratory reports in simple language and helps
patients discover hospitals, doctors and diagnostic test prices. It is
**not** a diagnostic tool, it never prescribes, and it never replaces a
clinician.

## Lab report explanations

1. A patient selects one of their own lab reports and requests an explanation.
2. The **backend** (`AiExplanationService`) sends the report information to the
   configured AI provider with a safety-constrained system prompt.
3. The explanation is stored in the `ai_explanations` table and returned to
   the patient, always with a visible safety disclaimer.
4. The frontend never calls the AI provider directly and never sees the key.

## Configuration

Set these environment variables on the **backend only** (Render/Railway
secrets, or `.env` locally — never in frontend code, never in git):

| Variable | Required | Example |
|---|---|---|
| `AI_API_KEY` | Yes, to enable AI | `sk-...` (your provider key) |
| `AI_API_URL` | No | `https://api.openai.com/v1/chat/completions` (default) |
| `AI_MODEL` | No | `gpt-4o-mini` (default) |

For a Gemini-compatible endpoint, set `AI_API_URL` to that provider's
chat-completions-compatible endpoint and `AI_MODEL` to the model id. The
service sends an OpenAI-compatible `chat/completions` request
(`model` + `messages` + `temperature: 0.3`).

Restart the backend after changing these values, then check:

```
GET /api/ai/status
```

- `{"configured": true, ...}` — AI is available.
- `{"configured": false, ...}` — the key is missing; the AI panel shows the
  setup message and the non-AI viewer is used instead. The key is never
  returned by this endpoint.

## Safety rules (enforced, not suggested)

The system prompt in `AiExplanationService.SAFETY_PROMPT` and the UI
disclaimer enforce all of the following:

- **No diagnosis.** The AI must not diagnose diseases or conditions.
- **No prescribing.** It must not prescribe, recommend, or suggest any
  medication, dose, or treatment.
- **No medication changes.** It must not recommend changing, starting, or
  stopping any medication.
- **No false certainty.** Uncertain interpretations must be labelled as
  uncertain, never presented as confirmed facts.
- **Reference ranges vary.** The AI must explain that reference ranges vary
  between laboratories and patient circumstances.
- **See a clinician.** It must advise discussing abnormal or concerning
  results with a qualified healthcare professional.
- **Urgent results.** If a report suggests a potentially urgent issue, it
  must advise **prompt medical attention** rather than attempting to manage
  the situation.
- **Not a replacement.** It must state that it does not replace professional
  medical consultation.

Every AI explanation in the UI is shown with the safety notice and a
"Discuss with your doctor" action. Explanations are stored so an admin or
clinician can review what was shown.

## AI discovery assistant

`POST /api/ai/discover` (public — no login needed; it returns catalogue
data only, no medical records) answers a plain-language search such as
"cardiologist in Dhaka under ৳1500":

1. **Deterministic intent extraction first** (`AiDiscoveryService`): the
   query is matched against the real catalogue vocabularies only —
   specialization names (including "cardiologist" → Cardiology),
   catalogue cities, fee numbers (৳ / tk / BDT / taka, or after
   under/below), diagnostic test names and codes (CBC, ECG), hospital
   type and "emergency". No regex guesswork beyond that.
2. **Real catalogue queries only**, through the existing
   `HospitalService` / `DoctorService` / `DiagnosticCatalogService`
   (approved hospitals/doctors only; diagnostic prices sorted by
   effective price). The structured results in the response always come
   from these queries, never from the model.
3. **LLM summary only when the key is configured** (same
   `AI_API_KEY` / `AI_API_URL` / `AI_MODEL` as above, same
   OpenAI-compatible call in the shared `AiChatClient`): the prompt is
   built ONLY from the retrieved rows and instructs the model to use
   ONLY those rows — re-rank / summarise in plain language, never add a
   provider, fee, schedule, or fact not in the rows.

The response carries the parsed intent, the doctor / hospital /
test-price lists, an optional `aiSummary`, an `aiConfigured` flag and a
plain-language `message`. It is rate-limited to 30 requests per minute
per IP (in-memory, per backend instance; HTTP 429 when exceeded).

Guardrails (enforced in code, not just the prompt): the assistant never
diagnoses, never prescribes, never advises changing medication and never
presents an uncertain interpretation as fact. A diagnosis / symptom /
treatment query ("what is wrong with me", "should I take…") gets a safe
refusal — "CareBridge AI can't diagnose or advise on treatment — here
are specialists you can consult" — plus any discovery results that were
also parsed, and the query is never sent to the model. A query with no
matches returns an honest empty result with concrete suggestions
(widen the fee, try another city/specialty) — never an invented
provider.

## Behaviour when the AI is not configured

This is a supported, first-class state — not an error page:

1. `GET /api/ai/status` returns `configured: false`. The status endpoint
   is public, so the frontend lab view can actually reach it.
2. `POST /api/ai/explain/{labReportId}` returns **HTTP 503** with the message
   "CareBridge AI is not configured on this deployment…".
3. `POST /api/ai/discover` still works: it returns the deterministic
   catalogue results with `aiConfigured: false` and the message "AI
   summary is not configured on this deployment — showing plain search
   results. Set AI_API_KEY on the backend to enable AI summaries." No
   fake AI response is ever returned. The frontend AI page behaves the
   same way when the backend cannot be reached at all: it falls back to
   a client-side plain search over the Firestore catalogue and says so.
4. For lab reports, the frontend shows that setup message and offers the
   **non-AI report viewer**: report details, test names, values flagged
   high/low, and reference ranges exactly as printed on the report — with
   no interpretation added — plus questions the patient can ask their doctor.

## Behaviour when the provider is unreachable

`POST /api/ai/explain/{labReportId}` returns **HTTP 503** ("The AI provider
could not be reached. Please try again later.") and no explanation is stored.
No fake or predefined "AI" response is ever returned.

## Cost & privacy notes

- Each explanation is one provider call per report; repeat requests reuse the
  stored explanation instead of calling the provider again.
- Only the report's test name, category, test date, and filename are sent to
  the provider in this version — no patient name, email, or full file content.
  If a future version sends extracted report text, update the privacy notice
  and confirm the provider's data-processing terms first.
- Rotate `AI_API_KEY` if it is ever exposed, and never paste it into a
  ticket, screenshot, or chat message.
