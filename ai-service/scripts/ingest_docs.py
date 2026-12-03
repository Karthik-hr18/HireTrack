import os
import sys
from datetime import datetime, timezone
from pathlib import Path
from dotenv import load_dotenv
from pymongo import MongoClient
from pypdf import PdfReader

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AI_SERVICE_ROOT))

load_dotenv(AI_SERVICE_ROOT / ".env")

from app.services.rag_service import embed_texts_batch  # noqa: E402

SAMPLE_DOCS_DIR = AI_SERVICE_ROOT / "sample_docs"
CHUNK_SIZE = 700
CHUNK_OVERLAP = 120
BATCH_SIZE = 20


def chunk_text(text: str, chunk_size: int = CHUNK_SIZE, overlap: int = CHUNK_OVERLAP) -> list[str]:
    cleaned = " ".join(text.split())
    if not cleaned:
        return []

    chunks: list[str] = []
    start = 0
    length = len(cleaned)

    while start < length:
        end = min(start + chunk_size, length)
        if end < length:
            last_space = cleaned.rfind(" ", start, end)
            if last_space > start + (chunk_size // 2):
                end = last_space

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= length:
            break
        start = max(end - overlap, start + 1)

    return chunks


def format_title(filename: str) -> str:
    stem = Path(filename).stem
    return stem.replace("_", " ").replace("-", " ").strip()


def ingest_pdfs(mongo_uri: str, db_name: str, audience: str = "candidate") -> None:
    if not SAMPLE_DOCS_DIR.exists():
        raise FileNotFoundError(f"Directory not found: {SAMPLE_DOCS_DIR}")

    pdf_files = sorted(SAMPLE_DOCS_DIR.glob("*.pdf"))
    if not pdf_files:
        print(f"No PDF files found in {SAMPLE_DOCS_DIR}")
        return

    client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
    db = client[db_name]
    collection = db["knowledgechunks"]

    # Remove stale candidate chunks so removed PDFs don't linger
    collection.delete_many({"audience": audience})
    total_inserted = 0

    for pdf_path in pdf_files:
        document_id = pdf_path.stem.lower()
        source_title = format_title(pdf_path.name)
        print(f"Reading '{pdf_path.name}'...")

        reader = PdfReader(str(pdf_path))
        raw_items: list[dict] = []

        for page_idx, page in enumerate(reader.pages, start=1):
            raw_text = page.extract_text() or ""
            for piece in chunk_text(raw_text):
                raw_items.append(
                    {
                        "pageNumber": page_idx,
                        "chunkIndex": len(raw_items),
                        "text": piece,
                    }
                )

        print(f"  -> Extracted {len(raw_items)} chunks across {len(reader.pages)} pages. Embedding...")

        docs_to_insert = []
        for i in range(0, len(raw_items), BATCH_SIZE):
            batch = raw_items[i : i + BATCH_SIZE]
            vectors = embed_texts_batch([item["text"] for item in batch])
            now = datetime.now(timezone.utc)

            for item, vector in zip(batch, vectors):
                docs_to_insert.append(
                    {
                        "documentId": document_id,
                        "audience": audience,
                        "sourceTitle": source_title,
                        "pageNumber": item["pageNumber"],
                        "chunkIndex": item["chunkIndex"],
                        "text": item["text"],
                        "embedding": vector,
                        "createdAt": now,
                        "updatedAt": now,
                    }
                )

        if docs_to_insert:
            collection.insert_many(docs_to_insert)
            total_inserted += len(docs_to_insert)
            print(f"  -> Stored {len(docs_to_insert)} chunks in MongoDB.")

    print(f"Done! Total candidate chunks in MongoDB: {total_inserted}")


if __name__ == "__main__":
    mongo_uri = os.getenv("MONGODB_URI", "mongodb://localhost:27017")
    db_name = os.getenv("MONGODB_DB_NAME", "hiretrack")
    ingest_pdfs(mongo_uri=mongo_uri, db_name=db_name, audience="candidate")