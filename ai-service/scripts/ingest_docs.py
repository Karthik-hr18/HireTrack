import os
import sys
from datetime import datetime, timezone
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient, ReplaceOne
from pypdf import PdfReader

AI_SERVICE_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(AI_SERVICE_ROOT))

load_dotenv(AI_SERVICE_ROOT / ".env")
load_dotenv(AI_SERVICE_ROOT.parent / "server" / ".env")

from app.services.rag_service import embed_texts_batch  # noqa: E402

SAMPLE_DOCS_DIR = AI_SERVICE_ROOT / "sample_docs"
EMBEDDING_COLLECTION = "knowledgechunks_bge_small_en_v1_5"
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


def resolve_mongo_config() -> tuple[str, str]:
    mongo_uri = os.getenv("MONGODB_URI") or os.getenv("MONGO_URI")
    if not mongo_uri:
        raise RuntimeError(
            "Set MONGODB_URI or MONGO_URI before running document ingestion."
        )
    db_name = os.getenv("MONGODB_DB_NAME") or "hiretrack"
    return mongo_uri, db_name


def reembed_existing_chunks(
    source_collection,
    target_collection,
    audience: str,
) -> tuple[int, set[str]]:
    """Copy existing chunk metadata to the versioned collection with BGE vectors."""
    cursor = source_collection.find({"audience": audience})
    batch: list[dict] = []
    total_upserted = 0
    document_ids: set[str] = set()

    def write_batch(chunks: list[dict]) -> int:
        if not chunks:
            return 0

        vectors = embed_texts_batch([chunk["text"] for chunk in chunks])
        if len(vectors) != len(chunks):
            raise ValueError("Embedding count does not match existing chunks.")

        now = datetime.now(timezone.utc)
        replacements = []
        for chunk, vector in zip(chunks, vectors):
            if len(vector) != 384:
                raise ValueError("BGE embeddings must contain 384 dimensions.")

            migrated = {key: value for key, value in chunk.items() if key != "_id"}
            migrated["embedding"] = vector
            migrated["updatedAt"] = now
            replacements.append(
                ReplaceOne(
                    {
                        "documentId": migrated["documentId"],
                        "audience": migrated["audience"],
                        "pageNumber": migrated["pageNumber"],
                        "chunkIndex": migrated["chunkIndex"],
                    },
                    migrated,
                    upsert=True,
                )
            )

        result = target_collection.bulk_write(replacements, ordered=False)
        return result.upserted_count + result.modified_count

    for chunk in cursor:
        document_ids.add(chunk["documentId"])
        batch.append(chunk)
        if len(batch) == BATCH_SIZE:
            total_upserted += write_batch(batch)
            batch = []

    total_upserted += write_batch(batch)
    return total_upserted, document_ids


def ingest_pdfs(mongo_uri: str, db_name: str, audience: str = "candidate") -> None:
    if not SAMPLE_DOCS_DIR.exists():
        raise FileNotFoundError(f"Directory not found: {SAMPLE_DOCS_DIR}")

    pdf_files = sorted(SAMPLE_DOCS_DIR.glob("*.pdf"))
    if not pdf_files:
        print(f"No PDF files found in {SAMPLE_DOCS_DIR}; migrating stored chunks only.")

    client = MongoClient(mongo_uri, serverSelectionTimeoutMS=5000)
    db = client[db_name]
    source_collection = db["knowledgechunks"]
    collection = db[EMBEDDING_COLLECTION]
    collection.create_index(
        [
            ("documentId", 1),
            ("audience", 1),
            ("pageNumber", 1),
            ("chunkIndex", 1),
        ],
        unique=True,
    )
    total_inserted = 0

    try:
        migrated_count, migrated_document_ids = reembed_existing_chunks(
            source_collection,
            collection,
            audience,
        )
        print(
            f"Migrated {migrated_count} stored chunks to "
            f"'{db_name}.{EMBEDDING_COLLECTION}'."
        )

        for pdf_path in pdf_files:
            document_id = pdf_path.stem.lower()
            if document_id in migrated_document_ids:
                print(
                    f"Skipping '{pdf_path.name}'; its stored chunks were "
                    "re-embedded from MongoDB."
                )
                continue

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

            if not raw_items:
                raise ValueError(f"No readable text found in '{pdf_path.name}'.")

            print(
                f"  -> Extracted {len(raw_items)} chunks across "
                f"{len(reader.pages)} pages. Embedding..."
            )

            docs_to_insert = []
            for i in range(0, len(raw_items), BATCH_SIZE):
                batch = raw_items[i : i + BATCH_SIZE]
                vectors = embed_texts_batch([item["text"] for item in batch])
                if len(vectors) != len(batch):
                    raise ValueError("Embedding count does not match document chunks.")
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
                operations = [
                    ReplaceOne(
                        {
                            "documentId": doc["documentId"],
                            "audience": doc["audience"],
                            "pageNumber": doc["pageNumber"],
                            "chunkIndex": doc["chunkIndex"],
                        },
                        doc,
                        upsert=True,
                    )
                    for doc in docs_to_insert
                ]
                result = collection.bulk_write(operations, ordered=False)
                total_inserted += result.upserted_count + result.modified_count
                collection.delete_many(
                    {
                        "documentId": document_id,
                        "audience": audience,
                        "chunkIndex": {
                            "$nin": [doc["chunkIndex"] for doc in docs_to_insert]
                        },
                    }
                )
                print(
                    f"  -> Upserted {len(docs_to_insert)} chunks. "
                    f"Collection count now: {collection.count_documents({})}"
                )

        print(
            f"Final verified count in '{db_name}.{EMBEDDING_COLLECTION}': "
            f"{collection.count_documents({})}"
        )
        print(f"PDF chunks upserted during this run: {total_inserted}")
    finally:
        client.close()


if __name__ == "__main__":
    mongo_uri, db_name = resolve_mongo_config()
    ingest_pdfs(mongo_uri=mongo_uri, db_name=db_name, audience="candidate")