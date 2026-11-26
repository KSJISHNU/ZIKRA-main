# ZIKRA – Organized & Relational Memory Management (Web Edition)

A cloud-AI-first memory workspace for importing conversations, classifying and organizing knowledge into dynamic folders, connecting related memories, discovering recurring user preferences, and persisting everything in a local SQLite database (`data/zikra.db`).

## Requirements
- Node.js 22+ (uses built-in `node:sqlite`)
- npm

## Setup & Running
1. Install dependencies:
   ```bash
   npm install
   ```
2. Start the development server (runs on `http://0.0.0.0:3000`):
   ```bash
   npm run dev
   ```
3. Build and run in production:
   ```bash
   npm run build
   npm start
   ```

## Features
- **Overview**: Displays totals for memories (approved/pending), projects, folders, relationships, and discovered/confirmed preferences, along with quick navigation actions.
- **Intelligent Import Pipeline**:
  - Import `.txt` or `.json` conversation files (e.g., `sample_data/demo_conversation.txt`) or public HTTPS shared conversation links (`chatgpt.com`, `claude.ai`, `gemini.google.com`).
  - **Extraction Modes**: Cloud AI (`Gemini` / OpenAI-compatible HTTPS endpoint — default), optional Local AI (`Ollama`), and Local rule-based fallback.
  - Pipeline runs classification, project & dynamic folder assignment, duplicate detection, relationship & conflict detection, preference discovery, and interactive review before committing to SQLite.
- **Memory Library & Dynamic Folders**: Hierarchical folder/subfolder tree (create, rename, edit, delete), many-to-many folder assignments without duplicating records, keyword/project/category/status/outdated filtering, pagination, and detailed memory inspection.
- **Relational Memory System & Memory Connections**: Typed directed relationships (`BELONGS_TO`, `RELATED_TO`, `DEPENDS_ON`, `SUPPORTS`, `REPLACES`, `CONTRADICTS`, `DERIVED_FROM`), duplicate relationship prevention, outdated marking without silently overwriting conflicts, interactive SVG graph visualization (zoom, pan, drag, filter by project/relationship/search, bounded node rendering), and Cloud AI auto-relationship scanning.
- **My Preferences**: Discovers user preferences across 7 categories (`Communication`, `Learning`, `Programming`, `Development`, `Technology`, `Project`, `General`), tracks evidence count & confidence scores, flags contradictions, and supports `Suggested`, `Confirmed`, `Rejected`, and `Outdated` statuses.
- **Smart Memory Search**: Queries across keywords, topics, projects, categories, connected memories, outdated records, and preferences.
- **Memory History**: Tracks version history (`memory_versions`) and imported conversation `sources`.
- **Settings**: Configure Cloud AI HTTPS endpoint/model/session key (`CLOUD_API_KEY` or `GEMINI_API_KEY` env var supported), optional Ollama settings, and Projects CRUD.
