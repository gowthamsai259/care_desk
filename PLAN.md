# Care Desk implementation plan

## Product behavior

1. A patient creates an account with email, name, and password, then signs in with email and password.
2. The receptionist gathers up to three focused symptom details. It stops routine intake if urgent warning signs appear.
3. The service retrieves relevant, reviewed reference passages from Pinecone and produces a non-diagnostic summary with uncertainty and a recommendation to seek clinician assessment.
4. For non-emergency needs, the patient sees clinician and appointment availability from configured calendar tools.
5. Before booking, the patient reviews the clinician, time zone, time, and account email to share. Nothing is booked until explicit confirmation.
6. A confirmed booking is recorded and a reminder is queued/sent through the configured email provider. Patients can review or update their profile and notification preferences.

## Roles and administration

- **Patient:** chat, profile, appointment options, confirmation, and reminders.
- **Admin:** model/provider configuration, per-agent default prompts, parent account prompt customizations and patient allowlists, tool catalog and descriptions, MCP server registry, eval cases/results, and operational status.
- The prototype exposes a patient/admin choice at sign-in using the same account password, as requested. This is not trusted authorization; production must use server-provisioned roles and enforce them on every admin route.
- Store the Supervisor, Symptoms Analyser, and Appointment Scheduler defaults in Supabase. Parent account customizations are saved separately, and allowlisted patients inherit their parent’s customized prompts. Prompt version history and rollback remain future work.
- Ship a disabled example care-directory tool. Admins can register multiple reviewed calendar MCP servers; only allowlisted operations can execute.

## Architecture

- `frontend/`: React + Vite SPA. Patient and admin interfaces share one app; Vite proxies HTTP and Socket.IO traffic to Nest in local development, and Nginx does so in Docker.
- `backend/`: NestJS feature modules for auth, users, care chat, knowledge, appointments, reminders, tools, admin settings, evaluations, and health checks.
- Supabase: custom email/password account records, hashed sessions, profiles, conversations, and messages. The Nest backend accesses it using a service-role key. Passwords are stored only as salted scrypt hashes; session tokens are stored only as hashes. Supabase Auth is not used.
- Pinecone: reviewed disease/reference-document chunks and metadata. Store source/page/version metadata; keep patient-specific data out of the shared knowledge index.
- Model adapter: provider/model are configured by an admin; prompt and retrieval context are versioned and auditable.
- Calendar MCP: backend-only connections with per-tool permissions, allowlisted operations, timeouts, and explicit user confirmation before writes.
- Email: reminders dispatched from a queue/provider with idempotency, retry policy, consent/preferences, and delivery status.
- Docker: exactly two application services, `frontend` and `backend`; managed services remain external.

## Delivery phases

1. **Foundation and prototype auth (implemented):** two-folder scaffold, responsive patient/admin UI, Nest feature modules, Dockerfiles, environment template, custom email/password signup and login, and hashed password/session storage in `backend/database/schema.sql`.
2. **Socket chat persistence (implemented):** authenticated Socket.IO messages pass through Nest; conversations and both sides of each exchange are saved in Supabase.
3. **Care intake and RAG (implemented prototype):** the backend checks urgent signals, asks up to three follow-up questions, retrieves English MedlinePlus chunks from Pinecone, and passes the references to the saved default model. Source links are returned with the response. Clinical review, broader multilingual coverage, formal safety evaluation, and clinician-approved department routing remain before real-patient use.
4. **Scheduling:** implement MCP client registry and security controls, availability lookup, patient review/confirmation, idempotent booking, and cancellation/reschedule.
5. **Reminders:** connect an email provider, preference/consent controls, scheduling, retries, and delivery logs.
6. **Admin and evaluations (partial):** provider settings can validate OpenAI, Anthropic, and Google API keys, select and persist available models in `backend/database/models.sql`, and set a default model. Agent defaults, parent prompt overrides, and patient email allowlisting are stored in `backend/database/prompts.sql`; whitelisted patients inherit their parent account’s prompt. Admin conversation traces capture chats, model calls, and Pinecone retrieval events in `backend/database/traces.sql`. Keys are encrypted server-side. Prompt version history, verified admin provisioning, MCP administration, email allowlisting for trace visibility, and reproducible eval runs remain to be implemented.
7. **Release readiness:** privacy/security review, threat model, data retention, accessibility, observability, incident handling, load and failure testing, and deployment configuration.

## Acceptance criteria for the connected product

- The assistant never states a vector match is a diagnosis and does not invent doctor availability.
- Emergency signals interrupt routine symptom intake and booking with reviewed local guidance.
- A calendar write and reminder dispatch occur only after patient confirmation and can be traced to that consent.
- Admin-only settings and tool operations are blocked server-side for patients.
- MCP endpoints cannot reach arbitrary internal hosts or exfiltrate credentials.
- Prompt/model/tool versions and eval results are auditable; no real patient details appear in demo fixtures or logs.
- The interface works with keyboard and screen reader, has clear error/loading states, and reflows to mobile widths.
