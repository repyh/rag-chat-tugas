# Chat Tugas

*This project was developed as a Final Project for the System Database Course.*

Chat Tugas is an assignment-focused chatbot that uses Google Gemini (Multimodal API) and LanceDB (Vector Database). It implements Retrieval Augmented Generation (RAG) to provide answers based on local resources.

## Features

- Local RAG Engine: Answers questions using documents in the `resources/` directory.
- Multimodal Ingestion: Processes image notes using Gemini OCR.
- LanceDB Vector Store: Uses a high-performance local vector database.
- Vector Explorer UI: View and inspect embeddings at `/`.
- Ingestion Pipeline: Built-in automated document processing with retry logic.
- Node.js API: Developed with Express.

## Prerequisites

- Node.js 18.18 or higher.
- Gemini API Key from Google AI Studio.

## Setup

1. Install dependencies:
   ```powershell
   npm install
   ```

2. Configure environment:
   ```powershell
   Copy-Item .env.example .env
   ```
   Set your `GOOGLE_API_KEY` in the `.env` file.

3. Add resources:
   Place documents or images into the `resources/` folder.

4. Ingest data:
   ```powershell
   npm run ingest
   ```

5. Start the server:
   ```powershell
   npm run start
   ```
   Inspect the vector store at http://localhost:3000/.

## Usage

Interaction via REST API:

```powershell
$body = @{ message = "Apa saja materi yang akan keluar di UTS Algoritma?" } | ConvertTo-Json
Invoke-RestMethod -Method Post -Uri http://localhost:3000/chat -ContentType 'application/json' -Body $body
```

## Project Structure

```text
src/
├── clients/
│   ├── gemini.js       # Google Generative AI integration
│   └── lancedb.js      # Vector database management
├── utils/
│   ├── chunk.js        # Text chunking utilities
│   └── ocr.js          # Multimodal image processing
├── chat.js             # RAG orchestration
├── ingest.js           # Document processing pipeline
└── index.js            # Express API server
resources/              # Source documents (.md, .txt, .png, etc.)
```

## Technical Details

- Models: Defaults to `text-embedding-004` (embeddings) and `gemini-2.0-flash` (responses).
- Persistence: Data is stored in `./.lancedb`.
- Processing: Concurrent image processing controlled via `OCR_BATCH_SIZE`.

## License

MIT License.
