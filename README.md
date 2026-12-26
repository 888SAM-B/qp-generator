# QP Generator

AI-powered academic question paper generation platform built on a modular monolithic MERN stack (MongoDB, Express 5, React 19, Node.js ESM).

## Core Principles
- **Pattern as a Strict Contract**: Examination patterns (sections, marks, Either/Or choices, unit & difficulty splits) are validated deterministically on the backend.
- **Complete Separation of Answer Keys**: Questions and Answers live in separate collections and render through separate export pipelines. Answers never leak into student-facing question papers.
- **Document Intelligence**: Supports PDF (native & scanned via OCR), DOCX, and PPTX with page/slide traceability.
- **Honest Evidence Labeling**: Distinguishes syllabus-scoped generation from source-grounded answers, and never auto-marks AI answers as faculty-approved.
- **Security by Design**: JWT auth, bcrypt hashing, RBAC & ownership isolation, private Cloudinary storage, server-side Gemini calls only, and prompt-injection guards.

## Documentation
- [Architecture](docs/ARCHITECTURE.md)
- [Database Schema](docs/DATABASE_SCHEMA.md)
- [API Contract](docs/API_CONTRACT.md)
- [Implementation Phases](docs/PHASES.md)

## Quick Start (Phase 1)

### 1. Prerequisites
- Node.js 20+ (verified on `v24.15.0`)
- MongoDB Atlas connection string (or local MongoDB for development)

### 2. Environment Setup
```bash
cp server/.env.example server/.env
cp client/.env.example client/.env
```
Fill in `MONGODB_URI` and a strong `JWT_SECRET` (at least 32 characters) in `server/.env`.

### 3. Install Dependencies
```bash
npm run install:all
```

### 4. Run Development Servers
```bash
# Backend (http://localhost:5000)
npm run dev:server

# Frontend (http://localhost:5173)
npm run dev:client
```

### 5. Run Tests
```bash
npm test
```

## Security Notes
- Never commit `.env`, `server/.env`, or `client/.env`.
- Never place `GEMINI_API_KEY`, `CLOUDINARY_API_SECRET`, `MONGODB_URI`, or `JWT_SECRET` in `client/.env`.
