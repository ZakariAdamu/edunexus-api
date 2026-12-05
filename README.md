# 🏫 EduNexus API

EduNexus is a TypeScript/Express REST API for school administration and learning management. It supports academic-year setup, classes, subjects, users, timetables, examinations, role-based dashboards, activity logging, email verification, and AI-assisted timetable and exam generation.

## 📚 Table of Contents

- [🏫 Project Introduction](#-project-introduction)
- [✨ Key Features](#-key-features)
- [🛠️ Technology Stack](#️-technology-stack)
- [📁 Project Structure](#-project-structure)
- [⚙️ Prerequisites](#️-prerequisites)
- [🚀 Getting Started](#-getting-started)
- [🔐 Environment Variables](#-environment-variables)
- [🛣️ API Documentation](#️-api-documentation)
- [🤖 AI and Background Workflows](#-ai-and-background-workflows)
- [🧪 Testing](#-testing)
- [📦 Deployment](#-deployment)
- [🤝 Contributing](#-contributing)
- [📄 License](#-license)

## 🏫 Project Introduction

EduNexus provides backend services for an SMS/LMS platform serving administrators, teachers, students, and parents. The implemented API supports institutional configuration and academic operations, while explicitly separating completed features from partial or planned behavior.

### 📌 Implementation Status

- **✅ Implemented:** authentication and email verification, role-based authorization, academic years, subjects, classes, timetables, exams, submissions, dashboards, activity logs, and Inngest-driven AI generation.
- **⚠️ Partially implemented:** parent role support and dashboard placeholder statistics.
- **📋 Planned or incomplete:** database migrations/seeding and production-grade observability.

## ✨ Key Features

### 🔐 Authentication and Authorization

- 🔑 Email/password registration and login.
- ✉️ Email-verification codes delivered through Brevo's HTTP API.
- 🍪 HTTP-only access, refresh, and legacy JWT cookies.
- 🛡️ Role authorization for `admin`, `teacher`, `student`, and `parent`.
- 🚦 Login, registration, and verification route rate limiting.
- 📝 Activity logs for authentication and administrative actions.

> `POST /api/users/refresh` validates the HTTP-only refresh cookie, renews both authentication cookies, and clears cookies if the refresh token is invalid or the user is unavailable.

### 🏫 Academic Administration

- 📅 Academic-year CRUD and current-year lookup.
- 📚 Subject CRUD, with active/inactive status and teacher/student references.
- 🏠 Class CRUD, with academic year, class teacher, subjects, students, capacity, and uniqueness constraints.
- 👥 User CRUD for administrators and teachers, including role and class/subject associations.

### 📅 Timetable Management

- 🤖 Trigger AI-assisted timetable generation for a class and academic year.
- 📊 Retrieve all timetables (admin) or a class timetable by academic year and class (admin, teacher, student).
- 🗓️ Timetable entries contain weekdays, subjects, teachers, and period start/end times.

### 🧪 Examination and Assessment

- 🤖 Trigger AI-assisted exam generation for an assigned subject and class.
- ✍️ Students submit answers; submissions record selected answers and calculated scores.
- 👀 Hide correct answers from non-admin/teacher responses.
- 🔄 Activate or deactivate exams.
- 📈 Retrieve exam results for teachers and administrators.

### 📊 Dashboards and Activity Logs

- 📈 A role-aware dashboard for admins, teachers, and students.
- 🗒️ A pageless activity-log endpoint restricted to administrators.
- ⚠️ Several dashboard values are placeholders: admin attendance is mocked as `95.5`, and student attendance is mocked as `92.3`. No attendance model is implemented.

## 🛠️ Technology Stack

| Technology                                | Purpose                                                 |
| ----------------------------------------- | ------------------------------------------------------- |
| Node.js 24.18.0                           | JavaScript runtime                                      |
| TypeScript 6                              | Strictly typed application code                         |
| Express 5                                 | HTTP server and REST routing                            |
| MongoDB & Mongoose 9                      | Database and object modeling                            |
| Zod 4                                     | Environment and request payload validation              |
| JSON Web Token & bcryptjs                 | Authentication and password hashing                     |
| Brevo HTTP API & Nodemailer               | Email delivery integration/transport setup              |
| Inngest 4                                 | Event-driven background workflow delivery               |
| Vercel AI SDK                             | Unified AI provider/model integration                   |
| Google Gemini, Groq, OpenRouter, Cerebras | Configurable AI model providers                         |
| Helmet, CORS, Compression, Morgan         | Security, cross-origin access, compression, and logging |
| express-rate-limit                        | Login, registration, and verification limits            |
| Docker & Docker Compose                   | Containerized deployment                                |
| pnpm 12.5.1                               | Dependency and workspace management                     |
| ESLint, Prettier, Husky, Commitlint       | Linting, formatting, and commit validation              |

## 📁 Project Structure

```text
edunexus-api/
├── src/
│   ├── app.ts                 # Express middleware and route registration
│   ├── server.ts              # MongoDB startup and HTTP listener
│   ├── config/                # Environment parsing and validation
│   ├── controllers/           # HTTP request orchestration
│   ├── db/                    # MongoDB connection lifecycle
│   ├── inngest/               # Inngest client, helpers, and workflows
│   │   └── functions/         # Timetable and exam generation workers
│   ├── lib/                   # Error and response helpers
│   ├── middleware/            # Authentication and role authorization
│   ├── models/                # Mongoose schemas
│   ├── routes/                # Express route definitions
│   ├── schemas/               # Zod schemas
│   ├── services/              # Activity log and email services
│   ├── templates/emails/      # Verification email HTML
│   └── utils/                 # JWT and verification utilities
├── .env.example               # Environment-variable template
├── Dockerfile                 # Production container build
├── docker-compose.yml         # Backend container definition
├── package.json               # Scripts and dependencies
├── pnpm-lock.yaml             # pnpm dependency lockfile
├── pnpm-workspace.yaml        # pnpm workspace configuration
└── tsconfig.json              # TypeScript compiler configuration
```

## ⚙️ Prerequisites

- 🟩 Node.js **24.18.0** as declared in `package.json` and the Dockerfile.
- 📦 pnpm **12.5.1** as declared in `package.json` and the Dockerfile.
- 🍃 MongoDB, local or hosted, exposed through a valid `mongodb://` or `mongodb+srv://` URI.
- 📧 A Brevo account and API key for verification email delivery.
- 🔑 At least one supported AI provider/API key for AI timetable or exam generation.
- 🧩 Inngest CLI/dev server for local workflow execution.
- 🐳 Docker and Docker Compose for the containerized setup.

## 🚀 Getting Started

### 1️⃣ Clone the Repository

```bash
git clone https://github.com/ZakariAdamu/edunexus-api.git
cd edunexus-api
```

### 2️⃣ Install Dependencies

```bash
corepack enable
pnpm install --frozen-lockfile
```

### 3️⃣ Configure Environment Variables

Copy the supplied example and replace placeholders with project-specific values:

```bash
cp .env.example .env
```

The example currently omits variables required by the environment validator and AI/email integrations. Add the missing variables described in [Environment Variables](#-environment-variables). It also contains a MongoDB database name for a different application (`expense-tracker`); replace it with an EduNexus database name such as `edunexus`.

Example starting point:

```dotenv
NODE_ENV=development
PORT=5000
HOST=localhost
MONGODBURI=mongodb://127.0.0.1:27017/edunexus
PROJECT_NAME=EduNexus

JWT_SECRET=<long-random-access-token-secret>
JWT_REFRESH_SECRET=<long-random-refresh-token-secret>
JWT_ACCESS_EXPIRES_IN=15m
JWT_REFRESH_EXPIRES_IN=7d
COOKIE_DOMAIN=

FROM_EMAIL=verified-sender@example.com
EDUNEXUS_BREVO_API_KEY=<brevo-api-key>

FRONTEND_DEV_URL=http://localhost:3000
FRONTEND_PROD_URL=
CORS_ORIGINS=http://localhost:3000

MONGO_RETRIES=3
MONGO_RETRY_DELAY_MS=2000

SMTP_SERVER=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_LOGIN=<brevo-smtp-login>
ZAK_BREVO_SMTP_KEY=<brevo-smtp-key>

GOOGLE_GENERATIVE_AI_API_KEY=
GROQ_API_KEY=
OPENROUTER_API_KEY=
CEREBRAS_API_KEY=
GOOGLE_GENERATIVE_AI_MODELS=gemini-3.8-flash
GROQ_MODELS=
OPENROUTER_MODELS=
CEREBRAS_MODELS=
```

### 4️⃣ Configure MongoDB

Start a local MongoDB instance or obtain a hosted connection URI. The server validates and connects to the URI before listening.

```bash
mongosh
```

There are no migration, seed, or schema-synchronization scripts in the repository. Mongoose creates collections as models are used; database setup is therefore connection-only.

### 5️⃣ Start the Application

Development mode:

```bash
pnpm dev
```

The server is also available through:

```bash
pnpm server
```

Production build and run:

```bash
pnpm build
pnpm start
```

The development listener defaults to `http://localhost:5000`. In production, it binds to `0.0.0.0:5000` unless `HOST` is set otherwise.

### 6️⃣ Verify the Installation

```bash
curl http://localhost:5000/
curl http://localhost:5000/api/health
```

Both endpoints should return JSON success responses. `/api/health` includes MongoDB connection status and server metadata.

### 🐳 Docker Alternative

```bash
cp .env.example .env
# Add all required variables and update MONGODBURI
docker compose up --build
```

The Compose configuration exposes port `5000` and loads `.env` through `env_file`.

## 🔐 Environment Variables

### ✅ Validated by the Application

| Variable                       | Description                                                                   | Required |
| ------------------------------ | ----------------------------------------------------------------------------- | -------- |
| `NODE_ENV`                     | `development`, `test`, or `production`; defaults to `development`             | Optional |
| `PORT`                         | HTTP listener port; defaults to `5000`                                        | Optional |
| `HOST`                         | Bind host; defaults to `localhost` in development and `0.0.0.0` in production | Optional |
| `MONGODBURI`                   | MongoDB connection URI                                                        | ✅       |
| `PROJECT_NAME`                 | Project name returned in responses and emails                                 | ✅       |
| `JWT_SECRET`                   | Access and verification JWT signing secret                                    | ✅       |
| `JWT_REFRESH_SECRET`           | Refresh JWT signing secret; falls back to `JWT_SECRET`                        | Optional |
| `JWT_ACCESS_EXPIRES_IN`        | Access-token lifetime; defaults to `60m`                                      | Optional |
| `JWT_REFRESH_EXPIRES_IN`       | Refresh-token lifetime; defaults to `7d`                                      | Optional |
| `FROM_EMAIL`                   | Valid sender email address                                                    | ✅       |
| `MONGO_RETRIES`                | MongoDB connection retry count; defaults to `3`                               | Optional |
| `MONGO_RETRY_DELAY_MS`         | Delay between MongoDB retries; defaults to `2000`                             | Optional |
| `FRONTEND_DEV_URL`             | Allowed development frontend URL                                              | Optional |
| `FRONTEND_PROD_URL`            | Allowed production frontend URL                                               | Optional |
| `CORS_ORIGINS`                 | Comma-separated additional allowed origins                                    | Optional |
| `COOKIE_DOMAIN`                | Domain option for authentication cookies                                      | Optional |
| `EDUNEXUS_BREVO_API_KEY`       | Brevo HTTP API key used for email delivery                                    | ✅       |
| `GOOGLE_GENERATIVE_AI_API_KEY` | Google Gemini provider API key                                                | Optional |
| `GROQ_API_KEY`                 | Groq provider API key                                                         | Optional |
| `OPENROUTER_API_KEY`           | OpenRouter provider API key                                                   | Optional |
| `CEREBRAS_API_KEY`             | Cerebras provider API key                                                     | Optional |
| `GOOGLE_GENERATIVE_AI_MODELS`  | Comma-separated Gemini model names; defaults to `gemini-3.8-flash`            | Optional |
| `GROQ_MODELS`                  | Comma-separated Groq model names                                              | Optional |
| `OPENROUTER_MODELS`            | Comma-separated OpenRouter model names                                        | Optional |
| `CEREBRAS_MODELS`              | Comma-separated Cerebras model names                                          | Optional |

### 📧 Additional SMTP Variables Used Directly

The email service also reads these variables directly. They are not currently validated by `env.ts`:

| Variable             | Description                        | Required for SMTP transport        |
| -------------------- | ---------------------------------- | ---------------------------------- |
| `SMTP_SERVER`        | SMTP relay hostname                | Depends on transport configuration |
| `SMTP_PORT`          | SMTP relay port; defaults to `587` | Optional                           |
| `SMTP_LOGIN`         | SMTP account/login name            | Depends on relay                   |
| `ZAK_BREVO_SMTP_KEY` | Brevo SMTP credential              | Depends on relay                   |

> Verification email sending is implemented through the Brevo HTTP API. The Nodemailer transporter is also initialized, but the current `sendVerificationEmail` implementation uses Axios/Brevo rather than the transporter.

## 🛣️ API Documentation

All routes are mounted below `/api`. Authentication uses HTTP-only cookies rather than a required `Authorization` bearer header. Include cookies with `credentials: include` in browser clients.

No Swagger, OpenAPI file, or interactive API documentation is currently mounted. The Swagger integration shown in `app.ts` is commented out.

OpenAPI 3.1 is maintained in `openapi/openapi.json` and mounted by Swagger UI. Open the interactive documentation at `http://localhost:5000/docs` and download/import `http://localhost:5000/openapi/openapi.json` into Postman.

### Health

| Method | Path          | Description               | Access |
| ------ | ------------- | ------------------------- | ------ |
| `GET`  | `/`           | Basic application status  | Public |
| `GET`  | `/api/health` | Health and MongoDB status | Public |

### Users and Authentication

| Method   | Path                                  | Description                   | Access                        |
| -------- | ------------------------------------- | ----------------------------- | ----------------------------- |
| `POST`   | `/api/users/register`                 | Register a user               | Admin or teacher              |
| `POST`   | `/api/users/verify-email`             | Verify email with a code      | Public                        |
| `POST`   | `/api/users/resend-verification-code` | Resend verification code      | Public                        |
| `POST`   | `/api/users/login`                    | Login and set auth cookies    | Public                        |
| `POST`   | `/api/users/logout`                   | Logout and clear auth cookies | Authenticated                 |
| `POST`   | `/api/users/refresh`                  | Rotate authentication cookies | Public (valid refresh cookie) |
| `GET`    | `/api/users`                          | List users                    | Admin or teacher              |
| `GET`    | `/api/users/:id`                      | Get a user                    | Admin or teacher              |
| `PATCH`  | `/api/users/:id`                      | Update a user                 | Admin or teacher              |
| `DELETE` | `/api/users/:id`                      | Delete a user                 | Admin or teacher              |

### Academic Years

| Method   | Path                          | Description                   | Access           |
| -------- | ----------------------------- | ----------------------------- | ---------------- |
| `POST`   | `/api/academic-years`         | Create an academic year       | Admin or teacher |
| `GET`    | `/api/academic-years/current` | Get the current academic year | Authenticated    |
| `GET`    | `/api/academic-years`         | List academic years           | Authenticated    |
| `GET`    | `/api/academic-years/:id`     | Get an academic year          | Authenticated    |
| `PUT`    | `/api/academic-years/:id`     | Update an academic year       | Admin or teacher |
| `DELETE` | `/api/academic-years/:id`     | Delete an academic year       | Admin            |

### Classes

| Method   | Path               | Description    | Access        |
| -------- | ------------------ | -------------- | ------------- |
| `POST`   | `/api/classes`     | Create a class | Admin         |
| `GET`    | `/api/classes`     | List classes   | Authenticated |
| `GET`    | `/api/classes/:id` | Get a class    | Authenticated |
| `PATCH`  | `/api/classes/:id` | Update a class | Admin         |
| `DELETE` | `/api/classes/:id` | Delete a class | Admin         |

### Subjects

| Method   | Path                | Description      | Access        |
| -------- | ------------------- | ---------------- | ------------- |
| `POST`   | `/api/subjects`     | Create a subject | Admin         |
| `GET`    | `/api/subjects`     | List subjects    | Authenticated |
| `GET`    | `/api/subjects/:id` | Get a subject    | Authenticated |
| `PUT`    | `/api/subjects/:id` | Update a subject | Admin         |
| `DELETE` | `/api/subjects/:id` | Delete a subject | Admin         |

### Timetables

| Method | Path                                       | Description                     | Access                     |
| ------ | ------------------------------------------ | ------------------------------- | -------------------------- |
| `POST` | `/api/timetables/generate`                 | Trigger AI timetable generation | Admin                      |
| `GET`  | `/api/timetables`                          | List timetables                 | Admin                      |
| `GET`  | `/api/timetables/:academicYearId/:classId` | Get a timetable                 | Admin, teacher, or student |

### Exams

| Method  | Path                    | Description                 | Access                                          |
| ------- | ----------------------- | --------------------------- | ----------------------------------------------- |
| `POST`  | `/api/exams/generate`   | Trigger AI exam generation  | Admin or teacher                                |
| `GET`   | `/api/exams`            | List exams                  | Admin or teacher; route does not allow students |
| `GET`   | `/api/exams/:id`        | Get an exam                 | Admin or teacher                                |
| `PATCH` | `/api/exams/:id/status` | Activate/deactivate an exam | Admin or teacher                                |
| `POST`  | `/api/exams/:id/submit` | Submit exam answers         | Student                                         |
| `GET`   | `/api/exams/:id/result` | Get exam result             | Admin or teacher                                |

### Dashboard and Logs

| Method | Path                 | Description                     | Access                     |
| ------ | -------------------- | ------------------------------- | -------------------------- |
| `GET`  | `/api/dashboard`     | Role-aware dashboard statistics | Admin, teacher, or student |
| `GET`  | `/api/activity-logs` | List activity logs              | Admin                      |

### Inngest

| Method | Path           | Description            | Access          |
| ------ | -------------- | ---------------------- | --------------- |
| `ANY`  | `/api/inngest` | Inngest serve endpoint | Inngest service |

## 🤖 AI and Background Workflows

EduNexus uses Inngest to run long-running generation jobs outside the request/response flow.

### Generate Timetable

- 📤 Trigger: `POST /api/timetables/generate`
- 📨 Event: `generate/timetable`
- 🆔 Function: `generate-timetable`
- ⚙️ Fetches class subjects and eligible subject teachers.
- 🧠 Generates schedule data using an available configured AI provider.
- 💾 Saves one timetable per class/academic-year pair.

### Generate Exam

- 📤 Trigger: `POST /api/exams/generate`
- 📨 Event: `generate/exam`
- 🆔 Function: `generate-exam`
- ⚙️ Creates a draft exam immediately, then asynchronously generates questions.
- 🧠 Uses structured AI output validated by Zod.
- 💾 Updates the exam with generated MCQ/short-answer questions and point values.

### Provider Fallback

The workers check providers in this order:

1. Google Gemini
2. Groq
3. OpenRouter
4. Cerebras

Each provider can define a comma-separated model list. If a provider/model request fails, the worker classifies provider/model failures and tries remaining providers/models when available.

### Local Inngest Setup

```bash
pnpm inngest
```

This starts the Inngest CLI and connects it to `http://localhost:${PORT:-5000}/api/inngest`. The dev server normally opens on `http://localhost:8288`.

Run the API and Inngest CLI in separate terminals:

```bash
pnpm dev
pnpm inngest
```

## 🧪 Testing

The MVP test suite uses **Vitest** with **Supertest**. Vitest provides fast asynchronous TypeScript test execution, while Supertest exercises the real Express application and middleware through HTTP requests.

External services and the database are mocked. The suite does not connect to MongoDB or call email, Inngest, or AI providers.

Run the test suite:

```bash
pnpm test
```

The suite contains 16 focused API regression tests. Run all local quality checks with:

```bash
pnpm type-check
pnpm lint
pnpm test
pnpm build
```

CI runs lint, type checking, tests, and the production build.

> `pnpm lint` and `pnpm format` modify files; review changes before committing.

## 📦 Deployment

The repository includes a production-oriented Docker image and Docker Compose configuration:

```bash
docker compose up --build -d
```

The Docker image:

- 🐳 Uses `node:24.18.0`.
- 📦 Installs pnpm `12.5.1`.
- 🔒 Uses `--frozen-lockfile` for reproducible dependencies.
- 🏗️ Runs `pnpm build` before packaging.
- ▶️ Starts `node dist/server.js`.
- 🌐 Exposes port `5000`.

For deployment, provide production secrets for MongoDB, JWTs, Brevo email, frontend origins, and AI providers.

### Render automatic deployment

The repository includes `render.yaml` for a Docker web service with `/api/health` as its health check.

1. In Render, create the Blueprint or web service from this repository.
2. Set the required secret environment variables marked `sync: false` in `render.yaml`, especially `MONGODBURI`, `FROM_EMAIL`, `EDUNEXUS_BREVO_API_KEY`, and `CORS_ORIGINS`.
3. In the Render service settings, copy the deploy hook URL.
4. In GitHub, add `RENDER_DEPLOY_HOOK_URL` under **Settings > Secrets and variables > Actions**.
5. Push or merge changes into `main`; CI must pass before GitHub Actions triggers the Render deploy hook.

Pull requests run validation only. Automatic deployment runs only for a successful push to `main`.

## 🤝 Contributing

1. 🍴 Fork the repository and create a focused feature branch.
2. 🌿 Use a conventional commit style for changes, for example `feat: add subject enrolment`.
3. 🧹 Keep TypeScript strict, validate external input with Zod, and follow existing route/controller patterns.
4. 🧪 Run `pnpm type-check`, `pnpm lint`, and `pnpm format` before submitting.
5. 🔀 Open a pull request describing behavior changes and any configuration requirements.

## 📄 License

This project is licensed under the **ISC License**. The complete terms are available in [`LICENSE`](LICENSE).
